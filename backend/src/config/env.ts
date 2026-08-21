import dotenv from 'dotenv';

dotenv.config({ path: '.env.local' });

export const env = {
  // Server
  PORT: parseInt(process.env.PORT || '3001', 10),
  NODE_ENV: process.env.NODE_ENV || 'development',

  // Database
  DATABASE_URL: process.env.DATABASE_URL!,
  REDIS_URL: process.env.REDIS_URL || 'redis://localhost:6379',

  // WhatsApp
  WHATSAPP_BUSINESS_ACCOUNT_ID: process.env.WHATSAPP_BUSINESS_ACCOUNT_ID || '',
  WHATSAPP_WEBHOOK_VERIFY_TOKEN: process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || '',
  META_APP_SECRET: process.env.META_APP_SECRET || '',
  WHATSAPP_GRAPH_VERSION: process.env.WHATSAPP_GRAPH_VERSION || 'v23.0',

  // AI
  ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY || '',
  ANTHROPIC_MODEL: process.env.ANTHROPIC_MODEL || 'claude-haiku-4-5-20251001',

  // Auth
  JWT_SECRET: process.env.JWT_SECRET!,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  ENCRYPTION_SECRET: process.env.ENCRYPTION_SECRET!,

  // Manual pilot billing
  MANUAL_PAYMENT_ACCOUNT_TITLE: process.env.MANUAL_PAYMENT_ACCOUNT_TITLE || '',
  MANUAL_PAYMENT_BANK_NAME: process.env.MANUAL_PAYMENT_BANK_NAME || '',
  MANUAL_PAYMENT_RAAST_ID: process.env.MANUAL_PAYMENT_RAAST_ID || '',
  FRONTEND_URL: process.env.FRONTEND_URL || 'http://localhost:3000',
};

// Validate on startup
const required = [
  'DATABASE_URL',
  'JWT_SECRET',
  'ENCRYPTION_SECRET',
];

const missing = required.filter((key) => !process.env[key]);

if (missing.length > 0) {
  throw new Error(`Missing required env vars: ${missing.join(', ')}`);
}

if (process.env.JWT_SECRET === process.env.ENCRYPTION_SECRET) {
  throw new Error('ENCRYPTION_SECRET must be different from JWT_SECRET');
}
