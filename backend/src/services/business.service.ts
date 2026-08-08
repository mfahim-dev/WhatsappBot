import { prisma } from '../config/database.js';
import { validateBusinessName, validateWhatsAppPhoneNumber } from '../utils/validators.js';
import { NotFoundError, ConflictError, InternalServerError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

export class BusinessService {
  async createBusiness(
    userId: string,
    name: string,
    industry: string,
    whatsappPhoneNumber: string,
    whatsappBusinessId: string,
    whatsappAccessToken: string,
    description?: string
  ) {
    validateBusinessName(name);
    validateWhatsAppPhoneNumber(whatsappPhoneNumber);

    // Check if phone number already registered
    const existingBusiness = await prisma.business.findUnique({
      where: { whatsappPhoneNumber },
    });

    if (existingBusiness) {
      throw new ConflictError('WhatsApp number already registered');
    }

    const business = await prisma.business.create({
      data: {
        userId,
        name,
        industry,
        description,
        whatsappPhoneNumber,
        whatsappBusinessId,
        whatsappAccessToken,
        systemPrompt: '', // Will be set to default on first use
        language: 'urdu',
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
      throw new Error('Unauthorized');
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
      },
    });

    return businesses;
  }

  async updateBusiness(
    businessId: string,
    userId: string,
    updates: {
      name?: string;
      description?: string;
      systemPrompt?: string;
      language?: string;
      isActive?: boolean;
    }
  ) {
    const business = await this.getBusinessById(businessId, userId);

    if (updates.name) {
      validateBusinessName(updates.name);
    }

    const updated = await prisma.business.update({
      where: { id: businessId },
      data: updates,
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
}

export const businessService = new BusinessService();
