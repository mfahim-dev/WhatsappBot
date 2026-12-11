import { prisma } from '../config/database.js';
import crypto from 'node:crypto';
import { validateBusinessName, validateWhatsAppPhoneNumber } from '../utils/validators.js';
import { NotFoundError, ConflictError, AuthorizationError, RateLimitError } from '../utils/errors.js';
import { encryptTenantSecret } from '../utils/secrets.js';

export class BusinessService {
  async createBusiness(
    userId: string,
    input: {
      name: string;
      industry?: string;
      description?: string;
      address?: string;
      openingHours?: string;
      bookingInstructions?: string;
      emergencyContact?: string;
      whatsappPhoneNumber?: string;
      whatsappPhoneNumberId?: string;
      whatsappBusinessId?: string;
      whatsappAccessToken?: string;
      knowledgeBase?: string;
      structuredKnowledge?: unknown;
      assistantName?: string;
      welcomeMessage?: string;
      language?: string;
      systemPrompt?: string;
      workflowMode?: string;
      timezone?: string;
      appointmentConfig?: unknown;
    }
  ) {
    validateBusinessName(input.name);
    if (input.whatsappPhoneNumber) validateWhatsAppPhoneNumber(input.whatsappPhoneNumber);

    // Check if phone number already registered
    const existingBusiness = input.whatsappPhoneNumber
      ? await prisma.business.findUnique({ where: { whatsappPhoneNumber: input.whatsappPhoneNumber } })
      : null;

    if (existingBusiness) {
      throw new ConflictError('WhatsApp number already registered');
    }

    const industry = input.industry || 'other';
    const defaultWorkflowMode = ['aesthetic_clinic', 'medical_clinic', 'salon', 'tutor'].includes(industry)
      ? 'appointments'
      : 'general';
    const workflowMode = input.workflowMode && ['general', 'appointments', 'cod_confirmation'].includes(input.workflowMode)
      ? input.workflowMode
      : defaultWorkflowMode;

    const businessId = crypto.randomUUID();
    const business = await prisma.business.create({
      data: {
        id: businessId,
        userId,
        name: input.name,
        description: input.description,
        address: input.address,
        openingHours: input.openingHours,
        bookingInstructions: input.bookingInstructions,
        emergencyContact: input.emergencyContact,
        whatsappPhoneNumber: input.whatsappPhoneNumber || null,
        whatsappPhoneNumberId: input.whatsappPhoneNumberId || null,
        whatsappBusinessId: input.whatsappBusinessId || null,
        whatsappAccessToken: input.whatsappAccessToken ? encryptTenantSecret(businessId, input.whatsappAccessToken) : null,
        knowledgeBase: input.knowledgeBase || '',
        structuredKnowledge: input.structuredKnowledge as any,
        assistantName: input.assistantName || 'Business Assistant',
        welcomeMessage: input.welcomeMessage || 'Thank you for contacting us. How can we help you today?',
        industry,
        language: input.language || 'english',
        systemPrompt: input.systemPrompt || '',
        workflowMode,
        timezone: input.timezone || 'Asia/Karachi',
        appointmentConfig: input.appointmentConfig as any,
      },
    });

    return business;
  }

  async getBusinessById(businessId: string, userId?: string) {
    const business = await prisma.business.findUnique({
      where: { id: businessId },
    });

    if (!business) {
      throw new NotFoundError('Business');
    }

    // Verify ownership if userId provided
    if (userId && business.userId !== userId) {
      throw new AuthorizationError();
    }

    return business;
  }

  async getBusinessesByUserId(userId: string) {
    const businesses = await prisma.business.findMany({
      where: { userId },
      select: {
        id: true,
        name: true,
        industry: true,
        whatsappPhoneNumber: true,
        isActive: true,
        subscriptionStatus: true,
        messagesUsedThisMonth: true,
        monthlyMessageLimit: true,
        createdAt: true,
        address: true,
        openingHours: true,
        description: true,
        knowledgeBase: true,
        structuredKnowledge: true,
        bookingInstructions: true,
        assistantName: true,
        welcomeMessage: true,
        language: true,
        isBotPaused: true,
        workflowMode: true,
        timezone: true,
        appointmentConfig: true,
        _count: { select: { conversations: true, leads: true, appointments: true, codOrders: true } },
      },
    });

    return businesses.map((business) => ({
      ...business,
      setupCompletion: this.calculateSetupCompletion(business),
    }));
  }

