import './instrumentation.js';
import * as Sentry from '@sentry/node';
import { env } from './config/env.js';
import { startMessageProcessor } from './workers/messageProcessor.js';
import { closeAutomationQueue, startAutomationWorker } from './workers/automationWorker.js';
import { prisma } from './config/database.js';
import { logger } from './utils/logger.js';
import { migrateLegacyWhatsAppTokens } from './services/tokenEncryptionMigration.js';
import { createApp } from './app.js';
import { disconnectRedis } from './config/redis.js';

const app = createApp();
const port = env.PORT;

async function connectWithRetry(maxRetries = 5, delayMs = 2000) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      await prisma.$connect();
      logger.info('Connected to PostgreSQL database');
      return;
    } catch (error) {
      if (attempt === maxRetries) throw error;
      const msg = (error as Error)?.message || String(error);
      logger.warn(`Database connection attempt ${attempt}/${maxRetries} failed: ${msg}. Retrying in ${delayMs / 1000}s...`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

async function start() {
  await connectWithRetry();
  await migrateLegacyWhatsAppTokens();
  const worker = await startMessageProcessor();
  const automationWorker = await startAutomationWorker();
  const server = app.listen(port, () => logger.info(`WhatsApp Assistant API listening on port ${port}`));
  let shuttingDown = false;

  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Graceful shutdown started', { signal });

    const serverClosed = new Promise<void>((resolve) => server.close(() => resolve()));
    await Promise.race([
      serverClosed,
      new Promise<void>((resolve) => setTimeout(resolve, 10_000)),
    ]);
    await worker.close().catch((error) => logger.error('Failed to close message worker', { error: String(error) }));
    await automationWorker.close().catch((error) => logger.error('Failed to close automation worker', { error: String(error) }));
    await closeAutomationQueue().catch((error) => logger.error('Failed to close automation queue', { error: String(error) }));
    await disconnectRedis().catch((error) => logger.error('Failed to disconnect Redis', { error: String(error) }));
    await prisma.$disconnect().catch((error) => logger.error('Failed to disconnect database', { error: String(error) }));
    await Sentry.close(2_000);
    logger.info('Graceful shutdown complete');
    process.exit(0);
  };

  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));
}

start().catch((error) => {
  logger.error('Failed to start API', error);
  Sentry.captureException(error);
  void Sentry.close(2_000).finally(() => process.exit(1));
});
