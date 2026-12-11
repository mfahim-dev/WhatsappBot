import crypto from 'node:crypto';
import { prisma } from '../config/database.js';
import { env } from '../config/env.js';
import { ConflictError, InternalServerError, NotFoundError, ValidationError } from '../utils/errors.js';
import { encryptSecret } from '../utils/secrets.js';
import { paddleService } from './paddle.service.js';

export const MANUAL_PLANS = {
  pilot: { amountPkr: 12000, monthlyMessageLimit: 1000 },
  growth: { amountPkr: 25000, monthlyMessageLimit: 3000 },
} as const;

export type ManualPlanId = keyof typeof MANUAL_PLANS;
export type ManualPaymentMethod = 'raast' | 'bank_transfer';

const DEMO_PAYMENT_DETAILS = {
  accountTitle: 'Demo Business Account',
  bank: 'Demo Bank Pakistan',
  accountNumber: '00012345678901',
  iban: 'PK00DEMO0000001234567890',
  raastId: '0300-0000000',
  isDemo: true,
  demoMethods: ['raast', 'bank_transfer'] as ManualPaymentMethod[],
} as const;

export function toPublicPayment<T extends { legacyReceiptData?: unknown; paymentProofData?: unknown }>(payment: T) {
  const { legacyReceiptData: _legacyReceiptData, paymentProofData, ...safePayment } = payment;
  return { ...safePayment, hasPaymentProof: Boolean(paymentProofData) };
}

function paymentDetailsFromEnvironment() {
  const details = {
    accountTitle: env.MANUAL_PAYMENT_ACCOUNT_TITLE.trim(),
    bank: env.MANUAL_PAYMENT_BANK_NAME.trim(),
    accountNumber: env.MANUAL_PAYMENT_ACCOUNT_NUMBER.trim(),
    iban: env.MANUAL_PAYMENT_IBAN.trim(),
    raastId: env.MANUAL_PAYMENT_RAAST_ID.trim(),
    isDemo: false,
    demoMethods: [] as ManualPaymentMethod[],
  };

  const hasRaast = Boolean(details.accountTitle && details.raastId);
  const hasBank = Boolean(details.accountTitle && details.bank && details.accountNumber && details.iban);
  return { details, hasRaast, hasBank };
}

export function manualPaymentDetails(method?: ManualPaymentMethod) {
  const configured = paymentDetailsFromEnvironment();
  if (method) {
    const methodIsConfigured = method === 'raast' ? configured.hasRaast : configured.hasBank;
    if (methodIsConfigured) return configured.details;
    return env.NODE_ENV !== 'production'
      ? { ...DEMO_PAYMENT_DETAILS, demoMethods: [method] }
      : null;
  }

  if (configured.hasRaast && configured.hasBank) return configured.details;
  if (env.NODE_ENV === 'production') {
    return configured.hasRaast || configured.hasBank ? configured.details : null;
  }

  const demoMethods: ManualPaymentMethod[] = [];
  if (!configured.hasRaast) demoMethods.push('raast');
  if (!configured.hasBank) demoMethods.push('bank_transfer');
  return {
    accountTitle: configured.details.accountTitle || DEMO_PAYMENT_DETAILS.accountTitle,
    bank: configured.hasBank ? configured.details.bank : DEMO_PAYMENT_DETAILS.bank,
    accountNumber: configured.hasBank ? configured.details.accountNumber : DEMO_PAYMENT_DETAILS.accountNumber,
    iban: configured.hasBank ? configured.details.iban : DEMO_PAYMENT_DETAILS.iban,
    raastId: configured.hasRaast ? configured.details.raastId : DEMO_PAYMENT_DETAILS.raastId,
    isDemo: demoMethods.length > 0,
    demoMethods,
  };
}

function requireManualPaymentDetails(method: ManualPaymentMethod) {
  const details = manualPaymentDetails(method);

  if (!details) throw new InternalServerError(`${method === 'raast' ? 'Raast' : 'Bank transfer'} payment details are not configured yet. Please contact support.`);

  return details;
}

function configuredManualPaymentDetails() {
  return manualPaymentDetails();
}