  async updateBusiness(
    businessId: string,
    userId: string,
    updates: {
      name?: string;
      industry?: string;
      description?: string;
      systemPrompt?: string;
      language?: string;
      isActive?: boolean;
      address?: string;
      openingHours?: string;
      bookingInstructions?: string;
      emergencyContact?: string;
      knowledgeBase?: string;
      structuredKnowledge?: unknown;
      assistantName?: string;
      welcomeMessage?: string;
      isBotPaused?: boolean;
      workflowMode?: string;
      timezone?: string;
      appointmentConfig?: unknown;
      whatsappPhoneNumber?: string;
      whatsappPhoneNumberId?: string;
      whatsappBusinessId?: string;
      whatsappAccessToken?: string;
    }
  ) {
    await this.getBusinessById(businessId, userId);

    if (updates.name) {
      validateBusinessName(updates.name);
    }
    if (updates.whatsappPhoneNumber) {
      validateWhatsAppPhoneNumber(updates.whatsappPhoneNumber);
    }

    const workflowMode = updates.workflowMode && ['general', 'appointments', 'cod_confirmation'].includes(updates.workflowMode)
      ? updates.workflowMode
      : undefined;

    const allowedUpdates = {
      name: updates.name,
      industry: updates.industry,
      description: updates.description,
      systemPrompt: updates.systemPrompt,
      language: updates.language,
      isActive: updates.isActive,
      address: updates.address,
      openingHours: updates.openingHours,
      bookingInstructions: updates.bookingInstructions,
      emergencyContact: updates.emergencyContact,
      knowledgeBase: updates.knowledgeBase,
      structuredKnowledge: updates.structuredKnowledge as any,
      assistantName: updates.assistantName,
      welcomeMessage: updates.welcomeMessage,
      isBotPaused: updates.isBotPaused,
      workflowMode,
      timezone: updates.timezone,
      appointmentConfig: updates.appointmentConfig as any,
      whatsappPhoneNumber: updates.whatsappPhoneNumber || undefined,
      whatsappPhoneNumberId: updates.whatsappPhoneNumberId || undefined,
      whatsappBusinessId: updates.whatsappBusinessId || undefined,
      whatsappAccessToken: updates.whatsappAccessToken ? encryptTenantSecret(businessId, updates.whatsappAccessToken) : undefined,
    };
    const updated = await prisma.business.update({
      where: { id: businessId },
      data: allowedUpdates,
    });

    return updated;
  }

  async resetMonthlyMessageCount(businessId: string) {
    const business = await prisma.business.update({
      where: { id: businessId },
      data: {
        messagesUsedThisMonth: 0,
        billingCycleStart: new Date(),
      },
    });

    return business;
  }

  async reserveMessageQuota(businessId: string) {
    const reserved = await prisma.$queryRaw<Array<{ id: string }>>`
      UPDATE "Business"
      SET "messagesUsedThisMonth" = "messagesUsedThisMonth" + 1,
          "updatedAt" = NOW()
      WHERE "id" = ${businessId}
        AND "isActive" = TRUE
        AND "messagesUsedThisMonth" < "monthlyMessageLimit"
      RETURNING "id"
    `;
    if (reserved.length === 0) {
      const exists = await prisma.business.findUnique({ where: { id: businessId }, select: { id: true } });
      if (!exists) throw new NotFoundError('Business');
      throw new RateLimitError('Monthly tenant message quota exhausted');
    }
  }

  async refundMessageQuota(businessId: string) {
    await prisma.business.updateMany({
      where: { id: businessId, messagesUsedThisMonth: { gt: 0 } },
      data: { messagesUsedThisMonth: { decrement: 1 } },
    });
  }

  async getBusinessAnalytics(businessId: string, userId?: string) {
    const business = await this.getBusinessById(businessId, userId);

    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 29);
    thirtyDaysAgo.setHours(0, 0, 0, 0);

