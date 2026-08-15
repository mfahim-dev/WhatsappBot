import { env } from './config/env.js';
import { startMessageProcessor } from './workers/messageProcessor.js';
import { prisma } from './config/database.js';
import { logger } from './utils/logger.js';
import { migrateLegacyWhatsAppTokens } from './services/tokenEncryptionMigration.js';
import { createApp } from './app.js';

const app = createApp();
const port = env.PORT;

async function start() {
  await prisma.$connect();
  await migrateLegacyWhatsAppTokens();
  await startMessageProcessor();
  app.listen(port, () => logger.info(`WhatsApp Assistant API listening on port ${port}`));
}

start().catch((error) => {
  logger.error('Failed to start API', error);
  process.exit(1);
});
