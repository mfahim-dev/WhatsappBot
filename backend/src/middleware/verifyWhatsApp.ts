import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { AppError } from '../utils/errors.js';
import { prisma } from '../config/database.js';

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

    const supplied = Buffer.from(signature, 'utf8');
    const expected = Buffer.from(expectedSignature, 'utf8');
    if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) {
      logger.warn('Invalid webhook signature');
      throw new AppError(401, 'INVALID_SIGNATURE', 'Invalid webhook signature');
    }
  }

  next();
}

export async function resolveWhatsAppWebhookTenant(req: Request, _res: Response, next: NextFunction) {
  try {
    const phoneNumberId = req.body?.entry?.[0]?.changes?.[0]?.value?.metadata?.phone_number_id;
    if (typeof phoneNumberId !== 'string' || !phoneNumberId) {
      throw new AppError(400, 'INVALID_WEBHOOK', 'Webhook phone number ID is missing');
    }
    const business = await prisma.business.findUnique({
      where: { whatsappPhoneNumberId: phoneNumberId },
      select: { id: true },
    });
    if (!business) throw new AppError(404, 'UNKNOWN_WEBHOOK_TENANT', 'Webhook tenant is not registered');
    req.webhookBusinessId = business.id;
    next();
  } catch (error) {
    next(error);
  }
}

declare global {
  namespace Express {
    interface Request {
      rawBody?: Buffer;
      webhookBusinessId?: string;
    }
  }
}
