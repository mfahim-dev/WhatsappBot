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
import { AuthorizationError } from '../utils/errors.js';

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
  verifyWhatsAppWebhook,
  asyncHandler(async (req: Request, res: Response) => {
    res.status(200).send(req.query['hub.challenge']);
  })
);

// POST: Receive messages from WhatsApp
router.post(
  '/webhook',
  verifyWhatsAppWebhook,
  asyncHandler(async (req: Request, res: Response) => {
    // IMPORTANT: WhatsApp webhooks timeout at 30 seconds
    // We MUST respond immediately and queue the processing

    const payload = req.body;

    // Acknowledge receipt immediately
    res.status(200).json({ received: true });

    try {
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

export default router;
