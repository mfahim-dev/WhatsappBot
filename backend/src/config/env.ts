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
  MANUAL_PAYMENT_ACCOUNT_NUMBER: process.env.MANUAL_PAYMENT_ACCOUNT_NUMBER || '',
  MANUAL_PAYMENT_IBAN: process.env.MANUAL_PAYMENT_IBAN || '',
  MANUAL_PAYMENT_RAAST_ID: process.env.MANUAL_PAYMENT_RAAST_ID || '',
  FRONTEND_URL: process.env.FRONTEND_URL || 'http://localhost:3000',

  // Observability (optional locally, recommended in production)
  LOG_LEVEL: process.env.LOG_LEVEL || (process.env.NODE_ENV === 'production' ? 'info' : 'debug'),
  SENTRY_DSN: process.env.SENTRY_DSN || '',
  SENTRY_ENVIRONMENT: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV || 'development',
  SENTRY_RELEASE: process.env.SENTRY_RELEASE || '',
  SENTRY_TRACES_SAMPLE_RATE: Math.min(1, Math.max(0, Number(process.env.SENTRY_TRACES_SAMPLE_RATE || '0.1'))),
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

if (env.NODE_ENV === 'production' && (!env.META_APP_SECRET || !env.WHATSAPP_WEBHOOK_VERIFY_TOKEN)) {
  throw new Error('META_APP_SECRET and WHATSAPP_WEBHOOK_VERIFY_TOKEN are required in production');
}

if (env.NODE_ENV === 'production') {
  const redisUrl = new URL(env.REDIS_URL);
  if (!redisUrl.password) throw new Error('Production Redis must require authentication');
}
