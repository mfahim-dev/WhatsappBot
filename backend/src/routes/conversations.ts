import { Router, Request, Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authMiddleware } from '../middleware/auth.js';
import { prisma } from '../config/database.js';
import { ApiResponse, PaginatedResponse } from '../types/index.js';
import { PAGINATION } from '../config/constants.js';

const router = Router();

// All routes require authentication
router.use(authMiddleware);

// GET: List conversations for a business
router.get(
  '/business/:businessId',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new Error('Unauthorized');

    const { businessId } = req.params;
    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(
      parseInt(req.query.limit as string) || PAGINATION.DEFAULT_LIMIT,
      PAGINATION.MAX_LIMIT
    );

    // Verify business ownership
    const business = await prisma.business.findFirst({
      where: {
        id: businessId,
        userId: req.user.userId,
      },
    });

    if (!business) throw new Error('Unauthorized');

    const total = await prisma.conversation.count({
      where: { businessId },
    });

    const conversations = await prisma.conversation.findMany({
      where: { businessId },
      include: {
        messageHistory: {
          orderBy: { createdAt: 'desc' },
          take: 5, // Last 5 messages preview
        },
      },
      orderBy: { lastMessageAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    });

    const response: ApiResponse<PaginatedResponse<any>> = {
      success: true,
      data: {
        data: conversations,
        pagination: {
          total,
          page,
          limit,
          pages: Math.ceil(total / limit),
        },
      },
      timestamp: new Date().toISOString(),
    };

    res.status(200).json(response);
  })
);

// GET: Get single conversation with full history
router.get(
  '/:conversationId',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new Error('Unauthorized');

    const conversation = await prisma.conversation.findFirst({
      where: {
        id: req.params.conversationId,
        user: { id: req.user.userId },
      },
      include: {
        messageHistory: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!conversation) throw new Error('Not found');

    const response: ApiResponse = {
      success: true,
      data: conversation,
      timestamp: new Date().toISOString(),
    };

    res.status(200).json(response);
  })
);

export default router;
