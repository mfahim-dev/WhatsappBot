import dotenv from 'dotenv';
import * as Sentry from '@sentry/node';

dotenv.config({ path: '.env.local' });

const tracesSampleRate = Number(process.env.SENTRY_TRACES_SAMPLE_RATE || '0.1');

Sentry.init({
  dsn: process.env.SENTRY_DSN || undefined,
  enabled: Boolean(process.env.SENTRY_DSN),
  environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV || 'development',
  release: process.env.SENTRY_RELEASE || undefined,
  sendDefaultPii: false,
  tracesSampleRate: Number.isFinite(tracesSampleRate)
    ? Math.min(1, Math.max(0, tracesSampleRate))
    : 0.1,
});
