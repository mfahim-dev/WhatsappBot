import { Worker } from 'bullmq';
import { getRedisClient } from '../config/redis.js';
import { prisma } from '../config/database.js';
import { whatsappService } from '../services/whatsapp.service.js';
import { aiService } from '../services/ai.service.js';
import { businessService } from '../services/business.service.js';
import { logger } from '../utils/logger.js';
import { QUEUE_NAMES } from '../config/constants.js';

export async function startMessageProcessor() {
  const redis = await getRedisClient();

  const worker = new Worker(
    QUEUE_NAMES.MESSAGE_PROCESSOR,
    async (job) => {
      const { businessId, message } = job.data;

      logger.info(`Processing message from ${message.from} for business ${businessId}`);

      try {
        // 1. Check message limit
        const canProcess = await businessService.checkMessageLimit(businessId);
        if (!canProcess) {
          logger.warn(`Message limit exceeded for business ${businessId}`);
          return; // Silently fail - don't send error message
        }

        // 2. Get or create conversation
        let conversation = await prisma.conversation.findUnique({
          where: {
            businessId_customerPhoneNumber: {
              businessId,
              customerPhoneNumber: message.from,
            },
          },
        });

        if (!conversation) {
          // Get business to get userId
          const business = await prisma.business.findUnique({
            where: { id: businessId },
          });

          if (!business) {
            throw new Error(`Business ${businessId} not found`);
          }

          conversation = await prisma.conversation.create({
            data: {
              businessId,
              userId: business.userId,
              customerPhoneNumber: message.from,
              customerName: message.customerName,
            },
          });
        }

        await prisma.conversation.update({
          where: { id: conversation.id },
          data: {
            lastMessageAt: new Date(),
            customerName: message.customerName || conversation.customerName,
          },
        });

        // 3. Save incoming message
        const incomingMsg = await prisma.message.create({
          data: {
            conversationId: conversation.id,
            role: 'user',
            content: message.text || '[Media message]',
            whatsappMessageId: message.messageId,
          },
        });

        // 4. Get conversation history (last 10 messages for context)
        const history = await prisma.message.findMany({
          where: { conversationId: conversation.id, id: { not: incomingMsg.id } },
          orderBy: { createdAt: 'desc' },
          take: 10,
        });

        const business = await prisma.business.findUnique({ where: { id: businessId } });
        if (!business) throw new Error(`Business ${businessId} not found`);

        const normalizedMessage = (message.text || '').toLowerCase();
        const takeoverRequested = ['human', 'person', 'agent', 'staff', 'call me', 'representative']
          .some((keyword) => normalizedMessage.includes(keyword));
        const appointmentRequested = ['appointment', 'book', 'booking', 'consultation', 'schedule', 'order', 'buy', 'quote', 'reservation', 'viewing', 'interested']
          .some((keyword) => normalizedMessage.includes(keyword));

        if (takeoverRequested || business.isBotPaused || conversation.isHumanTakeover) {
          await prisma.conversation.update({
            where: { id: conversation.id },
            data: { isHumanTakeover: true },
          });
          return { conversationId: conversation.id, handedOff: true };
        }

        if (appointmentRequested) {
          await prisma.$transaction([
            prisma.conversation.update({
              where: { id: conversation.id },
              data: { appointmentRequested: true, leadStatus: 'new' },
            }),
            prisma.lead.upsert({
              where: { conversationId: conversation.id },
              update: {
                customerName: message.customerName,
                notes: message.text,
                status: 'new',
              },
              create: {
                businessId,
                conversationId: conversation.id,
                customerName: message.customerName,
                customerPhone: message.from,
                notes: message.text,
              },
            }),
          ]);
        }

        // 5. Generate AI response
        const systemPrompt = await aiService.getDefaultPrompt(businessId);
        const aiResponse = await aiService.generateResponse({
          conversationHistory: history.reverse().map((m: { role: string; content: string }) => ({
            role: m.role as 'user' | 'assistant',
            content: m.content,
          })),
          businessSystemPrompt: systemPrompt,
          userMessage: message.text || 'Customer sent a media message',
          language: business.language,
        });

        // 6. Save AI response to DB
        await prisma.message.create({
          data: {
            conversationId: conversation.id,
            role: 'assistant',
            content: aiResponse.content,
            tokens: aiResponse.tokensUsed,
          },
        });

        // 7. Send response via WhatsApp
        const responseMessageId = await whatsappService.sendMessage(
          businessId,
          message.from,
          aiResponse.content
        );

        logger.info(
          `Message processed and sent. Response ID: ${responseMessageId}`
        );

        // 8. Increment message count
        await businessService.incrementMessageCount(businessId);

        return {
          conversationId: conversation.id,
          responseMessageId,
          tokensUsed: aiResponse.tokensUsed,
        };
      } catch (error) {
        logger.error(`Error processing message: ${error}`);
        throw error; // Will retry based on job settings
      }
    },
    {
      connection: redis,
      concurrency: 5, // Process 5 messages in parallel
    }
  );

  worker.on('completed', (job) => {
    logger.info(`Job ${job.id} completed`);
  });

  worker.on('failed', (job, error) => {
    logger.error(`Job ${job?.id} failed: ${error.message}`);
  });

  logger.info('Message processor worker started');

  return worker;
}
