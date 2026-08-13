import { Router, Request, Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authMiddleware } from '../middleware/auth.js';
import { prisma } from '../config/database.js';
import { ApiResponse, PaginatedResponse } from '../types/index.js';
import { PAGINATION } from '../config/constants.js';
import { whatsappService } from '../services/whatsapp.service.js';
import { AuthenticationError, AuthorizationError, NotFoundError, ValidationError } from '../utils/errors.js';

const router = Router();

// All routes require authentication
router.use(authMiddleware);

// GET: List conversations for a business
router.get(
  '/business/:businessId',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();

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

    if (!business) throw new AuthorizationError();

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

router.get(
  '/business/:businessId/leads',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();
    const business = await prisma.business.findFirst({
      where: { id: req.params.businessId, userId: req.user.userId },
    });
    if (!business) throw new NotFoundError('Business');

    const leads = await prisma.lead.findMany({
      where: { businessId: business.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    res.json({ success: true, data: leads, timestamp: new Date().toISOString() });
  })
);

// GET: Get single conversation with full history
router.get(
  '/:conversationId',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();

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

    if (!conversation) throw new NotFoundError('Conversation');

    const response: ApiResponse = {
      success: true,
      data: conversation,
      timestamp: new Date().toISOString(),
    };

    res.status(200).json(response);
  })
);

router.patch(
  '/:conversationId/takeover',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();
    const conversation = await prisma.conversation.findFirst({
      where: { id: req.params.conversationId, userId: req.user.userId },
    });
    if (!conversation) throw new NotFoundError('Conversation');

    const updated = await prisma.conversation.update({
      where: { id: conversation.id },
      data: { isHumanTakeover: Boolean(req.body.enabled) },
    });
    res.json({ success: true, data: updated, timestamp: new Date().toISOString() });
  })
);

router.post(
  '/:conversationId/reply',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();
    const message = String(req.body.message || '').trim();
    if (!message || message.length > 1000) {
      throw new ValidationError('A message between 1 and 1000 characters is required', {
        field: 'message',
      });
    }

    const conversation = await prisma.conversation.findFirst({
      where: { id: req.params.conversationId, userId: req.user.userId },
    });
    if (!conversation) throw new NotFoundError('Conversation');

    const whatsappMessageId = await whatsappService.sendMessage(
      conversation.businessId,
      conversation.customerPhoneNumber,
      message
    );
    const saved = await prisma.message.create({
      data: {
        conversationId: conversation.id,
        role: 'assistant',
        content: message,
        whatsappMessageId,
      },
    });
    await prisma.conversation.update({
      where: { id: conversation.id },
      data: { isHumanTakeover: true, lastMessageAt: new Date() },
    });
    res.status(201).json({ success: true, data: saved, timestamp: new Date().toISOString() });
  })
);

export default router;
