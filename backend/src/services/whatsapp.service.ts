import axios from 'axios';
import { prisma } from '../config/database.js';
import { NotFoundError, InternalServerError } from '../utils/errors.js';
import { WhatsAppMessage, WhatsAppResponse } from '../types/index.js';
import { logger } from '../utils/logger.js';
import { TIMEOUTS } from '../config/constants.js';
import { env } from '../config/env.js';
import { decryptTenantSecret } from '../utils/secrets.js';

const WHATSAPP_API_BASE = `https://graph.facebook.com/${env.WHATSAPP_GRAPH_VERSION}`;

export class WhatsAppService {
  async sendMessage(
    businessId: string,
    customerPhoneNumber: string,
    message: string
  ): Promise<string> {
    const business = await prisma.business.findUnique({
      where: { id: businessId },
    });

    if (!business) {
      throw new NotFoundError('Business');
    }

    if (!business.isActive || !business.whatsappPhoneNumberId || !business.whatsappAccessToken) {
      throw new Error('Business is not active');
    }

    try {
      const response = await axios.post<WhatsAppResponse>(
        `${WHATSAPP_API_BASE}/${business.whatsappPhoneNumberId}/messages`,
        {
          messaging_product: 'whatsapp',
          to: customerPhoneNumber,
          type: 'text',
          text: { body: message },
        },
        {
          headers: {
            Authorization: `Bearer ${decryptTenantSecret(business.id, business.whatsappAccessToken)}`,
          },
          timeout: TIMEOUTS.WHATSAPP_WEBHOOK,
        }
      );

      return response.data.messages[0].id;
    } catch (error) {
      logger.error('Failed to send WhatsApp message:', error);
      throw new InternalServerError('Failed to send message to customer');
    }
  }

  async getBusinessByPhoneNumberId(phoneNumberId: string) {
    const business = await prisma.business.findUnique({
      where: { whatsappPhoneNumberId: phoneNumberId },
    });

    if (!business) {
      throw new NotFoundError('Business');
    }

    return business;
  }

  parseWebhookPayload(payload: any): WhatsAppMessage | null {
    const changes = payload?.entry?.[0]?.changes?.[0];

    if (!changes?.value?.messages?.[0]) {
      return null;
    }

    const message = changes.value.messages[0];
    const contact = changes.value.contacts?.[0];

    return {
      from: message.from,
      customerName: contact?.profile?.name,
      text: message.text?.body,
      timestamp: parseInt(message.timestamp),
      messageId: message.id,
      mediaUrl: message.media?.link,
      mediaType: message.media?.type,
    };
  }
}

export const whatsappService = new WhatsAppService();
