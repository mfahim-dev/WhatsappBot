import express from 'express';
import cors from 'cors';
import { env } from './config/env.js';
import authRoutes from './routes/auth.js';
import businessRoutes from './routes/business.js';
import conversationRoutes from './routes/conversations.js';
import whatsappRoutes from './routes/whatsapp.js';
import billingRoutes from './routes/billing.js';
import simulatorRoutes from './routes/simulator.js';
import eventsRoutes from './routes/events.js';
import adminRoutes from './routes/admin.js';
import { errorHandler } from './middleware/errorHandler.js';
import { webhookRateLimit } from './middleware/rateLimits.js';

export function createApp() {
  const app = express();
  if (env.NODE_ENV === 'production') app.set('trust proxy', 1);

  app.use(cors({ origin: env.FRONTEND_URL, credentials: true }));
  app.use(express.json({
    limit: '1mb',
    verify: (req, _res, buffer) => {
      (req as express.Request).rawBody = Buffer.from(buffer);
    },
  }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'whatsapp-assistant-api' });
  });
  app.use('/api/auth', authRoutes);
  app.use('/api/businesses', businessRoutes);
  app.use('/api/conversations', conversationRoutes);
  app.use('/api/events', eventsRoutes);
  app.use('/api/whatsapp/webhook', webhookRateLimit);
  app.use('/api/whatsapp', whatsappRoutes);
  app.use('/api/billing', billingRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/simulator', simulatorRoutes);
  app.use(errorHandler);
  return app;
}
