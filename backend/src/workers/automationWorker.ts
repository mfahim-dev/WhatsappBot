import { Queue, Worker } from 'bullmq';
import * as Sentry from '@sentry/node';
import { getRedisClient } from '../config/redis.js';
import { prisma as defaultPrisma } from '../config/database.js';
import { whatsappService as defaultWhatsappService } from '../services/whatsapp.service.js';
import { whatsappTemplateService as defaultWhatsappTemplateService } from '../services/whatsappTemplate.service.js';
import { businessService as defaultBusinessService } from '../services/business.service.js';
import { publishBusinessEvent as defaultPublishBusinessEvent } from '../services/realtime.js';
import { JOB_PRIORITIES, QUEUE_NAMES } from '../config/constants.js';
import { logger } from '../utils/logger.js';

export interface ReminderScheduler {
  enqueue(reminderId: string, delayMs: number): Promise<string>;
  remove(bullJobId: string): Promise<void>;
}

let automationQueue: Queue | null = null;

export async function getAutomationQueue(): Promise<Queue> {
  if (!automationQueue) {
    const connection = await getRedisClient();
    automationQueue = new Queue(QUEUE_NAMES.AUTOMATION_REMINDERS, { connection });
  }
  return automationQueue;
}

export async function closeAutomationQueue(): Promise<void> {
  if (automationQueue) {
    await automationQueue.close();
    automationQueue = null;
  }
}

export const bullReminderScheduler: ReminderScheduler = {
  async enqueue(reminderId: string, delayMs: number): Promise<string> {
    const jobId = `reminder:${reminderId}`;
    if (process.env.NODE_ENV === 'test') {
      return jobId;
    }
    const queue = await getAutomationQueue();
    const existing = await queue.getJob(jobId);
    if (existing) {
      await existing.remove().catch(() => undefined);
    }
    await queue.add(
      'send-reminder',
      { reminderId },
      {
        jobId,
        delay: Math.max(0, Math.round(delayMs)),
        attempts: 3,
        backoff: { type: 'exponential', delay: 5_000 },
        priority: JOB_PRIORITIES.NORMAL,
        removeOnComplete: true,
        removeOnFail: false,
      }
    );
    return jobId;
  },

  async remove(bullJobId: string): Promise<void> {
    if (!bullJobId || process.env.NODE_ENV === 'test') return;
    const queue = await getAutomationQueue();
    const job = await queue.getJob(bullJobId);
    if (job) {
      await job.remove().catch(() => undefined);
    }
  },
};

export interface AutomationWorkerDependencies {
  prisma: typeof defaultPrisma;
  whatsappService: Pick<typeof defaultWhatsappService, 'sendMessage'>;
  whatsappTemplateService: Pick<typeof defaultWhatsappTemplateService, 'sendTemplate'>;
  businessService: Pick<typeof defaultBusinessService, 'reserveMessageQuota' | 'refundMessageQuota'>;
  publishBusinessEvent: typeof defaultPublishBusinessEvent;
}

function getTemplateLanguageCode(language: string): string {
  if (language === 'urdu') return 'ur';
  return 'en';
}

