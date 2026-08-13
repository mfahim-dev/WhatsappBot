import { Router, Request, Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authMiddleware } from '../middleware/auth.js';
import { businessService } from '../services/business.service.js';
import { prisma } from '../config/database.js';
import { ApiResponse } from '../types/index.js';
import { AuthenticationError } from '../utils/errors.js';

const router = Router();

// All routes require authentication
router.use(authMiddleware);

// GET: Billing info for business
router.get(
  '/:businessId/info',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();

    const business = await businessService.getBusinessById(
      req.params.businessId,
      req.user.userId
    );

    const response: ApiResponse = {
      success: true,
      data: {
        subscription: {
          status: business.subscriptionStatus,
          planId: business.subscriptionPlanId,
        },
        usage: {
          messagesUsedThisMonth: business.messagesUsedThisMonth,
          monthlyMessageLimit: business.monthlyMessageLimit,
          percentageUsed: Math.round(
            (business.messagesUsedThisMonth / business.monthlyMessageLimit) *
              100
          ),
        },
        billingCycleStart: business.billingCycleStart,
      },
      timestamp: new Date().toISOString(),
    };

    res.status(200).json(response);
  })
);

// GET: Latest payments
router.get(
  '/:businessId/payments',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();

    // Verify ownership
    const business = await businessService.getBusinessById(
      req.params.businessId,
      req.user.userId
    );

    const payments = await prisma.payment.findMany({
      where: { businessId: req.params.businessId },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });

    const response: ApiResponse = {
      success: true,
      data: payments,
      timestamp: new Date().toISOString(),
    };

    res.status(200).json(response);
  })
);

export default router;
