import { Router, Request, Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { whatsappService } from '../services/whatsapp.service.js';
import { prisma } from '../config/database.js';
import { logger } from '../utils/logger.js';
import { ApiResponse } from '../types/index.js';
import { getRedisClient } from '../config/redis.js';
import { Queue } from 'bullmq';
import { QUEUE_NAMES, JOB_PRIORITIES } from '../config/constants.js';
import { verifyWhatsAppWebhook } from '../middleware/verifyWhatsApp.js';
import { authMiddleware } from '../middleware/auth.js';
import { AuthenticationError, AuthorizationError, ValidationError } from '../utils/errors.js';
import { webhookRateLimit } from '../middleware/rateLimits.js';
import { getStatusFailureReason, shouldApplyMessageStatus } from '../services/messageStatus.js';
import { publishBusinessEvent } from '../services/realtime.js';
import { whatsappTemplateService } from '../services/whatsappTemplate.service.js';
import { businessService } from '../services/business.service.js';

const router = Router();

// Create message processor queue
let messageQueue: Queue | null = null;
async function getMessageQueue() {
  if (!messageQueue) {
    const redis = await getRedisClient();
    messageQueue = new Queue(QUEUE_NAMES.MESSAGE_PROCESSOR, { connection: redis });
  }
  return messageQueue;
}

// GET: Webhook verification
router.get(
  '/webhook',
  webhookRateLimit,
  verifyWhatsAppWebhook,
  asyncHandler(async (req: Request, res: Response) => {
    res.status(200).send(req.query['hub.challenge']);
  })
);

// POST: Receive messages from WhatsApp
router.post(
  '/webhook',
  webhookRateLimit,
  verifyWhatsAppWebhook,
  asyncHandler(async (req: Request, res: Response) => {
    // IMPORTANT: WhatsApp webhooks timeout at 30 seconds
    // We MUST respond immediately and queue the processing

    const payload = req.body;

    // Acknowledge receipt immediately
    res.status(200).json({ received: true });

    try {
      const value = payload?.entry?.[0]?.changes?.[0]?.value;
      const statuses = value?.statuses || [];
      if (statuses.length > 0) {
        for (const status of statuses) {
          const existing = await prisma.message.findUnique({
            where: { whatsappMessageId: status.id },
            include: { conversation: { select: { businessId: true } } },
          });
          if (!existing || !shouldApplyMessageStatus(existing.deliveryStatus, status.status)) continue;
          await prisma.message.update({
            where: { id: existing.id },
            data: {
              deliveryStatus: status.status,
              statusUpdatedAt: status.timestamp ? new Date(Number(status.timestamp) * 1000) : new Date(),
              failureReason: getStatusFailureReason(status),
            },
          });
          publishBusinessEvent({
            type: 'message.status',
            businessId: existing.conversation.businessId,
            data: { messageId: existing.id, status: status.status },
          });
        }
        return;
      }

      // Parse webhook
      const message = whatsappService.parseWebhookPayload(payload);

      if (!message) {
        logger.debug('Webhook received but no message found');
        return;
      }

      logger.info(`Webhook message received from ${message.from}`);

      // Find business by phone number
      const business = await whatsappService.getBusinessByPhoneNumberId(
        req.body.entry[0].changes[0].value.metadata.phone_number_id
      );

      const duplicate = await prisma.message.findUnique({
        where: { whatsappMessageId: message.messageId },
      });
      if (duplicate) return;

      // Queue for processing (don't wait for it)
      const queue = await getMessageQueue();
      await queue.add(
        'process-message',
        {
          businessId: business.id,
          message,
        },
        {
          priority: JOB_PRIORITIES.HIGH,
          removeOnComplete: true,
          removeOnFail: false,
        }
      );

      logger.info(`Message queued for business ${business.id}`);
      publishBusinessEvent({ type: 'conversation.updated', businessId: business.id });
    } catch (error) {
      logger.error('Webhook error:', error);
      // Still return 200 to acknowledge, error handling is async
    }
  })
);

// POST: Send message (for testing/admin)
router.post(
  '/send',
  authMiddleware,
  asyncHandler(async (req: Request, res: Response) => {
    const { businessId, phoneNumber, message } = req.body;

    const business = await prisma.business.findFirst({
      where: { id: businessId, userId: req.user?.userId },
    });
    if (!business) throw new AuthorizationError();

    const messageId = await whatsappService.sendMessage(
      businessId,
      phoneNumber,
      message
    );

    const response: ApiResponse = {
      success: true,
      data: { messageId },
      timestamp: new Date().toISOString(),
    };

    res.status(200).json(response);
  })
);

// POST: Send pre-approved template message
router.post(
  '/template',
  authMiddleware,
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();

    const { businessId, to, templateName, languageCode = 'en', components = [] } = req.body || {};

    if (!businessId) {
      throw new ValidationError('businessId is required', { field: 'businessId' });
    }
    if (!to) {
      throw new ValidationError('to (recipient phone number) is required', { field: 'to' });
    }
    if (!templateName) {
      throw new ValidationError('templateName is required', { field: 'templateName' });
    }

    const business = await prisma.business.findFirst({
      where: { id: businessId, userId: req.user.userId },
    });
    if (!business) throw new AuthorizationError();

    const messageId = await whatsappTemplateService.sendTemplate(
      businessId,
      to,
      templateName,
      languageCode,
      components
    );

    // Find or create conversation
    let conversation = await prisma.conversation.findUnique({
      where: {
        businessId_customerPhoneNumber: {
          businessId,
          customerPhoneNumber: to,
        },
      },
    });

    if (!conversation) {
      conversation = await prisma.conversation.create({
        data: {
          businessId,
          userId: business.userId,
          customerPhoneNumber: to,
          isHumanTakeover: true,
          lastMessageAt: new Date(),
        },
      });
    } else {
      await prisma.conversation.update({
        where: { id: conversation.id },
        data: {
          isHumanTakeover: true,
          lastMessageAt: new Date(),
        },
      });
    }

    const savedMessage = await prisma.message.create({
      data: {
        conversationId: conversation.id,
        role: 'assistant',
        content: `[Template: ${templateName}]`,
        whatsappMessageId: messageId,
        deliveryStatus: 'sent',
        statusUpdatedAt: new Date(),
      },
    });

    await businessService.incrementMessageCount(businessId).catch(() => undefined);

    publishBusinessEvent({
      type: 'new_message',
      businessId,
      data: {
        conversationId: conversation.id,
        messageId: savedMessage.id,
        role: 'assistant',
        content: savedMessage.content,
      },
    });
    publishBusinessEvent({
      type: 'conversation.updated',
      businessId,
      data: { conversationId: conversation.id },
    });

    const response: ApiResponse = {
      success: true,
      data: {
        messageId,
        conversationId: conversation.id,
        message: savedMessage,
      },
      timestamp: new Date().toISOString(),
    };

    res.status(200).json(response);
  })
);

export default router;
