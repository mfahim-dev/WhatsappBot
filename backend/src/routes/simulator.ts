import { Router, Request, Response } from 'express';
import { authMiddleware } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { prisma } from '../config/database.js';
import { aiService } from '../services/ai.service.js';
import { env } from '../config/env.js';
import { AuthenticationError, NotFoundError, ValidationError } from '../utils/errors.js';
import { getClaudeRates } from '../services/aiPricing.js';
import { pausedResponse } from '../services/previewEngine.js';
import { publishBusinessEvent } from '../services/realtime.js';
import { businessService } from '../services/business.service.js';
import { consumeTenantRateLimit } from '../middleware/rateLimits.js';

const router = Router();
const SIMULATOR_PHONE = 'simulator-customer';
router.use(authMiddleware);

function getSimulatorStatus() {
  const live = Boolean(env.ANTHROPIC_API_KEY);
  const rates = getClaudeRates(env.ANTHROPIC_MODEL);
  return {
    mode: live ? 'ai' : 'preview',
    provider: live ? 'Anthropic' : 'Free preview engine',
    model: live ? env.ANTHROPIC_MODEL : null,
    inputUsdPerMillionTokens: rates?.input ?? null,
    outputUsdPerMillionTokens: rates?.output ?? null,
    currentApiCostUsd: live ? null : 0,
  };
}

router.get('/status', (_req: Request, res: Response) => {
  res.json({
    success: true,
    data: getSimulatorStatus(),
    timestamp: new Date().toISOString(),
  });
});

router.get(
  '/bootstrap/:businessId',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();

    const [business, conversation] = await Promise.all([
      prisma.business.findFirst({
        where: { id: req.params.businessId, userId: req.user.userId },
        select: { id: true, name: true, assistantName: true },
      }),
      prisma.conversation.findFirst({
        where: {
          businessId: req.params.businessId,
          userId: req.user.userId,
          customerPhoneNumber: SIMULATOR_PHONE,
        },
        include: { messageHistory: { orderBy: { createdAt: 'asc' } } },
      }),
    ]);

    if (!business) throw new NotFoundError('Business');

    res.json({
      success: true,
      data: { status: getSimulatorStatus(), business, conversation },
      timestamp: new Date().toISOString(),
    });
  })
);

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

    await consumeTenantRateLimit(business.id, 'simulator', 30, 60_000);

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
    const preview = aiService.generatePreviewResult(business, text);
    const bookingRequested = preview.intent === 'booking';
    const takeoverRequested = preview.intent === 'handoff';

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
      publishBusinessEvent({ type: 'lead.updated', businessId, data: { conversationId: conversation.id } });
    }

    const history = await prisma.message.findMany({
      where: { conversationId: conversation.id, id: { not: incoming.id } },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });

    let reply: string;
    let mode: 'ai' | 'preview' | 'handoff';
    const handedOff = takeoverRequested || preview.safetyHandoff || business.isBotPaused || conversation.isHumanTakeover;

    if (handedOff) {
      reply = business.isBotPaused ? pausedResponse(business.language) : preview.content;
      mode = 'handoff';
    } else if (env.ANTHROPIC_API_KEY) {
      await businessService.reserveMessageQuota(businessId);
      const prompt = await aiService.getDefaultPrompt(businessId);
      let response;
      try {
        response = await aiService.generateResponse({
          conversationHistory: history.reverse().map((message) => ({
            role: message.role as 'user' | 'assistant',
            content: message.content,
          })),
          businessSystemPrompt: prompt,
          userMessage: text,
          language: business.language,
        });
      } catch (error) {
        await businessService.refundMessageQuota(businessId);
        throw error;
      }
      reply = response.content;
      mode = 'ai';
    } else {
      reply = preview.content;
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
    publishBusinessEvent({ type: 'conversation.updated', businessId, data: { conversationId: conversation.id } });

    res.status(201).json({
      success: true,
      data: {
        conversationId: conversation.id,
        message: assistantMessage,
        mode,
        leadCreated: bookingRequested,
        handedOff,
        intent: preview.intent,
        estimatedCostUsd: mode === 'ai' ? undefined : 0,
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
    publishBusinessEvent({ type: 'conversation.updated', businessId: business.id });

    res.json({ success: true, data: { reset: true }, timestamp: new Date().toISOString() });
  })
);

export default router;
