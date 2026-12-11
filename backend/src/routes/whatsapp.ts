import { Router, Request, Response } from 'express';
import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { asyncHandler } from '../middleware/errorHandler.js';
import { whatsappService } from '../services/whatsapp.service.js';
import { prisma } from '../config/database.js';
import { logger } from '../utils/logger.js';
import { ApiResponse } from '../types/index.js';
import { getRedisClient } from '../config/redis.js';
import { Queue } from 'bullmq';
import { QUEUE_NAMES, JOB_PRIORITIES } from '../config/constants.js';
import { resolveWhatsAppWebhookTenant, verifyWhatsAppWebhook } from '../middleware/verifyWhatsApp.js';
import { authMiddleware } from '../middleware/auth.js';
import { AuthenticationError, AuthorizationError, ValidationError } from '../utils/errors.js';
import { consumeTenantRateLimit, releaseTenantQueueSlot, reserveTenantQueueSlot, tenantWebhookRateLimit, webhookRateLimit } from '../middleware/rateLimits.js';
import { getStatusFailureReason, shouldApplyMessageStatus } from '../services/messageStatus.js';
import { publishBusinessEvent } from '../services/realtime.js';
import { whatsappTemplateService } from '../services/whatsappTemplate.service.js';
import { businessService } from '../services/business.service.js';
import { metaEmbeddedSignupService } from '../services/metaEmbeddedSignup.service.js';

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
  verifyWhatsAppWebhook,
  resolveWhatsAppWebhookTenant,
  tenantWebhookRateLimit,
  asyncHandler(async (req: Request, res: Response) => {
    const payload = req.body;
    const businessId = req.webhookBusinessId!;

    try {
      const value = payload?.entry?.[0]?.changes?.[0]?.value;
      const statuses = value?.statuses || [];
      if (statuses.length > 0) {
        for (const status of statuses) {
          if (typeof status?.id !== 'string' || typeof status?.status !== 'string') continue;
          const existing = await prisma.message.findFirst({
            where: {
              whatsappMessageId: status.id,
              conversation: { businessId },
            },
            include: { conversation: { select: { businessId: true } } },
          });
          if (!existing || !shouldApplyMessageStatus(existing.deliveryStatus, status.status)) continue;
          const externalId = `status:${status.id}:${status.status}:${String(status.timestamp || '')}`;
          try {
            await prisma.webhookEvent.create({
              data: { businessId, externalId, eventType: 'status_update', payload: status },
            });
          } catch (error) {
            if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
              const prior = await prisma.webhookEvent.findUnique({
                where: { businessId_externalId: { businessId, externalId } },
                select: { processed: true },
              });
              if (prior?.processed) continue;
            } else {
              throw error;
            }
          }
          await prisma.message.update({
            where: { id: existing.id },
            data: {
              deliveryStatus: status.status,
              statusUpdatedAt: status.timestamp ? new Date(Number(status.timestamp) * 1000) : new Date(),
              failureReason: getStatusFailureReason(status),
            },
          });
          await prisma.webhookEvent.update({
            where: { businessId_externalId: { businessId, externalId } },
            data: { processed: true },
          });
          publishBusinessEvent({
            type: 'message.status',
            businessId: existing.conversation.businessId,
            data: { messageId: existing.id, status: status.status },
          });
        }
        return res.status(200).json({ received: true });
      }

      // Parse webhook
      const message = whatsappService.parseWebhookPayload(payload);

      if (!message) {
        logger.debug('Webhook received but no message found');
        return res.status(200).json({ received: true });
      }

      logger.info(`Webhook message received from ${message.from}`);

      const business = { id: businessId };
      let event;
      try {
        event = await prisma.webhookEvent.create({
          data: {
            businessId,
            externalId: `message:${message.messageId}`,
            eventType: 'message_received',
            payload: { message } as unknown as Prisma.InputJsonValue,
          },
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          event = await prisma.webhookEvent.findUnique({
            where: { businessId_externalId: { businessId, externalId: `message:${message.messageId}` } },
          });
          if (event?.processed) return res.status(200).json({ received: true, duplicate: true });
          if (!event) throw error;
        } else {
          throw error;
        }
      }

      // Queue for processing (don't wait for it)
      const queue = await getMessageQueue();
      const jobId = crypto.createHash('sha256').update(`${business.id}:${message.messageId}`).digest('hex');
      const existingJob = await queue.getJob(jobId);
      let existingJobState: string | null = null;
      if (existingJob) {
        existingJobState = await existingJob.getState();
        if (existingJobState !== 'failed') {
          return res.status(200).json({ received: true, duplicate: true });
        }
      }
      await reserveTenantQueueSlot(business.id);
      try {
        if (existingJob && existingJobState === 'failed') {
          await existingJob.retry();
        } else {
          await queue.add(
            'process-message',
            { eventId: event.id },
            {
              jobId,
              attempts: 3,
              backoff: { type: 'exponential', delay: 1_000 },
              priority: JOB_PRIORITIES.HIGH,
              removeOnComplete: true,
              removeOnFail: false,
            }
          );
        }
      } catch (error) {
        await releaseTenantQueueSlot(business.id);
        await prisma.webhookEvent.update({ where: { id: event.id }, data: { error: String(error).slice(0, 1000) } });
        throw error;
      }

      logger.info(`Message queued for business ${business.id}`);
      publishBusinessEvent({ type: 'conversation.updated', businessId: business.id });
      return res.status(200).json({ received: true });
    } catch (error) {
      logger.error('Webhook error:', error);
      throw error;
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

    await consumeTenantRateLimit(business.id, 'manual-send', 60, 60_000);
    await businessService.reserveMessageQuota(business.id);
    let messageId: string;
    try {
      messageId = await whatsappService.sendMessage(businessId, phoneNumber, message);
    } catch (error) {
      await businessService.refundMessageQuota(business.id);
      throw error;
    }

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

    await consumeTenantRateLimit(business.id, 'template-send', 30, 60_000);
    await businessService.reserveMessageQuota(business.id);
    let messageId: string;
    try {
      messageId = await whatsappTemplateService.sendTemplate(businessId, to, templateName, languageCode, components);
    } catch (error) {
      await businessService.refundMessageQuota(business.id);
      throw error;
    }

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

// GET: Meta Embedded Signup client configuration (Phase 2)
router.get(
  '/embedded-signup/config',
  authMiddleware,
  asyncHandler(async (_req: Request, res: Response) => {
    const response: ApiResponse = {
      success: true,
      data: metaEmbeddedSignupService.getConfig(),
      timestamp: new Date().toISOString(),
    };
    res.status(200).json(response);
  })
);

// POST: Complete Meta Embedded Signup OAuth code exchange & auto-subscribe WABA webhooks
router.post(
  '/embedded-signup/complete',
  authMiddleware,
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();
    const { businessId, code, wabaId, phoneNumberId, displayPhoneNumber } = req.body || {};
    if (!businessId || typeof businessId !== 'string') {
      throw new ValidationError('businessId is required', { field: 'businessId' });
    }
    const data = await metaEmbeddedSignupService.completeSignup(businessId, req.user.userId, {
      code,
      wabaId,
      phoneNumberId,
      displayPhoneNumber,
    });
    const response: ApiResponse = {
      success: true,
      data,
      timestamp: new Date().toISOString(),
    };
    res.status(200).json(response);
  })
);

export default router;
