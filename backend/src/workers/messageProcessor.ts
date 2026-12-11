import { Worker } from 'bullmq';
import * as Sentry from '@sentry/node';
import { getRedisClient } from '../config/redis.js';
import { prisma } from '../config/database.js';
import { whatsappService } from '../services/whatsapp.service.js';
import { aiService } from '../services/ai.service.js';
import { businessService } from '../services/business.service.js';
import { logger } from '../utils/logger.js';
import { QUEUE_NAMES } from '../config/constants.js';
import { publishBusinessEvent } from '../services/realtime.js';
import { releaseTenantQueueSlot } from '../middleware/rateLimits.js';
import { detectClinicSafety } from '../services/previewEngine.js';
import { appointmentService as defaultAppointmentService } from '../services/appointment.service.js';
import { codService as defaultCodService } from '../services/cod.service.js';

type ProcessorDependencies = {
  prisma: typeof prisma;
  whatsappService: typeof whatsappService;
  aiService: typeof aiService;
  businessService: typeof businessService;
  publishBusinessEvent: typeof publishBusinessEvent;
  appointmentService?: Partial<Pick<typeof defaultAppointmentService, 'handleCustomerReply' | 'scheduleSilentLeadFollowUp'>>;
  codService?: Partial<Pick<typeof defaultCodService, 'handleCustomerReply'>>;
};