function parsePlan(plan: unknown): ManualPlanId {
  if (plan !== 'pilot' && plan !== 'growth') {
    throw new ValidationError('Plan must be either pilot or growth');
  }
  return plan;
}

function validateReceiptData(data: string, mimeType: string) {
  const encoded = data.slice(data.indexOf(',') + 1);
  const buffer = Buffer.from(encoded, 'base64');
  const isPng = mimeType === 'image/png' && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const isJpeg = mimeType === 'image/jpeg' && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isWebp = mimeType === 'image/webp' && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  if (buffer.length < 32 || (!isPng && !isJpeg && !isWebp)) throw new ValidationError('The uploaded receipt does not match its image format');
}

export class BillingService {
  async getBillingInfo(businessId: string) {
    const business = await prisma.business.findUnique({ where: { id: businessId } });
    if (!business) throw new NotFoundError('Business');

    return {
      subscription: {
        status: business.subscriptionStatus,
        planId: business.subscriptionPlanId,
        billingProvider: business.billingProvider || 'manual_pkr',
        billingCurrency: business.billingCurrency || 'PKR',
      },
      usage: {
        messagesUsedThisMonth: business.messagesUsedThisMonth,
        monthlyMessageLimit: business.monthlyMessageLimit,
        percentageUsed: Math.round((business.messagesUsedThisMonth / Math.max(1, business.monthlyMessageLimit)) * 100),
      },
      billingCycleStart: business.billingCycleStart,
      manualPaymentDetails: configuredManualPaymentDetails(),
      paddle: paddleService.getBillingSummary(),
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
    const paymentMethod: ManualPaymentMethod = input.paymentMethod === 'bank_transfer' ? 'bank_transfer' : 'raast';
    const customerNotes = typeof input.notes === 'string' ? input.notes.trim().slice(0, 500) : '';
    const paymentDetails = requireManualPaymentDetails(paymentMethod);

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

  async submitTransaction(businessId: string, input: Record<string, unknown>) {
    const { paymentId, transactionRef, payerName, paidAt, paidAmount, proofData, proofFileName, proofMimeType } = input;
    if (typeof paymentId !== 'string' || !paymentId) throw new ValidationError('Payment ID is required');
    if (typeof transactionRef !== 'string' || transactionRef.trim().length < 4) {
      throw new ValidationError('Enter a valid bank or Raast transaction reference');
    }

    const payment = await prisma.payment.findFirst({ where: { id: paymentId, businessId } });
    if (!payment) throw new NotFoundError('Payment');
    if (payment.status !== 'pending') throw new ConflictError('Only pending payments can be updated');
    if (typeof payerName !== 'string' || payerName.trim().length < 3) throw new ValidationError('Enter the sender account title');
    const parsedPaidAt = typeof paidAt === 'string' ? new Date(paidAt) : null;
    if (!parsedPaidAt || Number.isNaN(parsedPaidAt.getTime()) || parsedPaidAt > new Date()) throw new ValidationError('Enter a valid payment date and time');
    if (!Number.isInteger(paidAmount) || paidAmount !== payment.amount) throw new ValidationError(`Paid amount must match the invoice amount of PKR ${payment.amount}`);
    if (proofMimeType !== 'image/jpeg' && proofMimeType !== 'image/png' && proofMimeType !== 'image/webp') throw new ValidationError('Upload a JPG, PNG, or WebP payment receipt');
    if (typeof proofData !== 'string' || !proofData.startsWith(`data:${proofMimeType};base64,`)) throw new ValidationError('A valid payment receipt image is required');
    if (Buffer.byteLength(proofData, 'utf8') > 2_000_000) throw new ValidationError('Payment receipt must be smaller than 1.5 MB');
    validateReceiptData(proofData, proofMimeType);

    const updated = await prisma.payment.update({
      where: { id: payment.id },
      data: {
        transactionRef: transactionRef.trim().slice(0, 100),
        payerName: payerName.trim().slice(0, 120),
        paidAt: parsedPaidAt,
        paidAmount,
        proofFileName: typeof proofFileName === 'string' ? proofFileName.trim().slice(0, 180) : 'payment-receipt',
        proofMimeType,
        paymentProofData: encryptSecret(proofData),
      },
    });
    return toPublicPayment(updated);
  }
}

export const billingService = new BillingService();
