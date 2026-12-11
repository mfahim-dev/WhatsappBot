import { rateLimit } from 'express-rate-limit';
import { NextFunction, Request, Response } from 'express';
import { getRedisClient } from '../config/redis.js';
import { RateLimitError } from '../utils/errors.js';

const commonOptions = {
  standardHeaders: 'draft-8' as const,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
};

export const RATE_LIMIT_POLICY = {
  signup: { windowMs: 60 * 60 * 1000, limit: 10 },
  login: { windowMs: 15 * 60 * 1000, limit: 10 },
  webhook: { windowMs: 60 * 1000, limit: 300 },
  demo: { windowMs: 60 * 1000, limit: 30 },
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

export const demoRateLimit = rateLimit({
  ...commonOptions,
  ...RATE_LIMIT_POLICY.demo,
  message: {
    success: false,
    error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Too many demo messages from this address. Please wait a minute.' },
  },
});

export async function consumeTenantRateLimit(
  businessId: string,
  scope: string,
  limit: number,
  windowMs: number
) {
  if (process.env.NODE_ENV === 'test') return;
  const redis = await getRedisClient();
  const key = `wa:ratelimit:${businessId}:${scope}`;
  const count = Number(await redis.eval(
    `local value = redis.call('INCR', KEYS[1])
     if value == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
     return value`,
    1,
    key,
    String(windowMs)
  ));
  if (count > limit) throw new RateLimitError(`Tenant ${scope} rate limit exceeded`);
}

export async function tenantWebhookRateLimit(req: Request, _res: Response, next: NextFunction) {
  try {
    if (!req.webhookBusinessId) throw new RateLimitError('Webhook tenant was not resolved');
    await consumeTenantRateLimit(req.webhookBusinessId, 'webhook', RATE_LIMIT_POLICY.webhook.limit, RATE_LIMIT_POLICY.webhook.windowMs);
    next();
  } catch (error) {
    next(error);
  }
}

export async function reserveTenantQueueSlot(businessId: string, limit = 500) {
  if (process.env.NODE_ENV === 'test') return;
  const redis = await getRedisClient();
  const key = `wa:queue-depth:${businessId}:message-processor`;
  const count = Number(await redis.eval(
    `local value = redis.call('INCR', KEYS[1])
     if value == 1 then redis.call('EXPIRE', KEYS[1], 3600) end
     return value`,
    1,
    key
  ));
  if (count > limit) {
    await redis.decr(key);
    throw new RateLimitError('Tenant message queue is full');
  }
}

export async function releaseTenantQueueSlot(businessId: string) {
  if (process.env.NODE_ENV === 'test') return;
  const redis = await getRedisClient();
  const key = `wa:queue-depth:${businessId}:message-processor`;
  await redis.eval(
    `local value = tonumber(redis.call('GET', KEYS[1]) or '0')
     if value <= 1 then return redis.call('DEL', KEYS[1]) end
     return redis.call('DECR', KEYS[1])`,
    1,
    key
  );
}
