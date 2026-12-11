import express from 'express';
import cors from 'cors';
import * as Sentry from '@sentry/node';
import { env } from './config/env.js';
import authRoutes from './routes/auth.js';
import businessRoutes from './routes/business.js';
import conversationRoutes from './routes/conversations.js';
import whatsappRoutes from './routes/whatsapp.js';
import billingRoutes from './routes/billing.js';
import simulatorRoutes from './routes/simulator.js';
import eventsRoutes from './routes/events.js';
import adminRoutes from './routes/admin.js';
import appointmentsRoutes from './routes/appointments.js';
import demoRoutes from './routes/demo.js';
import codRoutes from './routes/cod.js';
import { errorHandler } from './middleware/errorHandler.js';
import { requestMonitoring } from './middleware/requestMonitoring.js';
import { checkDependencies } from './services/health.js';

export function createApp() {
  const app = express();
  if (env.NODE_ENV === 'production') app.set('trust proxy', 1);

  app.use(cors({ origin: env.FRONTEND_URL, credentials: true }));
  app.use(requestMonitoring);
  app.use(express.json({
    limit: '3mb',
    verify: (req, _res, buffer) => {
      (req as express.Request).rawBody = Buffer.from(buffer);
    },
  }));

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'whatsapp-assistant-api',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
    });
  });
  app.get('/health/ready', async (_req, res) => {
    const result = await checkDependencies();
    res.status(result.ready ? 200 : 503).json({
      status: result.ready ? 'ready' : 'not_ready',
      service: 'whatsapp-assistant-api',
      checks: result.checks,
      durationMs: result.durationMs,
      timestamp: new Date().toISOString(),
    });
  });
  app.use('/api/auth', authRoutes);
  app.use('/api/businesses', businessRoutes);
  app.use('/api/conversations', conversationRoutes);
  app.use('/api/events', eventsRoutes);
  app.use('/api/whatsapp', whatsappRoutes);
  app.use('/api/billing', billingRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/simulator', simulatorRoutes);
  app.use('/api/appointments', appointmentsRoutes);
  app.use('/api/demo', demoRoutes);
  app.use('/api/cod', codRoutes);
  if (env.SENTRY_DSN) Sentry.setupExpressErrorHandler(app);
  app.use(errorHandler);
  return app;
}
