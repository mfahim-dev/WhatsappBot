import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { AppError } from '../utils/errors.js';

export function verifyWhatsAppWebhook(req: Request, res: Response, next: NextFunction) {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  // Webhook verification (GET request)
  if (mode && token) {
    if (mode === 'subscribe' && token === env.WHATSAPP_WEBHOOK_VERIFY_TOKEN) {
      res.status(200).send(challenge);
      return;
    } else {
      res.status(403).send('Forbidden');
      return;
    }
  }

  // Webhook event handling (POST request) - verify signature
  if (req.method === 'POST') {
    const signature = req.headers['x-hub-signature-256'] as string;

    if (!signature) {
      logger.warn('Webhook called without signature');
      throw new AppError(401, 'INVALID_SIGNATURE', 'Missing signature header');
    }

    if (!env.META_APP_SECRET) {
      if (env.NODE_ENV === 'production') {
        throw new AppError(500, 'MISSING_META_SECRET', 'Webhook verification is not configured');
      }
      logger.warn('META_APP_SECRET is not configured; accepting webhook in development');
      return next();
    }

    const body = req.rawBody || Buffer.from(JSON.stringify(req.body));
    const expectedSignature =
      'sha256=' +
      crypto
        .createHmac('sha256', env.META_APP_SECRET)
        .update(body)
        .digest('hex');

    if (signature !== expectedSignature) {
      logger.warn('Invalid webhook signature');
      throw new AppError(401, 'INVALID_SIGNATURE', 'Invalid webhook signature');
    }
  }

  next();
}

declare global {
  namespace Express {
    interface Request {
      rawBody?: Buffer;
    }
  }
}
