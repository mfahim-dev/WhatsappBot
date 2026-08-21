import crypto from 'node:crypto';
import { prisma } from '../config/database.js';
import { env } from '../config/env.js';
import { ConflictError, InternalServerError, NotFoundError, ValidationError } from '../utils/errors.js';

export const MANUAL_PLANS = {
  pilot: { amountPkr: 12000, monthlyMessageLimit: 1000 },
  growth: { amountPkr: 25000, monthlyMessageLimit: 3000 },
} as const;

export type ManualPlanId = keyof typeof MANUAL_PLANS;

export function toPublicPayment<T extends { legacyReceiptData?: unknown }>(payment: T) {
  const { legacyReceiptData: _legacyReceiptData, ...safePayment } = payment;
  return safePayment;
}

function requireManualPaymentDetails() {
  const details = {
    accountTitle: env.MANUAL_PAYMENT_ACCOUNT_TITLE.trim(),
    bank: env.MANUAL_PAYMENT_BANK_NAME.trim(),
    raastId: env.MANUAL_PAYMENT_RAAST_ID.trim(),
  };

  if (!details.accountTitle || !details.bank || !details.raastId) {
    throw new InternalServerError('Manual payment details are not configured yet. Please contact support.');
  }

  return details;
}

function configuredManualPaymentDetails() {
  const details = {
    accountTitle: env.MANUAL_PAYMENT_ACCOUNT_TITLE.trim(),
    bank: env.MANUAL_PAYMENT_BANK_NAME.trim(),
    raastId: env.MANUAL_PAYMENT_RAAST_ID.trim(),
  };
  return details.accountTitle && details.bank && details.raastId ? details : null;
}

function parsePlan(plan: unknown): ManualPlanId {
  if (plan !== 'pilot' && plan !== 'growth') {
    throw new ValidationError('Plan must be either pilot or growth');
  }
  return plan;
}

export class BillingService {
  async getBillingInfo(businessId: string) {
    const business = await prisma.business.findUnique({ where: { id: businessId } });
    if (!business) throw new NotFoundError('Business');

    return {
      subscription: { status: business.subscriptionStatus, planId: business.subscriptionPlanId },
      usage: {
        messagesUsedThisMonth: business.messagesUsedThisMonth,
        monthlyMessageLimit: business.monthlyMessageLimit,
        percentageUsed: Math.round((business.messagesUsedThisMonth / Math.max(1, business.monthlyMessageLimit)) * 100),
      },
      billingCycleStart: business.billingCycleStart,
      manualPaymentDetails: configuredManualPaymentDetails(),
    };
  }

  async listPayments(businessId: string) {
    const payments = await prisma.payment.findMany({
      where: { businessId },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    return payments.map(toPublicPayment);
  }

  async requestActivation(
    businessId: string,
    input: { plan?: unknown; paymentMethod?: unknown; notes?: unknown }
  ) {
    const planId = parsePlan(input.plan ?? 'pilot');
    const paymentMethod = input.paymentMethod === 'bank_transfer' ? 'bank_transfer' : 'raast';
    const customerNotes = typeof input.notes === 'string' ? input.notes.trim().slice(0, 500) : '';
    const paymentDetails = requireManualPaymentDetails();

    const existing = await prisma.payment.findFirst({
      where: { businessId, status: 'pending' },
      orderBy: { createdAt: 'desc' },
    });
    if (existing) {
      throw new ConflictError(`A payment request is already pending (${existing.referenceId})`);
    }

    const plan = MANUAL_PLANS[planId];
    const referenceId = `INV-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const payment = await prisma.payment.create({
      data: {
        businessId,
        referenceId,
        planId,
        paymentMethod,
        customerNotes: customerNotes || null,
        amount: plan.amountPkr,
        currency: 'PKR',
        status: 'pending',
      },
    });

    return { payment: toPublicPayment(payment), paymentDetails };
  }

  async submitTransaction(businessId: string, paymentId: unknown, transactionRef: unknown) {
    if (typeof paymentId !== 'string' || !paymentId) throw new ValidationError('Payment ID is required');
    if (typeof transactionRef !== 'string' || transactionRef.trim().length < 4) {
      throw new ValidationError('Enter a valid bank or Raast transaction reference');
    }

    const payment = await prisma.payment.findFirst({ where: { id: paymentId, businessId } });
    if (!payment) throw new NotFoundError('Payment');
    if (payment.status !== 'pending') throw new ConflictError('Only pending payments can be updated');

    const updated = await prisma.payment.update({
      where: { id: payment.id },
      data: { transactionRef: transactionRef.trim().slice(0, 100) },
    });
    return toPublicPayment(updated);
  }
}

export const billingService = new BillingService();
