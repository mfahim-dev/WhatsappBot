import { Router, Request, Response } from 'express';
import { authMiddleware } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { prisma } from '../config/database.js';
import { aiService } from '../services/ai.service.js';
import { env } from '../config/env.js';
import { AuthenticationError, NotFoundError, ValidationError } from '../utils/errors.js';

const router = Router();
const SIMULATOR_PHONE = 'simulator-customer';
const bookingKeywords = ['appointment', 'book', 'booking', 'consultation', 'schedule', 'order', 'buy', 'quote', 'reservation', 'viewing', 'interested'];
const takeoverKeywords = ['human', 'person', 'agent', 'staff', 'call me', 'representative'];

router.use(authMiddleware);

router.post(
  '/message',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();

    const businessId = String(req.body.businessId || '');
    const text = String(req.body.message || '').trim();
    if (!text || text.length > 1000) {
      throw new ValidationError('A message between 1 and 1000 characters is required', { field: 'message' });
    }

    const business = await prisma.business.findFirst({
      where: { id: businessId, userId: req.user.userId },
    });
    if (!business) throw new NotFoundError('Business');

    let conversation = await prisma.conversation.findUnique({
      where: { businessId_customerPhoneNumber: { businessId, customerPhoneNumber: SIMULATOR_PHONE } },
    });
    if (!conversation) {
      conversation = await prisma.conversation.create({
        data: {
          businessId,
          userId: req.user.userId,
          customerPhoneNumber: SIMULATOR_PHONE,
          customerName: 'Test Customer',
        },
      });
    }

    const incoming = await prisma.message.create({
      data: { conversationId: conversation.id, role: 'user', content: text },
    });
    const normalized = text.toLowerCase();
    const bookingRequested = bookingKeywords.some((keyword) => normalized.includes(keyword));
    const takeoverRequested = takeoverKeywords.some((keyword) => normalized.includes(keyword));

    if (bookingRequested) {
      await prisma.lead.upsert({
        where: { conversationId: conversation.id },
        update: { notes: text, status: 'new' },
        create: {
          businessId,
          conversationId: conversation.id,
          customerName: 'Test Customer',
          customerPhone: SIMULATOR_PHONE,
          notes: text,
        },
      });
    }

    const history = await prisma.message.findMany({
      where: { conversationId: conversation.id, id: { not: incoming.id } },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });

    let reply: string;
    let mode: 'ai' | 'preview' | 'handoff';
    const handedOff = takeoverRequested || business.isBotPaused || conversation.isHumanTakeover;

    if (handedOff) {
      reply = business.isBotPaused
        ? 'The assistant is paused. A staff member can continue this test from the Conversations inbox.'
        : 'Of course. I have marked this conversation for a staff member to continue.';
      mode = 'handoff';
    } else if (env.ANTHROPIC_API_KEY) {
      const prompt = await aiService.getDefaultPrompt(businessId);
      const response = await aiService.generateResponse({
        conversationHistory: history.reverse().map((message) => ({
          role: message.role as 'user' | 'assistant',
          content: message.content,
        })),
        businessSystemPrompt: prompt,
        userMessage: text,
        language: business.language,
      });
      reply = response.content;
      mode = 'ai';
    } else {
      reply = aiService.generatePreviewResponse(business, text, bookingRequested);
      mode = 'preview';
    }

    const assistantMessage = await prisma.message.create({
      data: { conversationId: conversation.id, role: 'assistant', content: reply },
    });
    await prisma.conversation.update({
      where: { id: conversation.id },
      data: {
        lastMessageAt: new Date(),
        appointmentRequested: bookingRequested || conversation.appointmentRequested,
        isHumanTakeover: handedOff,
      },
    });

    res.status(201).json({
      success: true,
      data: {
        conversationId: conversation.id,
        message: assistantMessage,
        mode,
        leadCreated: bookingRequested,
        handedOff,
      },
      timestamp: new Date().toISOString(),
    });
  })
);

router.delete(
  '/conversation/:businessId',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();
    const business = await prisma.business.findFirst({
      where: { id: req.params.businessId, userId: req.user.userId },
    });
    if (!business) throw new NotFoundError('Business');

    const conversation = await prisma.conversation.findUnique({
      where: {
        businessId_customerPhoneNumber: {
          businessId: business.id,
          customerPhoneNumber: SIMULATOR_PHONE,
        },
      },
    });
    if (conversation) {
      await prisma.lead.deleteMany({ where: { conversationId: conversation.id } });
      await prisma.conversation.delete({ where: { id: conversation.id } });
    }

    res.json({ success: true, data: { reset: true }, timestamp: new Date().toISOString() });
  })
);

export default router;
