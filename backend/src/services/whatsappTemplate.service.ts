import axios from 'axios';
import { prisma as defaultPrisma } from '../config/database.js';
import { NotFoundError, InternalServerError, ValidationError } from '../utils/errors.js';
import { WhatsAppResponse } from '../types/index.js';
import { logger } from '../utils/logger.js';
import { TIMEOUTS } from '../config/constants.js';
import { env } from '../config/env.js';
import { decryptTenantSecret } from '../utils/secrets.js';

export interface TemplateComponent {
  type: 'header' | 'body' | 'button';
  parameters?: Array<{
    type: 'text' | 'currency' | 'date_time' | 'image' | 'document' | 'video';
    text?: string;
    [key: string]: any;
  }>;
  sub_type?: string;
  index?: number;
}

export class WhatsAppTemplateService {
  constructor(private prisma = defaultPrisma) {}

  async sendTemplate(
    businessId: string,
    to: string,
    templateName: string,
    languageCode = 'en',
    components: TemplateComponent[] = []
  ): Promise<string> {
    const rawTo = String(to || '').trim();
    const cleanTemplateName = String(templateName || '').trim();

    if (!rawTo) {
      throw new ValidationError('A valid recipient phone number is required', { field: 'to' });
    }
    if (!cleanTemplateName || !/^[a-zA-Z0-9_]{1,100}$/.test(cleanTemplateName)) {
      throw new ValidationError(
        'Template name must contain only letters, numbers, and underscores (max 100 characters)',
        { field: 'templateName' }
      );
    }

    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
    });

    if (!business) {
      throw new NotFoundError('Business');
    }

    if (!business.isActive || !business.whatsappPhoneNumberId || !business.whatsappAccessToken) {
      throw new ValidationError('WhatsApp Cloud API is not connected or active for this business', {
        field: 'businessId',
      });
    }

    // Handle simulator phone number gracefully
    if (rawTo === 'simulator-customer') {
      return `wamid.template.sim_${Date.now()}`;
    }

    const cleanTo = rawTo.replace(/[^0-9]/g, '');
    if (!cleanTo) {
      throw new ValidationError('A valid recipient phone number is required', { field: 'to' });
    }

    const apiBase = `https://graph.facebook.com/${env.WHATSAPP_GRAPH_VERSION || 'v23.0'}`;
    const token = decryptTenantSecret(business.id, business.whatsappAccessToken);

    const payload: Record<string, any> = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: cleanTo,
      type: 'template',
      template: {
        name: cleanTemplateName,
        language: {
          code: languageCode || 'en',
        },
      },
    };

    if (Array.isArray(components) && components.length > 0) {
      payload.template.components = components;
    }

    try {
      const response = await axios.post<WhatsAppResponse>(
        `${apiBase}/${business.whatsappPhoneNumberId}/messages`,
        payload,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          timeout: TIMEOUTS.WHATSAPP_WEBHOOK,
        }
      );

      const messageId = response.data?.messages?.[0]?.id;
      if (!messageId) {
        throw new Error('No message ID returned by WhatsApp Graph API');
      }

      return messageId;
    } catch (error: any) {
      const errorData = error.response?.data?.error;
      const errorMessage = errorData?.message || error.message || 'Failed to send template message';
      logger.error('WhatsApp template send failed:', {
        businessId,
        to: cleanTo,
        templateName: cleanTemplateName,
        error: errorData || error.message,
      });

      throw new InternalServerError(
        errorData?.message ? `WhatsApp Error: ${errorData.message}` : errorMessage
      );
    }
  }
}

export const whatsappTemplateService = new WhatsAppTemplateService();
