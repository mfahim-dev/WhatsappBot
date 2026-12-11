import crypto from 'node:crypto';
import axios from 'axios';
import { prisma as defaultPrisma } from '../config/database.js';
import { env } from '../config/env.js';
import {
  AuthenticationError,
  AuthorizationError,
  InternalServerError,
  NotFoundError,
  ValidationError,
} from '../utils/errors.js';
import { logger } from '../utils/logger.js';

export const PADDLE_USD_PLANS = {
  starter_usd: {
    id: 'starter_usd' as const,
    name: 'Global Starter',
    amountUsd: 49,
    monthlyMessageLimit: 2500,
    description: 'Appointments or COD automation for growing clinics & stores.',
  },
  growth_usd: {
    id: 'growth_usd' as const,
    name: 'Global Growth',
    amountUsd: 89,
    monthlyMessageLimit: 7500,
    description: 'Higher monthly volume with automated reminders & store sync.',
  },
  scale_usd: {
    id: 'scale_usd' as const,
    name: 'Global Scale',
    amountUsd: 129,
    monthlyMessageLimit: 20000,
    description: 'High-volume multi-branch automation for international teams.',
  },
} as const;

export type PaddlePlanId = keyof typeof PADDLE_USD_PLANS;

function getPriceIdForPlan(planId: PaddlePlanId): string {
  if (planId === 'starter_usd') return env.PADDLE_PRICE_STARTER_USD.trim();
  if (planId === 'growth_usd') return env.PADDLE_PRICE_GROWTH_USD.trim();
  return env.PADDLE_PRICE_SCALE_USD.trim();
}

export function resolvePlanFromPriceId(priceId?: string | null): PaddlePlanId | null {
  if (!priceId) return null;
  if (priceId === env.PADDLE_PRICE_STARTER_USD) return 'starter_usd';
  if (priceId === env.PADDLE_PRICE_GROWTH_USD) return 'growth_usd';
  if (priceId === env.PADDLE_PRICE_SCALE_USD) return 'scale_usd';
  return null;
}

