import { prisma } from '../config/database.js';
import { validateBusinessName, validateWhatsAppPhoneNumber } from '../utils/validators.js';
import { NotFoundError, ConflictError, AuthorizationError } from '../utils/errors.js';
import { encryptSecret } from '../utils/secrets.js';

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

    const business = await prisma.business.create({
      data: {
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
        whatsappAccessToken: input.whatsappAccessToken ? encryptSecret(input.whatsappAccessToken) : null,
        knowledgeBase: input.knowledgeBase || '',
        structuredKnowledge: input.structuredKnowledge as any,
        assistantName: input.assistantName || 'Business Assistant',
        welcomeMessage: input.welcomeMessage || 'Thank you for contacting us. How can we help you today?',
        industry: input.industry || 'other',
        language: input.language || 'english',
        systemPrompt: input.systemPrompt || '',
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
        _count: { select: { conversations: true, leads: true } },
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
      whatsappPhoneNumber?: string;
      whatsappPhoneNumberId?: string;
      whatsappBusinessId?: string;
      whatsappAccessToken?: string;
    }
  ) {
    const business = await this.getBusinessById(businessId, userId);

    if (updates.name) {
      validateBusinessName(updates.name);
    }
    if (updates.whatsappPhoneNumber) {
      validateWhatsAppPhoneNumber(updates.whatsappPhoneNumber);
    }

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
      whatsappPhoneNumber: updates.whatsappPhoneNumber || undefined,
      whatsappPhoneNumberId: updates.whatsappPhoneNumberId || undefined,
      whatsappBusinessId: updates.whatsappBusinessId || undefined,
      whatsappAccessToken: updates.whatsappAccessToken ? encryptSecret(updates.whatsappAccessToken) : undefined,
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

  async checkMessageLimit(businessId: string): Promise<boolean> {
    const business = await prisma.business.findUnique({
      where: { id: businessId },
    });

    if (!business) {
      throw new NotFoundError('Business');
    }

    return business.messagesUsedThisMonth < business.monthlyMessageLimit;
  }

  async incrementMessageCount(businessId: string) {
    await prisma.business.update({
      where: { id: businessId },
      data: {
        messagesUsedThisMonth: {
          increment: 1,
        },
      },
    });
  }

  toPublicBusiness<T extends Record<string, any>>(business: T) {
    const { whatsappAccessToken: _token, ...safeBusiness } = business;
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
