import { prisma } from '../config/database.js';
import { MANUAL_PLANS, ManualPlanId, toPublicPayment } from './billing.service.js';
import { ConflictError, NotFoundError, ValidationError } from '../utils/errors.js';
import { decryptSecret } from '../utils/secrets.js';

export class AdminService {
  constructor(private readonly db = prisma) {}

  async listPendingPayments() {
    const payments = await this.db.payment.findMany({
      where: { status: 'pending' },
      include: { business: { select: {
        id: true,
        name: true,
        industry: true,
        whatsappPhoneNumber: true,
        subscriptionPlanId: true,
        subscriptionStatus: true,
        user: { select: { id: true, email: true, fullName: true, phone: true } },
      } } },
      orderBy: { createdAt: 'desc' },
    });
    return payments.map(toPublicPayment);
  }

  async listAllPayments(statusFilter?: string) {
    const allowed = ['pending', 'succeeded', 'rejected', 'failed'];
    if (statusFilter && !allowed.includes(statusFilter)) {
      throw new ValidationError('Invalid payment status filter');
    }

    const payments = await this.db.payment.findMany({
      where: statusFilter ? { status: statusFilter } : {},
      include: { business: { select: {
        id: true,
        name: true,
        industry: true,
        whatsappPhoneNumber: true,
        user: { select: { id: true, email: true, fullName: true } },
      } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return payments.map(toPublicPayment);
  }

  async verifyPayment(
    adminUserId: string,
    adminEmail: string,
    paymentId: string,
    payload: { status: 'succeeded' | 'rejected'; rejectionReason?: string; fundsVerified?: boolean }
  ) {
    const rejectionReason = payload.rejectionReason?.trim();
    if (payload.status === 'rejected' && !rejectionReason) {
      throw new ValidationError('A rejection reason is required');
    }
    if (payload.status === 'succeeded' && payload.fundsVerified !== true) {
      throw new ValidationError('You must confirm the funds in the receiving account before approval');
    }

    return this.db.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id: paymentId },
        include: { business: true },
      });
      if (!payment) throw new NotFoundError('Payment');
      if (payment.status !== 'pending') throw new ConflictError('This payment has already been reviewed');
      if (!payment.transactionRef || !payment.paymentProofData || !payment.payerName || !payment.paidAt || payment.paidAmount !== payment.amount) {
        throw new ValidationError('Complete payment evidence is required before this invoice can be reviewed');
      }

      const verifiedAt = new Date();
      const updatedPayment = await tx.payment.update({
        where: { id: paymentId },
        data: {
          status: payload.status,
          verifiedBy: adminUserId,
          verifiedAt,
          rejectionReason: payload.status === 'rejected' ? rejectionReason : null,
        },
      });

      if (payload.status === 'succeeded') {
        const planId: ManualPlanId = payment.planId === 'growth' ? 'growth' : 'pilot';
        await tx.business.update({
          where: { id: payment.businessId },
          data: {
            subscriptionStatus: 'active',
            subscriptionPlanId: planId,
            monthlyMessageLimit: MANUAL_PLANS[planId].monthlyMessageLimit,
            isActive: true,
            billingCycleStart: verifiedAt,
          },
        });
      }

      await tx.adminAuditLog.create({
        data: {
          adminId: adminUserId,
          adminEmail,
          action: payload.status === 'succeeded' ? 'verify_payment' : 'reject_payment',
          targetType: 'payment',
          targetId: paymentId,
          details: {
            referenceId: payment.referenceId,
            transactionRef: payment.transactionRef,
            payerName: payment.payerName,
            paidAt: payment.paidAt.toISOString(),
            paidAmount: payment.paidAmount,
            receiptFileName: payment.proofFileName,
            amount: payment.amount,
            planId: payment.planId,
            status: payload.status,
            rejectionReason: rejectionReason || null,
            businessId: payment.businessId,
            businessName: payment.business.name,
          },
        },
      });

      return toPublicPayment(updatedPayment);
    });
  }

  async getUsageOverview() {
    const [totalBusinesses, activeBusinesses, pendingPaymentsCount, aiRepliesAggregate, businesses] = await Promise.all([
      this.db.business.count(),
      this.db.business.count({ where: { isActive: true, subscriptionStatus: 'active' } }),
      this.db.payment.count({ where: { status: 'pending' } }),
      this.db.business.aggregate({ _sum: { messagesUsedThisMonth: true } }),
      this.db.business.findMany({ select: { subscriptionStatus: true, subscriptionPlanId: true } }),
    ]);

    let free = 0;
    let pilot = 0;
    let growth = 0;
    let estimatedMrrPkr = 0;
    for (const business of businesses) {
      if (business.subscriptionStatus !== 'active') {
        free++;
      } else if (business.subscriptionPlanId === 'growth') {
        growth++;
        estimatedMrrPkr += MANUAL_PLANS.growth.amountPkr;
      } else {
        pilot++;
        estimatedMrrPkr += MANUAL_PLANS.pilot.amountPkr;
      }
    }

    return {
      totalBusinesses,
      activeBusinesses,
      pendingPaymentsCount,
      totalAiRepliesThisMonth: aiRepliesAggregate._sum.messagesUsedThisMonth || 0,
      estimatedMrrPkr,
      activePlanBreakdown: { free, pilot, growth },
    };
  }

  async listTenants() {
    return this.db.business.findMany({
      select: {
        id: true,
        name: true,
        industry: true,
        isActive: true,
        subscriptionStatus: true,
        subscriptionPlanId: true,
        monthlyMessageLimit: true,
        messagesUsedThisMonth: true,
        billingCycleStart: true,
        createdAt: true,
        whatsappPhoneNumber: true,
        user: { select: { id: true, fullName: true, email: true, phone: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async updateTenantPlan(
    adminUserId: string,
    adminEmail: string,
    businessId: string,
    payload: { planId?: unknown; monthlyMessageLimit?: unknown; isActive?: unknown }
  ) {
    const planId = payload.planId;
    if (planId !== 'free' && planId !== 'pilot' && planId !== 'growth') throw new ValidationError('Plan must be free, pilot, or growth');
    if (!Number.isInteger(payload.monthlyMessageLimit) || Number(payload.monthlyMessageLimit) < 0 || Number(payload.monthlyMessageLimit) > 1_000_000) {
      throw new ValidationError('Monthly quota must be between 0 and 1,000,000');
    }
    if (typeof payload.isActive !== 'boolean') throw new ValidationError('Tenant active status is required');
    const isActive = payload.isActive;

    return this.db.$transaction(async (tx) => {
      const existing = await tx.business.findUnique({ where: { id: businessId } });
      if (!existing) throw new NotFoundError('Business');
      const updated = await tx.business.update({
        where: { id: businessId },
        data: {
          subscriptionStatus: planId === 'free' ? 'free' : 'active',
          subscriptionPlanId: planId === 'free' ? null : planId,
          monthlyMessageLimit: Number(payload.monthlyMessageLimit),
          isActive,
        },
        select: { id: true, name: true, subscriptionStatus: true, subscriptionPlanId: true, monthlyMessageLimit: true, isActive: true },
      });
      await tx.adminAuditLog.create({
        data: {
          adminId: adminUserId,
          adminEmail,
          action: 'override_plan',
          targetType: 'business',
          targetId: businessId,
          details: {
            businessName: existing.name,
            previousPlan: existing.subscriptionPlanId || 'free',
            nextPlan: planId,
            previousQuota: existing.monthlyMessageLimit,
            nextQuota: Number(payload.monthlyMessageLimit),
            isActive,
          },
        },
      });
      return updated;
    });
  }

  async getPaymentProof(paymentId: string) {
    const payment = await this.db.payment.findUnique({
      where: { id: paymentId },
      select: { paymentProofData: true, proofMimeType: true, proofFileName: true },
    });
    if (!payment?.paymentProofData || !payment.proofMimeType) throw new NotFoundError('Payment receipt');
    const proofData = decryptSecret(payment.paymentProofData);
    const marker = ';base64,';
    const offset = proofData.indexOf(marker);
    if (offset < 0) throw new NotFoundError('Payment receipt');
    return {
      buffer: Buffer.from(proofData.slice(offset + marker.length), 'base64'),
      mimeType: payment.proofMimeType,
      fileName: payment.proofFileName || 'payment-receipt',
    };
  }

  getAdminAuditLog(limit = 50) {
    return this.db.adminAuditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: Math.min(100, Math.max(1, Number.isFinite(limit) ? limit : 50)),
    });
  }
}

export const adminService = new AdminService();
