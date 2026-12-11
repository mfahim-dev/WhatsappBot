import axios from 'axios';
import { prisma as defaultPrisma } from '../config/database.js';
import { env } from '../config/env.js';
import {
  AuthorizationError,
  InternalServerError,
  NotFoundError,
  ValidationError,
} from '../utils/errors.js';
import { encryptTenantSecret } from '../utils/secrets.js';
import { logger } from '../utils/logger.js';

export interface MetaEmbeddedSignupDeps {
  prisma?: typeof defaultPrisma;
  httpClient?: Pick<typeof axios, 'get' | 'post'>;
}

export class MetaEmbeddedSignupService {
  private prisma: typeof defaultPrisma;
  private httpClient: Pick<typeof axios, 'get' | 'post'>;

  constructor(deps: MetaEmbeddedSignupDeps = {}) {
    this.prisma = deps.prisma || defaultPrisma;
    this.httpClient = deps.httpClient || axios;
  }

  getConfig() {
    const appId = env.META_APP_ID.trim();
    const configId = env.META_EMBEDDED_SIGNUP_CONFIG_ID.trim();
    return {
      enabled: Boolean(appId && configId && env.META_APP_SECRET.trim()),
      appId: appId || null,
      configId: configId || null,
      graphVersion: env.WHATSAPP_GRAPH_VERSION || 'v23.0',
    };
  }

  async completeSignup(
    businessId: string,
    userId: string,
    input: {
      code: string;
      wabaId?: string;
      phoneNumberId?: string;
      displayPhoneNumber?: string;
    }
  ) {
    const business = await this.prisma.business.findUnique({ where: { id: businessId } });
    if (!business) throw new NotFoundError('Business');
    if (business.userId !== userId) throw new AuthorizationError();

    const code = String(input.code || '').trim();
    if (!code || code.length < 6) {
      throw new ValidationError('Meta Embedded Signup authorization code is required', { field: 'code' });
    }

    const appId = env.META_APP_ID.trim();
    const appSecret = env.META_APP_SECRET.trim();
    if (!appId || !appSecret) {
      throw new InternalServerError(
        'Meta Embedded Signup is not configured yet. Set META_APP_ID, META_APP_SECRET, and META_EMBEDDED_SIGNUP_CONFIG_ID.'
      );
    }

    const graphBase = `https://graph.facebook.com/${env.WHATSAPP_GRAPH_VERSION || 'v23.0'}`;

    try {
      // 1. Exchange short-lived Embedded Signup OAuth code for a business access token
      const tokenRes = await this.httpClient.get(`${graphBase}/oauth/access_token`, {
        params: {
          client_id: appId,
          client_secret: appSecret,
          code,
        },
        timeout: 15_000,
      });
      const accessToken: string = tokenRes.data?.access_token;
      if (!accessToken) {
        throw new Error('Meta did not return an access_token');
      }

      // 2. Resolve WABA ID from input or token debug metadata
      let wabaId = (input.wabaId || '').trim();
      if (!wabaId) {
        const debugRes = await this.httpClient.get(`${graphBase}/debug_token`, {
          params: {
            input_token: accessToken,
            access_token: `${appId}|${appSecret}`,
          },
          timeout: 15_000,
        });
        const scopes = debugRes.data?.data?.granular_scopes || [];
        const waScope = scopes.find(
          (s: any) =>
            (s.scope === 'whatsapp_business_management' || s.scope === 'whatsapp_business_messaging') &&
            Array.isArray(s.target_ids) &&
            s.target_ids.length > 0
        );
        wabaId = waScope?.target_ids?.[0] || '';
      }

      // 3. Resolve Phone Number ID & Display Phone Number from the WABA
      let phoneNumberId = (input.phoneNumberId || '').trim();
      let phoneDigits = (input.displayPhoneNumber || '').replace(/[^\d]/g, '');

      if (wabaId && (!phoneNumberId || !phoneDigits)) {
        const phonesRes = await this.httpClient.get(`${graphBase}/${wabaId}/phone_numbers`, {
          headers: { Authorization: `Bearer ${accessToken}` },
          timeout: 15_000,
        });
        const firstPhone = phonesRes.data?.data?.[0];
        if (firstPhone) {
          phoneNumberId = phoneNumberId || String(firstPhone.id || '');
          phoneDigits = phoneDigits || String(firstPhone.display_phone_number || '').replace(/[^\d]/g, '');
        }
      }

      if (!phoneNumberId) {
        throw new ValidationError(
          'Could not detect a WhatsApp phone number on this Meta Business Account. Finish number verification in Meta and retry.'
        );
      }

      // 4. Subscribe our app to the tenant's WABA webhooks automatically
      if (wabaId) {
        await this.httpClient.post(
          `${graphBase}/${wabaId}/subscribed_apps`,
          {},
          {
            headers: { Authorization: `Bearer ${accessToken}` },
            timeout: 15_000,
          }
        );
      }

      // 5. Persist encrypted credentials onto the Business
      const updated = await this.prisma.business.update({
        where: { id: business.id },
        data: {
          whatsappBusinessId: wabaId || business.whatsappBusinessId,
          whatsappPhoneNumberId: phoneNumberId,
          whatsappPhoneNumber: phoneDigits || business.whatsappPhoneNumber,
          whatsappAccessToken: encryptTenantSecret(business.id, accessToken),
        },
        select: {
          id: true,
          name: true,
          whatsappPhoneNumber: true,
          whatsappPhoneNumberId: true,
          whatsappBusinessId: true,
        },
      });

      return {
        connected: true,
        business: updated,
      };
    } catch (error: any) {
      if (error instanceof ValidationError) throw error;
      logger.error('Meta Embedded Signup completion failed', {
        businessId,
        error: error?.response?.data || error?.message,
      });
      throw new InternalServerError(
        error?.response?.data?.error?.message
          ? `Meta Error: ${error.response.data.error.message}`
          : 'Failed to complete Meta Embedded Signup'
      );
    }
  }
}

export const metaEmbeddedSignupService = new MetaEmbeddedSignupService();
