import { env } from './config/env.js';
import { startMessageProcessor } from './workers/messageProcessor.js';
import { prisma } from './config/database.js';
import { logger } from './utils/logger.js';
import { migrateLegacyWhatsAppTokens } from './services/tokenEncryptionMigration.js';
import { createApp } from './app.js';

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
  await startMessageProcessor();
  app.listen(port, () => logger.info(`WhatsApp Assistant API listening on port ${port}`));
}

start().catch((error) => {
  logger.error('Failed to start API', error);
  process.exit(1);
});
