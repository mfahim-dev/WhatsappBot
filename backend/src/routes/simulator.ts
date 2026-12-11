import { Router, Request, Response } from 'express';
import crypto from 'node:crypto';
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
import { appointmentService } from '../services/appointment.service.js';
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

    const [business, conversation, demoLinks] = await Promise.all([
      prisma.business.findFirst({
        where: { id: req.params.businessId, userId: req.user.userId },
        select: { id: true, name: true, assistantName: true, language: true, workflowMode: true },
      }),
      prisma.conversation.findFirst({
        where: {
          businessId: req.params.businessId,
          userId: req.user.userId,
          customerPhoneNumber: SIMULATOR_PHONE,
        },
        include: { messageHistory: { orderBy: { createdAt: 'asc' } } },
      }),
      prisma.demoLink.findMany({
        where: { businessId: req.params.businessId, isActive: true },
        orderBy: { createdAt: 'desc' },
        take: 15,
      }),
    ]);

    if (!business) throw new NotFoundError('Business');

    const upcomingSlots =
      business.workflowMode === 'appointments'
        ? await appointmentService.getUpcomingSlotsSummary(business.id, 6)
        : [];

    res.json({
      success: true,
      data: { status: getSimulatorStatus(), business, conversation, upcomingSlots, demoLinks },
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
    const upcomingSlots =
      business.workflowMode === 'appointments'
        ? await appointmentService.getUpcomingSlotsSummary(business.id, 6)
        : [];
    const preview = aiService.generatePreviewResult({ ...business, upcomingSlots }, text);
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

// GET /api/simulator/demos/:businessId — List shareable personalized demo links
router.get(
  '/demos/:businessId',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();
    const business = await prisma.business.findFirst({
      where: { id: req.params.businessId, userId: req.user.userId },
      select: { id: true },
    });
    if (!business) throw new NotFoundError('Business');

    const demos = await prisma.demoLink.findMany({
      where: { businessId: business.id },
      orderBy: { createdAt: 'desc' },
      take: 25,
    });

    res.json({ success: true, data: demos, timestamp: new Date().toISOString() });
  })
);

// POST /api/simulator/demos/:businessId — Create personalized demo link for a prospect
router.post(
  '/demos/:businessId',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();
    const business = await prisma.business.findFirst({
      where: { id: req.params.businessId, userId: req.user.userId },
      select: { id: true, language: true },
    });
    if (!business) throw new NotFoundError('Business');

    const prospectName = typeof req.body?.prospectName === 'string' ? req.body.prospectName.trim().slice(0, 100) : '';
    const prospectBusinessName =
      typeof req.body?.prospectBusinessName === 'string' ? req.body.prospectBusinessName.trim().slice(0, 120) : '';
    const prospectPhone =
      typeof req.body?.prospectPhone === 'string' ? req.body.prospectPhone.replace(/[^\d]/g, '').slice(0, 20) : '';
    const customGreeting =
      typeof req.body?.customGreeting === 'string' ? req.body.customGreeting.trim().slice(0, 500) : '';
    const language =
      typeof req.body?.language === 'string' && ['english', 'urdu', 'roman_urdu'].includes(req.body.language)
        ? req.body.language
        : business.language;
    const rawDays = Number(req.body?.expiresInDays ?? 7);
    const expiresInDays = Number.isFinite(rawDays) ? Math.min(Math.max(1, Math.round(rawDays)), 30) : 7;
    const expiresAt = new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000);

    const token = crypto.randomBytes(18).toString('base64url');
    const demo = await prisma.demoLink.create({
      data: {
        businessId: business.id,
        token,
        prospectName: prospectName || null,
        prospectBusinessName: prospectBusinessName || null,
        prospectPhone: prospectPhone || null,
        customGreeting: customGreeting || null,
        language,
        expiresAt,
      },
    });

    res.status(201).json({ success: true, data: demo, timestamp: new Date().toISOString() });
  })
);

// DELETE /api/simulator/demos/:businessId/:demoId — Revoke demo link
router.delete(
  '/demos/:businessId/:demoId',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();
    const business = await prisma.business.findFirst({
      where: { id: req.params.businessId, userId: req.user.userId },
      select: { id: true },
    });
    if (!business) throw new NotFoundError('Business');

    const existing = await prisma.demoLink.findFirst({
      where: { id: req.params.demoId, businessId: business.id },
    });
    if (!existing) throw new NotFoundError('Demo link');

    await prisma.demoLink.update({
      where: { id: existing.id },
      data: { isActive: false },
    });

    res.json({ success: true, data: { revoked: true }, timestamp: new Date().toISOString() });
  })
);

export default router;
