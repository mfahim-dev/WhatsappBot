import { Router, Request, Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { whatsappService } from '../services/whatsapp.service.js';
import { prisma } from '../config/database.js';
import { logger } from '../utils/logger.js';
import { ApiResponse } from '../types/index.js';
import { getRedisClient } from '../config/redis.js';
import { Queue } from 'bullmq';
import { QUEUE_NAMES, JOB_PRIORITIES } from '../config/constants.js';

const router = Router();

// Create message processor queue
const redis = await getRedisClient();
const messageQueue = new Queue(QUEUE_NAMES.MESSAGE_PROCESSOR, {
  connection: redis,
});

// GET: Webhook verification
router.get(
  '/webhook',
  asyncHandler(async (req: Request, res: Response) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    if (
      mode === 'subscribe' &&
      token === process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN
    ) {
      res.status(200).send(challenge);
    } else {
      res.status(403).send('Forbidden');
    }
  })
);

// POST: Receive messages from WhatsApp
router.post(
  '/webhook',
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
      const business = await whatsappService.getBusinessByPhoneNumber(
        req.body.entry[0].changes[0].value.metadata.phone_number_id
      );

      // Queue for processing (don't wait for it)
      await messageQueue.add(
        'process-message',
        {
          businessId: business.id,
          message,
        },
        {
          priority: JOB_PRIORITIES.HIGH,
          removeOnSuccess: true,
          removeOnFailed: false,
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
  asyncHandler(async (req: Request, res: Response) => {
    const { businessId, phoneNumber, message } = req.body;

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