export function verifyPaddleWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  secret: string,
  options: { maxAgeSeconds?: number; nowSeconds?: number } = {}
): boolean {
  if (!signatureHeader || !secret) return false;
  const parts = Object.fromEntries(
    signatureHeader
      .split(';')
      .map((entry) => entry.trim().split('='))
      .filter(([k, v]) => k && v)
  );
  const ts = parts.ts;
  const h1 = parts.h1;
  if (!ts || !h1 || !/^\d+$/.test(ts)) return false;

  const maxAge = options.maxAgeSeconds ?? 300;
  const nowSec = options.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - Number(ts)) > maxAge) return false;

  const signedPayload = `${ts}:${rawBody.toString('utf8')}`;
  const computed = crypto.createHmac('sha256', secret).update(signedPayload).digest('hex');

  const a = Buffer.from(computed, 'utf8');
  const b = Buffer.from(h1.toLowerCase(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export interface PaddleServiceDependencies {
  prisma?: typeof defaultPrisma;
  httpClient?: Pick<typeof axios, 'post'>;
}

export class PaddleService {
  private prisma: typeof defaultPrisma;
  private httpClient: Pick<typeof axios, 'post'>;

  constructor(deps: PaddleServiceDependencies = {}) {
    this.prisma = deps.prisma || defaultPrisma;
    this.httpClient = deps.httpClient || axios;
  }

  getBillingSummary() {
    const plans = (Object.keys(PADDLE_USD_PLANS) as PaddlePlanId[]).map((id) => ({
      ...PADDLE_USD_PLANS[id],
      configured: Boolean(env.PADDLE_API_KEY && getPriceIdForPlan(id)),
    }));
    const enabled = Boolean(env.PADDLE_API_KEY && plans.some((p) => p.configured));
    return {
      enabled,
      environment: env.PADDLE_ENVIRONMENT as 'sandbox' | 'production',
      plans,
    };
  }

  async createCheckoutSession(businessId: string, userId: string, rawPlanId: unknown) {
    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
      include: { user: { select: { email: true, fullName: true } } },
    });
    if (!business) throw new NotFoundError('Business');
    if (business.userId !== userId) throw new AuthorizationError();

    if (rawPlanId !== 'starter_usd' && rawPlanId !== 'growth_usd' && rawPlanId !== 'scale_usd') {
      throw new ValidationError('Plan must be starter_usd, growth_usd, or scale_usd', { field: 'planId' });
    }
    const planId: PaddlePlanId = rawPlanId;
    const priceId = getPriceIdForPlan(planId);

    if (!env.PADDLE_API_KEY || !priceId) {
      throw new InternalServerError(
        'Paddle USD checkout is not configured yet. Set PADDLE_API_KEY and PADDLE_PRICE_*_USD environment variables.'
      );
    }

    const apiBase =
      env.PADDLE_ENVIRONMENT === 'production'
        ? 'https://api.paddle.com'
        : 'https://sandbox-api.paddle.com';

    try {
      const response = await this.httpClient.post(
        `${apiBase}/transactions`,
        {
          items: [{ price_id: priceId, quantity: 1 }],
          currency_code: 'USD',
          custom_data: {
            businessId: business.id,
            planId,
          },
          checkout: {
            url: `${env.FRONTEND_URL.replace(/\/+$/, '')}/dashboard/billing?paddle=success`,
          },
        },
        {
          headers: {
            Authorization: `Bearer ${env.PADDLE_API_KEY}`,
            'Content-Type': 'application/json',
          },
          timeout: 15_000,
        }
      );

      const txn = response.data?.data;
      const checkoutUrl = txn?.checkout?.url || null;
      const transactionId = txn?.id || null;
      if (!transactionId) {
        throw new Error('Paddle did not return a transaction ID');
      }

      return {
        transactionId,
        checkoutUrl,
        plan: PADDLE_USD_PLANS[planId],
        environment: env.PADDLE_ENVIRONMENT,
      };
    } catch (error: any) {
      logger.error('Paddle checkout creation failed', { businessId, planId, error: error?.response?.data || error?.message });
      throw new InternalServerError('Failed to initialize Paddle USD checkout');
    }
  }

  async processWebhook(
    rawBody: Buffer,
    signatureHeader: string | undefined,
    payload: Record<string, any>
  ) {
    if (!env.PADDLE_WEBHOOK_SECRET) {
      throw new InternalServerError('PADDLE_WEBHOOK_SECRET is not configured');
    }
    if (!verifyPaddleWebhookSignature(rawBody, signatureHeader, env.PADDLE_WEBHOOK_SECRET)) {
      throw new AuthenticationError('Invalid Paddle webhook signature');
    }

    const eventType = String(payload?.event_type || '');
    const data = payload?.data || {};
    const customData = data.custom_data || {};

    let businessId: string | null = typeof customData.businessId === 'string' ? customData.businessId : null;
    const paddleSubscriptionId =
      typeof data.subscription_id === 'string'
        ? data.subscription_id
        : eventType.startsWith('subscription.') && typeof data.id === 'string'
          ? data.id
          : null;
    const paddleCustomerId = typeof data.customer_id === 'string' ? data.customer_id : null;

    if (!businessId && paddleSubscriptionId) {
      const existing = await this.prisma.business.findUnique({
        where: { paddleSubscriptionId },
        select: { id: true },
      });
      businessId = existing?.id || null;
    }

    if (!businessId) {
      return { ignored: true, reason: 'business_not_resolved', eventType };
    }

    const rawPlan =
      typeof customData.planId === 'string' && customData.planId in PADDLE_USD_PLANS
        ? (customData.planId as PaddlePlanId)
        : resolvePlanFromPriceId(data?.items?.[0]?.price?.id);

    if (eventType === 'subscription.activated' || eventType === 'subscription.updated') {
      const plan = rawPlan ? PADDLE_USD_PLANS[rawPlan] : PADDLE_USD_PLANS.starter_usd;
      const status = data.status === 'past_due' ? 'past_due' : data.status === 'canceled' ? 'canceled' : 'active';
      await this.prisma.business.update({
        where: { id: businessId },
        data: {
          billingProvider: 'paddle_usd',
          billingCurrency: 'USD',
          paddleCustomerId: paddleCustomerId || undefined,
          paddleSubscriptionId: paddleSubscriptionId || undefined,
          subscriptionStatus: status,
          subscriptionPlanId: plan.id,
          monthlyMessageLimit: status === 'active' ? plan.monthlyMessageLimit : undefined,
          billingCycleStart: status === 'active' ? new Date() : undefined,
        },
      });
      return { handled: true, eventType, businessId, status };
    }

    if (eventType === 'subscription.canceled') {
      await this.prisma.business.update({
        where: { id: businessId },
        data: {
          subscriptionStatus: 'canceled',
          monthlyMessageLimit: 100,
        },
      });
      return { handled: true, eventType, businessId, status: 'canceled' };
    }

    if (eventType === 'transaction.completed') {
      const plan = rawPlan ? PADDLE_USD_PLANS[rawPlan] : PADDLE_USD_PLANS.starter_usd;
      const referenceId = `PADDLE-${String(data.id || payload.event_id || Date.now())}`;
      const amountCents = Number(data?.details?.totals?.total || plan.amountUsd * 100);
      const amountUsd = Math.max(1, Math.round(amountCents / 100));

      await this.prisma.$transaction([
        this.prisma.payment.upsert({
          where: { referenceId },
          create: {
            businessId,
            referenceId,
            planId: plan.id,
            paymentMethod: 'paddle',
            transactionRef: String(data.id || ''),
            amount: amountUsd,
            currency: 'USD',
            status: 'succeeded',
            verifiedAt: new Date(),
          },
          update: {
            status: 'succeeded',
            verifiedAt: new Date(),
          },
        }),
        this.prisma.business.update({
          where: { id: businessId },
          data: {
            billingProvider: 'paddle_usd',
            billingCurrency: 'USD',
            paddleCustomerId: paddleCustomerId || undefined,
            paddleSubscriptionId: paddleSubscriptionId || undefined,
            subscriptionStatus: 'active',
            subscriptionPlanId: plan.id,
            monthlyMessageLimit: plan.monthlyMessageLimit,
            messagesUsedThisMonth: 0,
            billingCycleStart: new Date(),
          },
        }),
      ]);
      return { handled: true, eventType, businessId, referenceId };
    }

    return { ignored: true, eventType };
  }
}

export const paddleService = new PaddleService();
