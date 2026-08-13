import express from 'express';
import cors from 'cors';
import { env } from './config/env.js';
import authRoutes from './routes/auth.js';
import businessRoutes from './routes/business.js';
import conversationRoutes from './routes/conversations.js';
import whatsappRoutes from './routes/whatsapp.js';
import billingRoutes from './routes/billing.js';
import simulatorRoutes from './routes/simulator.js';
import { errorHandler } from './middleware/errorHandler.js';
import { startMessageProcessor } from './workers/messageProcessor.js';
import { prisma } from './config/database.js';
import { logger } from './utils/logger.js';

const app = express();
const port = env.PORT;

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
app.use('/api/whatsapp', whatsappRoutes);
app.use('/api/billing', billingRoutes);
app.use('/api/simulator', simulatorRoutes);
app.use(errorHandler);

async function start() {
  await prisma.$connect();
  await startMessageProcessor();
  app.listen(port, () => logger.info(`WhatsApp Assistant API listening on port ${port}`));
}

start().catch((error) => {
  logger.error('Failed to start API', error);
  process.exit(1);
});
