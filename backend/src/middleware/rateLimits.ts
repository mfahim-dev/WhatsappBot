import { rateLimit } from 'express-rate-limit';

const commonOptions = {
  standardHeaders: 'draft-8' as const,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
};

export const RATE_LIMIT_POLICY = {
  signup: { windowMs: 60 * 60 * 1000, limit: 10 },
  login: { windowMs: 15 * 60 * 1000, limit: 10 },
  webhook: { windowMs: 60 * 1000, limit: 300 },
} as const;

export const signupRateLimit = rateLimit({
  ...commonOptions,
  ...RATE_LIMIT_POLICY.signup,
  message: {
    success: false,
    error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Too many accounts created from this address. Try again later.' },
  },
});

export const loginRateLimit = rateLimit({
  ...commonOptions,
  ...RATE_LIMIT_POLICY.login,
  skipSuccessfulRequests: true,
  message: {
    success: false,
    error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Too many failed sign-in attempts. Try again in 15 minutes.' },
  },
});

export const webhookRateLimit = rateLimit({
  ...commonOptions,
  ...RATE_LIMIT_POLICY.webhook,
  message: {
    success: false,
    error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Webhook rate limit exceeded.' },
  },
});