export function createMessageJobProcessor(dependencies: ProcessorDependencies = {
  prisma,
  whatsappService,
  aiService,
  businessService,
  publishBusinessEvent,
  appointmentService: defaultAppointmentService,
  codService: defaultCodService,
}) {
  return async (job: { data: any }) => {
    const {
      prisma,
      whatsappService,
      aiService,
      businessService,
      publishBusinessEvent,
      appointmentService = defaultAppointmentService,
      codService = defaultCodService,
    } = dependencies;
    const eventId = typeof job.data?.eventId === 'string' ? job.data.eventId : '';
    if (!eventId) throw new Error('Invalid message job: eventId is required');
    const webhookEvent = await prisma.webhookEvent.findUnique({ where: { id: eventId } });
    if (!webhookEvent || webhookEvent.eventType !== 'message_received') {
      if (webhookEvent) await releaseTenantQueueSlot(webhookEvent.businessId).catch(() => undefined);
      throw new Error('Invalid message job: verified webhook event was not found');
    }
    if (webhookEvent.processed) {
      await releaseTenantQueueSlot(webhookEvent.businessId).catch(() => undefined);
      return { skipped: true, reason: 'already_processed' };
    }
    const payload = webhookEvent.payload as { message?: Record<string, unknown> };
    const candidate = payload?.message;
    if (
      !candidate || typeof candidate.from !== 'string' || !/^\d{7,20}$/.test(candidate.from) ||
      typeof candidate.messageId !== 'string' || candidate.messageId.length > 255 ||
      (candidate.text !== undefined && (typeof candidate.text !== 'string' || candidate.text.length > 4096)) ||
      (candidate.customerName !== undefined && (typeof candidate.customerName !== 'string' || candidate.customerName.length > 255))
    ) {
      await releaseTenantQueueSlot(webhookEvent.businessId).catch(() => undefined);
      throw new Error('Invalid message job: malformed verified webhook payload');
    }
    const businessId = webhookEvent.businessId;
    const message = candidate as { from: string; messageId: string; text?: string; customerName?: string };
    let pendingMessageId: string | null = null;

    const complete = async <T>(result: T): Promise<T> => {
      await prisma.webhookEvent.update({
        where: { id: webhookEvent.id },
        data: { processed: true, error: null },
      });
      return result;
    };

    try {
      try {
        await businessService.reserveMessageQuota(businessId);
      } catch (error: any) {
        if (error?.code === 'RATE_LIMIT_EXCEEDED') {
          return complete({ skipped: true, reason: 'message_limit' });
        }
        throw error;
      }

      let conversation = await prisma.conversation.findUnique({
        where: { businessId_customerPhoneNumber: { businessId, customerPhoneNumber: message.from } },
      });
      if (!conversation) {
        const owner = await prisma.business.findUnique({ where: { id: businessId } });
        if (!owner) throw new Error(`Business ${businessId} not found`);
        conversation = await prisma.conversation.create({
          data: { businessId, userId: owner.userId, customerPhoneNumber: message.from, customerName: message.customerName },
        });
      }

      await prisma.conversation.update({
        where: { id: conversation.id },
        data: { lastMessageAt: new Date(), customerName: message.customerName || conversation.customerName },
      });
      const incoming = await prisma.message.create({
        data: { conversationId: conversation.id, role: 'user', content: message.text || '[Media message]', whatsappMessageId: message.messageId, deliveryStatus: 'received' },
      });
      publishBusinessEvent({
        type: 'new_message',
        businessId,
        data: { conversationId: conversation.id, messageId: incoming.id, role: 'user', content: incoming.content },
      });
      publishBusinessEvent({ type: 'conversation.updated', businessId, data: { conversationId: conversation.id } });

      const history = await prisma.message.findMany({
        where: { conversationId: conversation.id, id: { not: incoming.id } }, orderBy: { createdAt: 'desc' }, take: 10,
      });
      const business = await prisma.business.findUnique({ where: { id: businessId } });
      if (!business) throw new Error(`Business ${businessId} not found`);

      const text = (message.text || '').toLowerCase();
      const takeover = ['human', 'person', 'agent', 'staff', 'call me', 'representative'].some((keyword) => text.includes(keyword));
      const lead = ['appointment', 'book', 'booking', 'consultation', 'schedule', 'order', 'buy', 'quote', 'reservation', 'viewing', 'interested'].some((keyword) => text.includes(keyword));
      const safety = message.text ? detectClinicSafety(business, message.text) : null;
      const staffInControl = business.isBotPaused || conversation.isHumanTakeover;
      // A safety match also hands off, but must first send its escalation reply,
      // so it overrides a plain "staff"/"human" keyword takeover.
      if (staffInControl || (takeover && !safety)) {
        await prisma.conversation.update({ where: { id: conversation.id }, data: { isHumanTakeover: true } });
        publishBusinessEvent({
          type: 'takeover_updated',
          businessId,
          data: { conversationId: conversation.id, isHumanTakeover: true },
        });
        publishBusinessEvent({ type: 'conversation.updated', businessId, data: { conversationId: conversation.id } });
        return complete({ conversationId: conversation.id, handedOff: true });
      }
      if (lead) {
        const [, leadRecord] = await prisma.$transaction([
          prisma.conversation.update({ where: { id: conversation.id }, data: { appointmentRequested: true, leadStatus: 'new' } }),
          prisma.lead.upsert({
            where: { conversationId: conversation.id },
            update: { customerName: message.customerName, notes: message.text, status: 'new' },
            create: { businessId, conversationId: conversation.id, customerName: message.customerName, customerPhone: message.from, notes: message.text },
          }),
        ]);
        if (business.workflowMode === 'appointments' && leadRecord?.id && appointmentService.scheduleSilentLeadFollowUp) {
          await appointmentService
            .scheduleSilentLeadFollowUp(business, {
              leadId: leadRecord.id,
              conversationId: conversation.id,
              customerPhone: message.from,
              customerName: message.customerName || conversation.customerName,
            })
            .catch(() => undefined);
        }
        publishBusinessEvent({
          type: 'new_lead',
          businessId,
          data: { conversationId: conversation.id, leadId: leadRecord?.id },
        });
        publishBusinessEvent({ type: 'lead.updated', businessId, data: { conversationId: conversation.id } });
      }

      if (safety) {
        // Clinic safety: never let the AI answer urgent symptoms or medical-advice
        // requests. Send the fixed escalation reply, then hand off to staff. The
        // reply is sent before the takeover flag is set so a retried job still sends it.
        const safetyMessage = await prisma.message.create({
          data: { conversationId: conversation.id, role: 'assistant', content: safety.content, deliveryStatus: 'pending' },
        });
        pendingMessageId = safetyMessage.id;
        const safetyMessageId = await whatsappService.sendMessage(businessId, message.from, safety.content);
        await prisma.message.update({
          where: { id: safetyMessage.id },
          data: { whatsappMessageId: safetyMessageId, deliveryStatus: 'sent', statusUpdatedAt: new Date() },
        });
        await prisma.conversation.update({ where: { id: conversation.id }, data: { isHumanTakeover: true } });
        publishBusinessEvent({
          type: 'new_message',
          businessId,
          data: { conversationId: conversation.id, messageId: safetyMessage.id, role: 'assistant', content: safety.content },
        });
        publishBusinessEvent({
          type: 'takeover_updated',
          businessId,
          data: { conversationId: conversation.id, isHumanTakeover: true },
        });
        publishBusinessEvent({ type: 'conversation.updated', businessId, data: { conversationId: conversation.id } });
        return complete({
          conversationId: conversation.id,
          responseMessageId: safetyMessageId,
          handedOff: true,
          safetyIntent: safety.intent,
        });
      }

      if (business.workflowMode === 'appointments' && message.text && appointmentService.handleCustomerReply) {
        const appointmentReply = await appointmentService.handleCustomerReply(
          business,
          message.from,
          message.text
        );
        if (appointmentReply) {
          const replyMsg = await prisma.message.create({
            data: {
              conversationId: conversation.id,
              role: 'assistant',
              content: appointmentReply.reply,
              deliveryStatus: 'pending',
            },
          });
          pendingMessageId = replyMsg.id;
          const replyWhatsappId = await whatsappService.sendMessage(
            businessId,
            message.from,
            appointmentReply.reply
          );
          await prisma.message.update({
            where: { id: replyMsg.id },
            data: {
              whatsappMessageId: replyWhatsappId,
              deliveryStatus: 'sent',
              statusUpdatedAt: new Date(),
            },
          });
          publishBusinessEvent({
            type: 'new_message',
            businessId,
            data: {
              conversationId: conversation.id,
              messageId: replyMsg.id,
              role: 'assistant',
              content: appointmentReply.reply,
            },
          });
          publishBusinessEvent({
            type: 'conversation.updated',
            businessId,
            data: { conversationId: conversation.id },
          });
          return complete({
            conversationId: conversation.id,
            responseMessageId: replyWhatsappId,
            appointmentAction: appointmentReply.action,
            appointmentId: appointmentReply.appointmentId,
          });
        }
      }

      if (business.workflowMode === 'cod_confirmation' && message.text && codService.handleCustomerReply) {
        const codReply = await codService.handleCustomerReply(business, message.from, message.text);
        if (codReply) {
          const replyMsg = await prisma.message.create({
            data: {
              conversationId: conversation.id,
              role: 'assistant',
              content: codReply.reply,
              deliveryStatus: 'pending',
            },
          });
          pendingMessageId = replyMsg.id;
          const replyWhatsappId = await whatsappService.sendMessage(
            businessId,
            message.from,
            codReply.reply
          );
          await prisma.message.update({
            where: { id: replyMsg.id },
            data: {
              whatsappMessageId: replyWhatsappId,
              deliveryStatus: 'sent',
              statusUpdatedAt: new Date(),
            },
          });
          publishBusinessEvent({
            type: 'new_message',
            businessId,
            data: {
              conversationId: conversation.id,
              messageId: replyMsg.id,
              role: 'assistant',
              content: codReply.reply,
            },
          });
          publishBusinessEvent({
            type: 'conversation.updated',
            businessId,
            data: { conversationId: conversation.id },
          });
          return complete({
            conversationId: conversation.id,
            responseMessageId: replyWhatsappId,
            codAction: codReply.action,
            codOrderId: codReply.orderId,
          });
        }
      }

      if (history.length === 0 && business.welcomeMessage?.trim()) {
        const welcomeText = business.welcomeMessage.trim();
        const welcomeMsgId = await whatsappService.sendMessage(businessId, message.from, welcomeText);
        const welcomeMsg = await prisma.message.create({
          data: {
            conversationId: conversation.id,
            role: 'assistant',
            content: welcomeText,
            whatsappMessageId: welcomeMsgId,
            deliveryStatus: 'sent',
            statusUpdatedAt: new Date(),
          },
        });
        publishBusinessEvent({
          type: 'new_message',
          businessId,
          data: { conversationId: conversation.id, messageId: welcomeMsg.id, role: 'assistant', content: welcomeText },
        });
      }

      const response = await aiService.generateResponse({
        conversationHistory: history.reverse().map((item: { role: string; content: string }) => ({ role: item.role as 'user' | 'assistant', content: item.content })),
        businessSystemPrompt: await aiService.getDefaultPrompt(businessId),
        userMessage: message.text || 'Customer sent a media message',
        language: business.language,
      });
      const assistantMessage = await prisma.message.create({
        data: { conversationId: conversation.id, role: 'assistant', content: response.content, tokens: response.tokensUsed, deliveryStatus: 'pending' },
      });
      pendingMessageId = assistantMessage.id;
      const responseMessageId = await whatsappService.sendMessage(businessId, message.from, response.content);
      await prisma.message.update({
        where: { id: assistantMessage.id },
        data: { whatsappMessageId: responseMessageId, deliveryStatus: 'sent', statusUpdatedAt: new Date() },
      });
      publishBusinessEvent({
        type: 'new_message',
        businessId,
        data: { conversationId: conversation.id, messageId: assistantMessage.id, role: 'assistant', content: response.content },
      });
      publishBusinessEvent({ type: 'conversation.updated', businessId, data: { conversationId: conversation.id } });
      return complete({ conversationId: conversation.id, responseMessageId, tokensUsed: response.tokensUsed });
    } catch (error) {
      await prisma.webhookEvent.update({
        where: { id: webhookEvent.id },
        data: { error: String(error).slice(0, 1000) },
      }).catch(() => undefined);
      if (pendingMessageId) {
        await prisma.message.update({
          where: { id: pendingMessageId },
          data: { deliveryStatus: 'failed', statusUpdatedAt: new Date(), failureReason: String(error).slice(0, 1000) },
        }).catch(() => undefined);
        publishBusinessEvent({ type: 'message.status', businessId, data: { messageId: pendingMessageId, status: 'failed' } });
      }
      throw error;
    } finally {
      await releaseTenantQueueSlot(businessId).catch(() => undefined);
    }
  };
}

export async function startMessageProcessor() {
  const worker = new Worker(QUEUE_NAMES.MESSAGE_PROCESSOR, createMessageJobProcessor(), {
    connection: await getRedisClient(),
    concurrency: 5,
  });
  worker.on('completed', (job) => logger.info(`Job ${job.id} completed`));
  worker.on('failed', (job, error) => {
    logger.error('Message processor job failed', { jobId: job?.id, error: error.message, stack: error.stack });
    Sentry.captureException(error, { tags: { worker: QUEUE_NAMES.MESSAGE_PROCESSOR, jobId: String(job?.id || 'unknown') } });
  });
  logger.info('Message processor worker started');
  return worker;
}
