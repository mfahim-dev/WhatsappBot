import { Router, Request, Response } from 'express';
import { prisma as defaultPrisma } from '../config/database.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { demoRateLimit } from '../middleware/rateLimits.js';
import { evaluatePreviewResponse } from '../services/previewEngine.js';
import {
  appointmentService as defaultAppointmentService,
  buildReminderMessage,
  formatSlotLabel,
  normalizeTimezone,
} from '../services/appointment.service.js';
import { NotFoundError, RateLimitError, ValidationError } from '../utils/errors.js';

const MAX_MESSAGES_PER_DEMO_LINK = 250;

function samplePromptsForLanguage(language: string, workflowMode: string): string[] {
  if (language === 'urdu') {
    return workflowMode === 'appointments'
      ? ['آپ کے اوقاتِ کار کیا ہیں؟', 'مجھے اپائنٹمنٹ بک کرنی ہے', 'آپ کا پتہ کہاں ہے؟']
      : ['آپ کے اوقاتِ کار کیا ہیں؟', 'آپ کی سروسز اور قیمتیں کیا ہیں؟', 'آپ کا پتہ کہاں ہے؟'];
  }
  if (language === 'roman_urdu') {
    return workflowMode === 'appointments'
      ? ['Aap ki timings kya hain?', 'Mujhe appointment book karni hai', 'Aap kahan located hain?']
      : ['Aap ki timings kya hain?', 'Services aur prices kya hain?', 'Aap kahan located hain?'];
  }
  return workflowMode === 'appointments'
    ? ['What are your opening hours?', 'I would like to book an appointment', 'Where are you located?']
    : ['What are your opening hours?', 'What services and prices do you offer?', 'Where are you located?'];
}

export interface DemoRouterDependencies {
  prisma?: typeof defaultPrisma;
  appointmentService?: Pick<typeof defaultAppointmentService, 'getUpcomingSlotsSummary'>;
}

export function createDemoRouter(deps: DemoRouterDependencies = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const appointmentService = deps.appointmentService || defaultAppointmentService;

  const router = Router();
  router.use(demoRateLimit);

  // GET /api/demo/:token — Public personalized prospect demo profile
  router.get(
    '/:token',
    asyncHandler(async (req: Request, res: Response) => {
      const token = String(req.params.token || '').trim();
      if (!token || token.length > 100) throw new NotFoundError('Demo link');

      const demo = await prisma.demoLink.findUnique({
        where: { token },
        include: {
          business: {
            select: {
              id: true,
              name: true,
              assistantName: true,
              industry: true,
              language: true,
              welcomeMessage: true,
              workflowMode: true,
              timezone: true,
              isActive: true,
            },
          },
        },
      });

      if (!demo || !demo.isActive || !demo.business?.isActive || demo.expiresAt < new Date()) {
        throw new NotFoundError('Demo link');
      }

      await prisma.demoLink.update({
        where: { id: demo.id },
        data: { viewCount: { increment: 1 } },
      });

      const language = demo.language || demo.business.language || 'english';
      const businessName = demo.prospectBusinessName?.trim() || demo.business.name;
      const welcomeMessage =
        demo.customGreeting?.trim() ||
        (demo.prospectName
          ? `Hi ${demo.prospectName}! Welcome to ${businessName}. ${demo.business.welcomeMessage}`
          : demo.business.welcomeMessage);

      const upcomingSlots =
        demo.business.workflowMode === 'appointments'
          ? await appointmentService.getUpcomingSlotsSummary(demo.business.id, 6)
          : [];

      res.status(200).json({
        success: true,
        data: {
          token: demo.token,
          businessName,
          assistantName: demo.business.assistantName || 'Business Assistant',
          industry: demo.business.industry,
          language,
          welcomeMessage,
          prospectName: demo.prospectName,
          workflowMode: demo.business.workflowMode || 'general',
          samplePrompts: samplePromptsForLanguage(language, demo.business.workflowMode || 'general'),
          upcomingSlots,
          expiresAt: demo.expiresAt.toISOString(),
        },
        timestamp: new Date().toISOString(),
      });
    })
  );

  // POST /api/demo/:token/message — Sandboxed interactive preview (zero paid AI cost)
  router.post(
    '/:token/message',
    asyncHandler(async (req: Request, res: Response) => {
      const token = String(req.params.token || '').trim();
      const text = String(req.body?.message || '').trim();
      const selectedSlotStart = typeof req.body?.slotStart === 'string' ? req.body.slotStart : '';

      if (!text || text.length > 600) {
        throw new ValidationError('A message between 1 and 600 characters is required', {
          field: 'message',
        });
      }

      const demo = await prisma.demoLink.findUnique({
        where: { token },
        include: {
          business: {
            select: {
              id: true,
              name: true,
              industry: true,
              language: true,
              address: true,
              openingHours: true,
              bookingInstructions: true,
              knowledgeBase: true,
              structuredKnowledge: true,
              workflowMode: true,
              timezone: true,
              isActive: true,
            },
          },
        },
      });

      if (!demo || !demo.isActive || !demo.business?.isActive || demo.expiresAt < new Date()) {
        throw new NotFoundError('Demo link');
      }

      if (demo.messageCount >= MAX_MESSAGES_PER_DEMO_LINK) {
        throw new RateLimitError('This demo link has reached its interactive message limit.');
      }

      await prisma.demoLink.update({
        where: { id: demo.id },
        data: { messageCount: { increment: 1 } },
      });

      const language = demo.language || demo.business.language || 'english';
      const businessName = demo.prospectBusinessName?.trim() || demo.business.name;
      const upcomingSlots =
        demo.business.workflowMode === 'appointments'
          ? await appointmentService.getUpcomingSlotsSummary(demo.business.id, 6)
          : [];

      // If prospect clicked a live slot chip in the demo UI, return an instant simulated booking + reminder preview
      if (selectedSlotStart) {
        const parsed = new Date(selectedSlotStart);
        if (!Number.isNaN(parsed.getTime())) {
          const slotLabel = formatSlotLabel(parsed, normalizeTimezone(demo.business.timezone));
          const confirmation = buildReminderMessage('confirmation', {
            businessName,
            customerName: demo.prospectName || 'Guest',
            serviceName: 'consultation',
            slotLabel,
            language,
            address: demo.business.address,
          });
          const reminderPreview = buildReminderMessage('reminder_24h', {
            businessName,
            customerName: demo.prospectName || 'Guest',
            serviceName: 'consultation',
            slotLabel,
            language,
            address: demo.business.address,
          });
          res.status(200).json({
            success: true,
            data: {
              reply: confirmation,
              intent: 'booking',
              safetyHandoff: false,
              reminderPreview,
              upcomingSlots,
            },
            timestamp: new Date().toISOString(),
          });
          return;
        }
      }

      const preview = evaluatePreviewResponse(
        {
          name: businessName,
          industry: demo.business.industry,
          language,
          address: demo.business.address,
          openingHours: demo.business.openingHours,
          bookingInstructions: demo.business.bookingInstructions,
          knowledgeBase: demo.business.knowledgeBase,
          structuredKnowledge: demo.business.structuredKnowledge,
          upcomingSlots,
        },
        text
      );

      res.status(200).json({
        success: true,
        data: {
          reply: preview.content,
          intent: preview.intent,
          safetyHandoff: preview.safetyHandoff,
          upcomingSlots,
        },
        timestamp: new Date().toISOString(),
      });
    })
  );

  return router;
}

export default createDemoRouter();
