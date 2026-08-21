import { prisma } from '../config/database.js';
import { MANUAL_PLANS, ManualPlanId, toPublicPayment } from './billing.service.js';
import { ConflictError, NotFoundError, ValidationError } from '../utils/errors.js';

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
    payload: { status: 'succeeded' | 'rejected'; rejectionReason?: string }
  ) {
    const rejectionReason = payload.rejectionReason?.trim();
    if (payload.status === 'rejected' && !rejectionReason) {
      throw new ValidationError('A rejection reason is required');
    }

    return this.db.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id: paymentId },
        include: { business: true },
      });
      if (!payment) throw new NotFoundError('Payment');
      if (payment.status !== 'pending') throw new ConflictError('This payment has already been reviewed');
      if (!payment.transactionRef) throw new ValidationError('The customer has not submitted a transaction reference');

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

  getAdminAuditLog(limit = 50) {
    return this.db.adminAuditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: Math.min(100, Math.max(1, Number.isFinite(limit) ? limit : 50)),
    });
  }
}

export const adminService = new AdminService();