export function createAutomationJobProcessor(
  dependencies: AutomationWorkerDependencies = {
    prisma: defaultPrisma,
    whatsappService: defaultWhatsappService,
    whatsappTemplateService: defaultWhatsappTemplateService,
    businessService: defaultBusinessService,
    publishBusinessEvent: defaultPublishBusinessEvent,
  }
) {
  return async (job: { data?: { reminderId?: string } }) => {
    const {
      prisma,
      whatsappService,
      whatsappTemplateService,
      businessService,
      publishBusinessEvent,
    } = dependencies;

    const reminderId = typeof job.data?.reminderId === 'string' ? job.data.reminderId : '';
    if (!reminderId) {
      throw new Error('Invalid automation job: reminderId is required');
    }

    const reminder = await prisma.scheduledReminder.findUnique({
      where: { id: reminderId },
      include: {
        business: true,
        appointment: true,
      },
    });

    if (!reminder) {
      return { skipped: true, reason: 'not_found' };
    }

    if (reminder.status === 'sent' || reminder.status === 'cancelled') {
      return { skipped: true, reason: `already_${reminder.status}` };
    }

    const { business, appointment } = reminder;
    if (!business || !business.isActive || business.isBotPaused) {
      await prisma.scheduledReminder.update({
        where: { id: reminder.id },
        data: { status: 'cancelled', error: 'Business inactive or assistant paused' },
      });
      publishBusinessEvent({
        type: 'reminder.updated',
        businessId: reminder.businessId,
        data: { reminderId: reminder.id, status: 'cancelled' },
      });
      return { skipped: true, reason: 'business_paused_or_inactive' };
    }

    // Cancel stale appointment reminders if the appointment was cancelled/no-show,
    // or if a pre-visit reminder fired after completion.
    if (appointment) {
      const isCancelled = appointment.status === 'cancelled' || appointment.status === 'no_show';
      const isPreVisitAfterComplete =
        appointment.status === 'completed' &&
        (reminder.type === 'reminder_24h' || reminder.type === 'reminder_2h' || reminder.type === 'confirmation');

      if (isCancelled || isPreVisitAfterComplete) {
        await prisma.scheduledReminder.update({
          where: { id: reminder.id },
          data: { status: 'cancelled', error: `Appointment is ${appointment.status}` },
        });
        publishBusinessEvent({
          type: 'reminder.updated',
          businessId: reminder.businessId,
          data: { reminderId: reminder.id, status: 'cancelled' },
        });
        return { skipped: true, reason: `appointment_${appointment.status}` };
      }
    }

    // Cancel stale 24h lead follow-up if the lead already converted/lost, booked an appointment, or staff took over.
    if (reminder.type === 'lead_followup_24h' && reminder.leadId) {
      const [lead, existingAppt, conv] = await Promise.all([
        prisma.lead.findUnique({ where: { id: reminder.leadId }, select: { status: true } }),
        prisma.appointment.findFirst({
          where: {
            businessId: business.id,
            customerPhone: reminder.customerPhone,
            status: { in: ['pending', 'confirmed'] },
            slotStart: { gte: new Date() },
          },
          select: { id: true },
        }),
        reminder.conversationId
          ? prisma.conversation.findUnique({
              where: { id: reminder.conversationId },
              select: { isHumanTakeover: true },
            })
          : Promise.resolve(null),
      ]);

      if (
        !lead ||
        lead.status === 'won' ||
        lead.status === 'lost' ||
        existingAppt ||
        conv?.isHumanTakeover
      ) {
        await prisma.scheduledReminder.update({
          where: { id: reminder.id },
          data: { status: 'cancelled', error: 'Lead already handled or booked' },
        });
        publishBusinessEvent({
          type: 'reminder.updated',
          businessId: business.id,
          data: { reminderId: reminder.id, status: 'cancelled' },
        });
        return { skipped: true, reason: 'lead_already_handled' };
      }
    }

    // Cancel stale COD order confirmation/reminder if the order was already confirmed or cancelled.
    if ((reminder.type === 'cod_confirmation' || reminder.type === 'cod_reminder') && reminder.codOrderId) {
      const order = await prisma.codOrder.findUnique({
        where: { id: reminder.codOrderId },
        select: { status: true },
      });
      if (!order || order.status !== 'pending') {
        await prisma.scheduledReminder.update({
          where: { id: reminder.id },
          data: { status: 'cancelled', error: `COD order is ${order?.status || 'missing'}` },
        });
        publishBusinessEvent({
          type: 'reminder.updated',
          businessId: business.id,
          data: { reminderId: reminder.id, status: 'cancelled' },
        });
        return { skipped: true, reason: `cod_order_${order?.status || 'missing'}` };
      }
    }

    await prisma.scheduledReminder.update({
      where: { id: reminder.id },
      data: { status: 'processing', error: null },
    });

    const isSimulator = reminder.customerPhone === 'simulator-customer';
    let quotaReserved = false;

    try {
      if (!isSimulator) {
        try {
          await businessService.reserveMessageQuota(business.id);
          quotaReserved = true;
        } catch (error: any) {
          if (error?.code === 'RATE_LIMIT_EXCEEDED') {
            await prisma.scheduledReminder.update({
              where: { id: reminder.id },
              data: { status: 'failed', error: 'Monthly message quota exhausted' },
            });
            publishBusinessEvent({
              type: 'reminder.updated',
              businessId: business.id,
              data: { reminderId: reminder.id, status: 'failed' },
            });
            return { skipped: true, reason: 'message_limit' };
          }
          throw error;
        }
      }

      let whatsappMessageId: string;
      if (isSimulator) {
        whatsappMessageId = `wamid.auto.sim_${Date.now()}_${reminder.id.slice(-6)}`;
      } else if (reminder.channel === 'whatsapp_template' && reminder.templateName) {
        const components = appointment
          ? [
              {
                type: 'body' as const,
                parameters: [
                  { type: 'text' as const, text: appointment.customerName },
                  { type: 'text' as const, text: appointment.serviceName || business.name },
                  { type: 'text' as const, text: reminder.messageContent.slice(0, 240) },
                ],
              },
            ]
          : [];
        whatsappMessageId = await whatsappTemplateService.sendTemplate(
          business.id,
          reminder.customerPhone,
          reminder.templateName,
          getTemplateLanguageCode(business.language),
          components
        );
      } else {
        whatsappMessageId = await whatsappService.sendMessage(
          business.id,
          reminder.customerPhone,
          reminder.messageContent
        );
      }

      const now = new Date();

      // Record the automated message in the customer's conversation thread so staff have full visibility
      let conversationId = reminder.conversationId || appointment?.conversationId || null;
      if (!conversationId) {
        let conversation = await prisma.conversation.findUnique({
          where: {
            businessId_customerPhoneNumber: {
              businessId: business.id,
              customerPhoneNumber: reminder.customerPhone,
            },
          },
        });
        if (!conversation) {
          conversation = await prisma.conversation.create({
            data: {
              businessId: business.id,
              userId: business.userId,
              customerPhoneNumber: reminder.customerPhone,
              customerName: appointment?.customerName || null,
              lastMessageAt: now,
            },
          });
        }
        conversationId = conversation.id;
      }

      const savedMessage = await prisma.message.create({
        data: {
          conversationId,
          role: 'assistant',
          content: reminder.messageContent,
          whatsappMessageId,
          deliveryStatus: 'sent',
          statusUpdatedAt: now,
        },
      });

      await prisma.conversation.update({
        where: { id: conversationId },
        data: { lastMessageAt: now },
      });

      await prisma.scheduledReminder.update({
        where: { id: reminder.id },
        data: {
          status: 'sent',
          sentAt: now,
          whatsappMessageId,
          conversationId,
          error: null,
        },
      });

      if (appointment) {
        const appointmentPatch: Record<string, Date> = {};
        if (reminder.type === 'reminder_24h') appointmentPatch.reminder24hSentAt = now;
        if (reminder.type === 'reminder_2h') appointmentPatch.reminder2hSentAt = now;
        if (reminder.type === 'followup') appointmentPatch.followUpSentAt = now;
        if (Object.keys(appointmentPatch).length > 0) {
          await prisma.appointment.update({
            where: { id: appointment.id },
            data: appointmentPatch,
          });
        }
      }

      if (reminder.codOrderId && reminder.type === 'cod_confirmation') {
        await prisma.codOrder
          .update({
            where: { id: reminder.codOrderId },
            data: { confirmationSentAt: now, conversationId },
          })
          .catch(() => undefined);
        publishBusinessEvent({
          type: 'order.updated',
          businessId: business.id,
          data: { orderId: reminder.codOrderId },
        });
      }

      publishBusinessEvent({
        type: 'new_message',
        businessId: business.id,
        data: {
          conversationId,
          messageId: savedMessage.id,
          role: 'assistant',
          content: savedMessage.content,
        },
      });
      publishBusinessEvent({
        type: 'conversation.updated',
        businessId: business.id,
        data: { conversationId },
      });
      publishBusinessEvent({
        type: 'reminder.updated',
        businessId: business.id,
        data: { reminderId: reminder.id, status: 'sent', appointmentId: appointment?.id },
      });
      if (appointment) {
        publishBusinessEvent({
          type: 'appointment.updated',
          businessId: business.id,
          data: { appointmentId: appointment.id },
        });
      }

      return {
        reminderId: reminder.id,
        whatsappMessageId,
        type: reminder.type,
        channel: reminder.channel,
      };
    } catch (error) {
      if (quotaReserved) {
        await businessService.refundMessageQuota(business.id).catch(() => undefined);
      }
      await prisma.scheduledReminder
        .update({
          where: { id: reminder.id },
          data: {
            status: 'failed',
            error: String(error).slice(0, 1000),
          },
        })
        .catch(() => undefined);
      publishBusinessEvent({
        type: 'reminder.updated',
        businessId: business.id,
        data: { reminderId: reminder.id, status: 'failed' },
      });
      throw error;
    }
  };
}

export async function startAutomationWorker() {
  const worker = new Worker(QUEUE_NAMES.AUTOMATION_REMINDERS, createAutomationJobProcessor(), {
    connection: await getRedisClient(),
    concurrency: 5,
  });

  worker.on('completed', (job) => logger.info(`Automation reminder job ${job.id} completed`));
  worker.on('failed', (job, error) => {
    logger.error('Automation reminder job failed', {
      jobId: job?.id,
      error: error.message,
      stack: error.stack,
    });
    Sentry.captureException(error, {
      tags: { worker: QUEUE_NAMES.AUTOMATION_REMINDERS, jobId: String(job?.id || 'unknown') },
    });
  });

  logger.info('Automation reminder worker started');
  return worker;
}