    // Query messages in the last 30 days
    const messages = await prisma.message.findMany({
      where: {
        conversation: { businessId: business.id },
        createdAt: { gte: thirtyDaysAgo },
      },
      select: { createdAt: true, role: true, content: true },
      orderBy: { createdAt: 'asc' },
    });

    // Populate all 30 days
    const dateCounts: Record<string, number> = {};
    for (let i = 0; i < 30; i++) {
      const d = new Date(thirtyDaysAgo);
      d.setDate(d.getDate() + i);
      const dateStr = d.toISOString().slice(0, 10);
      dateCounts[dateStr] = 0;
    }

    for (const msg of messages) {
      const dateStr = msg.createdAt.toISOString().slice(0, 10);
      if (dateCounts[dateStr] !== undefined) {
        dateCounts[dateStr]++;
      }
    }

    const messagesPerDay = Object.entries(dateCounts).map(([date, count]) => ({
      date,
      count,
    }));

    // Query conversations and leads
    const [totalConversations, totalLeads, leads] = await prisma.$transaction([
      prisma.conversation.count({ where: { businessId: business.id } }),
      prisma.lead.count({ where: { businessId: business.id } }),
      prisma.lead.findMany({
        where: { businessId: business.id },
        select: { requestedService: true, notes: true, status: true },
      }),
    ]);

    // Categorize top intents from leads & messages
    const intentMap: Record<string, number> = {
      booking: 0,
      pricing: 0,
      hours: 0,
      general: 0,
    };

    for (const lead of leads) {
      const text = `${lead.requestedService || ''} ${lead.notes || ''}`.toLowerCase();
      if (/book|appointment|consult|schedule|reserve|order|buy/.test(text)) {
        intentMap.booking += 1;
      } else if (/price|cost|fee|rate|discount|charge/.test(text)) {
        intentMap.pricing += 1;
      } else if (/hour|time|open|close|timing/.test(text)) {
        intentMap.hours += 1;
      } else {
        intentMap.general += 1;
      }
    }

    for (const msg of messages.filter((m) => m.role === 'user')) {
      const text = (msg.content || '').toLowerCase();
      if (/book|appointment|consult|schedule|reserve|order|buy/.test(text)) {
        intentMap.booking += 1;
      } else if (/price|cost|fee|rate|discount|how much|pkr|rs/.test(text)) {
        intentMap.pricing += 1;
      } else if (/hour|time|open|close|timing|when/.test(text)) {
        intentMap.hours += 1;
      } else {
        intentMap.general += 1;
      }
    }

    // Default fallback distribution if no traffic yet
    if (Object.values(intentMap).every((v) => v === 0)) {
      intentMap.booking = totalLeads;
      intentMap.general = Math.max(0, totalConversations - totalLeads);
    }

    const topIntents = Object.entries(intentMap)
      .map(([intent, count]) => ({ intent, count }))
      .sort((a, b) => b.count - a.count);

    const conversionRate =
      totalConversations > 0 ? Number((totalLeads / totalConversations).toFixed(2)) : 0;

    return {
      messagesPerDay,
      topIntents,
      conversionRate,
      totalMessages30d: messages.length,
      totalConversations,
      totalLeads,
    };
  }

  toPublicBusiness<T extends Record<string, any>>(business: T) {
    const { whatsappAccessToken: _token, stripeCustomerId: _billingProviderId, ...safeBusiness } = business;
    return {
      ...safeBusiness,
      setupCompletion: this.calculateSetupCompletion(safeBusiness),
    };
  }

  private calculateSetupCompletion(business: Record<string, any>): number {
    const readinessFields = [
      business.name,
      business.industry,
      business.description,
      business.address,
      business.openingHours,
      business.knowledgeBase,
      business.bookingInstructions,
      business.assistantName,
      business.welcomeMessage,
      business.language,
    ];
    const completed = readinessFields.filter((value) =>
      typeof value === 'string' ? value.trim().length > 0 : Boolean(value)
    ).length;
    return Math.round((completed / readinessFields.length) * 100);
  }
}

export const businessService = new BusinessService();
