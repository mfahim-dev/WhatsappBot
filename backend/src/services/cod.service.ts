import crypto from 'node:crypto';
import axios from 'axios';
import { prisma as defaultPrisma } from '../config/database.js';
import { env } from '../config/env.js';
import {
  AuthenticationError,
  AuthorizationError,
  NotFoundError,
  ValidationError,
} from '../utils/errors.js';
import { decryptTenantSecret, encryptTenantSecret } from '../utils/secrets.js';
import { publishBusinessEvent as defaultPublishBusinessEvent } from './realtime.js';
import { bullReminderScheduler, ReminderScheduler } from '../workers/automationWorker.js';
import { logger } from '../utils/logger.js';

export type StorePlatform = 'shopify' | 'woocommerce';
export type CodOrderStatus = 'pending' | 'confirmed' | 'cancelled' | 'address_updated';

export interface ParsedCodOrder {
  externalOrderId: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  shippingAddress: string;
  itemsSummary: string;
  totalAmount: number;
  currency: string;
  isCod: boolean;
}

export function normalizeCustomerPhone(raw: string): string {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  // Convert Pakistani local mobile format 03xxxxxxxxx -> 923xxxxxxxxx
  if (digits.length === 11 && digits.startsWith('03')) {
    return `92${digits.slice(1)}`;
  }
  if (digits.length === 10 && digits.startsWith('3')) {
    return `92${digits}`;
  }
  return digits;
}

function timingSafeBase64Equal(expectedBase64: string, actualHeader: string): boolean {
  const a = Buffer.from(expectedBase64, 'utf8');
  const b = Buffer.from((actualHeader || '').trim(), 'utf8');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifyShopifyWebhookSignature(
  rawBody: Buffer,
  hmacHeader: string | undefined,
  secret: string
): boolean {
  if (!hmacHeader || !secret) return false;
  const computed = crypto.createHmac('sha256', secret).update(rawBody).digest('base64');
  return timingSafeBase64Equal(computed, hmacHeader);
}

export function verifyWooCommerceWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  secret: string
): boolean {
  if (!signatureHeader || !secret) return false;
  const computed = crypto.createHmac('sha256', secret).update(rawBody).digest('base64');
  return timingSafeBase64Equal(computed, signatureHeader);
}

export function parseShopifyOrderPayload(payload: Record<string, any>): ParsedCodOrder | null {
  if (!payload || !payload.id) return null;
  const shipping = payload.shipping_address || payload.billing_address || {};
  const customer = payload.customer || {};

  const gateways: string[] = Array.isArray(payload.payment_gateway_names)
    ? payload.payment_gateway_names.map((g: unknown) => String(g).toLowerCase())
    : payload.gateway
      ? [String(payload.gateway).toLowerCase()]
      : [];
  const isCod =
    gateways.some((g) => g.includes('cod') || g.includes('cash on delivery') || g.includes('cash_on_delivery')) ||
    payload.financial_status === 'pending';

  const rawPhone = shipping.phone || payload.phone || customer.phone || '';
  const customerPhone = normalizeCustomerPhone(rawPhone);
  const fullName =
    shipping.name ||
    [shipping.first_name || customer.first_name, shipping.last_name || customer.last_name]
      .filter(Boolean)
      .join(' ')
      .trim() ||
    'Customer';

  const shippingAddress = [
    shipping.address1,
    shipping.address2,
    shipping.city,
    shipping.province,
    shipping.country,
  ]
    .filter(Boolean)
    .join(', ')
    .trim();

  const items = Array.isArray(payload.line_items)
    ? payload.line_items
        .map((item: any) => `${item.quantity || 1}x ${item.title || item.name || 'Item'}`)
        .join(', ')
    : '';

  return {
    externalOrderId: String(payload.id),
    orderNumber: String(payload.name || `#${payload.order_number || payload.id}`),
    customerName: fullName.slice(0, 120),
    customerPhone,
    shippingAddress: shippingAddress || 'Address not provided',
    itemsSummary: items.slice(0, 500),
    totalAmount: Math.round(Number(payload.total_price || 0)),
    currency: String(payload.currency || 'PKR').toUpperCase(),
    isCod,
  };
}

export function parseWooCommerceOrderPayload(payload: Record<string, any>): ParsedCodOrder | null {
  if (!payload || !payload.id) return null;
  const shipping = payload.shipping || {};
  const billing = payload.billing || {};

  const method = `${payload.payment_method || ''} ${payload.payment_method_title || ''}`.toLowerCase();
  const isCod = method.includes('cod') || method.includes('cash on delivery');

  const rawPhone = billing.phone || shipping.phone || '';
  const customerPhone = normalizeCustomerPhone(rawPhone);
  const fullName =
    [shipping.first_name || billing.first_name, shipping.last_name || billing.last_name]
      .filter(Boolean)
      .join(' ')
      .trim() || 'Customer';

  const shippingAddress = [
    shipping.address_1 || billing.address_1,
    shipping.address_2 || billing.address_2,
    shipping.city || billing.city,
    shipping.state || billing.state,
    shipping.country || billing.country,
  ]
    .filter(Boolean)
    .join(', ')
    .trim();

  const items = Array.isArray(payload.line_items)
    ? payload.line_items
        .map((item: any) => `${item.quantity || 1}x ${item.name || 'Item'}`)
        .join(', ')
    : '';

  return {
    externalOrderId: String(payload.id),
    orderNumber: `#${payload.number || payload.id}`,
    customerName: fullName.slice(0, 120),
    customerPhone,
    shippingAddress: shippingAddress || 'Address not provided',
    itemsSummary: items.slice(0, 500),
    totalAmount: Math.round(Number(payload.total || 0)),
    currency: String(payload.currency || 'PKR').toUpperCase(),
    isCod,
  };
}

export function buildCodConfirmationMessage(
  type: 'cod_confirmation' | 'cod_reminder',
  params: {
    businessName: string;
    orderNumber: string;
    customerName: string;
    itemsSummary?: string | null;
    totalAmount: number;
    currency: string;
    shippingAddress: string;
    language: string;
  }
): string {
  const amountText = `${params.currency} ${params.totalAmount.toLocaleString()}`;
  const itemsPart = params.itemsSummary ? ` (${params.itemsSummary})` : '';
  const lang = params.language === 'urdu' || params.language === 'roman_urdu' ? params.language : 'english';

  if (lang === 'urdu') {
    if (type === 'cod_reminder') {
      return `یاددہانی: ${params.customerName}، ${params.businessName} پر آپ کا COD آرڈر ${params.orderNumber} (${amountText}) ابھی تصدیق کا منتظر ہے۔ بھیجنے کے لیے 1 یا CONFIRM لکھیں، منسوخ کرنے کے لیے 2 یا CANCEL لکھیں۔`;
    }
    return `سلام ${params.customerName}، ${params.businessName} پر آپ کا آرڈر ${params.orderNumber}${itemsPart} موصول ہوا ہے۔ کل رقم (COD): ${amountText}۔ پتہ: ${params.shippingAddress}۔ تصدیق کے لیے 1 (CONFIRM)، منسوخی کے لیے 2 (CANCEL)، یا پتہ بدلنے کے لیے ADDRESS: نیا پتہ لکھیں۔`;
  }

  if (lang === 'roman_urdu') {
    if (type === 'cod_reminder') {
      return `Reminder: ${params.customerName}, ${params.businessName} par aapka COD order ${params.orderNumber} (${amountText}) confirmation ka intezar kar raha hai. Dispatch ke liye 1 ya CONFIRM reply karein, cancel karne ke liye 2 ya CANCEL reply karein.`;
    }
    return `Assalam-o-Alaikum ${params.customerName}, ${params.businessName} par aapka order ${params.orderNumber}${itemsPart} receive hua hai. Total COD: ${amountText}. Address: ${params.shippingAddress}. Confirm karne ke liye 1 (CONFIRM), cancel karne ke liye 2 (CANCEL), ya address update karne ke liye ADDRESS: naya pata reply karein.`;
  }

  if (type === 'cod_reminder') {
    return `Reminder: Hi ${params.customerName}, your Cash on Delivery order ${params.orderNumber} (${amountText}) from ${params.businessName} is awaiting confirmation. Reply 1 (CONFIRM) to dispatch or 2 (CANCEL) to cancel.`;
  }
  return `Hi ${params.customerName}, thank you for your order ${params.orderNumber}${itemsPart} at ${params.businessName}! Total Cash on Delivery: ${amountText}. Delivery address: ${params.shippingAddress}. Reply 1 (CONFIRM) to ship, 2 (CANCEL) to cancel, or ADDRESS: <updated address> to fix your address.`;
}

export type CodReplyAction =
  | { type: 'confirm' }
  | { type: 'cancel' }
  | { type: 'address'; newAddress: string };

const COD_CONFIRM_RE = /^(?:1|confirm(?:ed)?|yes|yep|haan|han|ji|jee|confirm order|کنفرم|ہاں|جی)[\s!.?]*$/iu;
const COD_CANCEL_RE = /^(?:2|cancel(?:led|ed)?|no|nope|mansookh|cancel order|کینسل|منسوخ)[\s!.?]*$/iu;
const COD_ADDRESS_RE = /^(?:address|pata|پتہ)\s*[:\-]\s*(.{8,350})$/iu;

export function detectCodReplyAction(text: string): CodReplyAction | null {
  const cleaned = (text || '').trim();
  if (!cleaned) return null;
  const addrMatch = cleaned.match(COD_ADDRESS_RE);
  if (addrMatch) {
    return { type: 'address', newAddress: addrMatch[1].trim() };
  }
  if (cleaned.length > 60) return null;
  if (COD_CONFIRM_RE.test(cleaned)) return { type: 'confirm' };
  if (COD_CANCEL_RE.test(cleaned)) return { type: 'cancel' };
  return null;
}

function localizedCodReplyAck(
  action: CodReplyAction,
  language: string,
  businessName: string,
  orderNumber: string
): string {
  if (language === 'urdu') {
    if (action.type === 'confirm') return `شکریہ! ${businessName} پر آپ کا آرڈر ${orderNumber} کنفرم ہو گیا ہے اور جلد ڈسپیچ کر دیا جائے گا۔`;
    if (action.type === 'cancel') return `آپ کا آرڈر ${orderNumber} منسوخ کر دیا گیا ہے۔ دوبارہ آرڈر کرنے کے لیے کسی بھی وقت رابطہ کریں۔`;
    return `شکریہ! آرڈر ${orderNumber} کا نیا پتہ اپڈیٹ ہو گیا ہے۔ ہماری ٹیم جلد ڈسپیچ کنفرم کرے گی۔`;
  }
  if (language === 'roman_urdu') {
    if (action.type === 'confirm') return `Shukriya! ${businessName} par aapka order ${orderNumber} confirm ho gaya hai aur jald dispatch kar diya jayega.`;
    if (action.type === 'cancel') return `Aapka order ${orderNumber} cancel kar diya gaya hai. Agar dobara order karna ho to humein message karein.`;
    return `Shukriya! Order ${orderNumber} ka updated address save kar liya gaya hai. Humari team jald dispatch confirm karegi.`;
  }
  if (action.type === 'confirm') return `Thank you! Your order ${orderNumber} with ${businessName} is confirmed and queued for dispatch.`;
  if (action.type === 'cancel') return `Your order ${orderNumber} at ${businessName} has been cancelled. Message us anytime if you need help.`;
  return `Thank you! We updated the delivery address for order ${orderNumber}. Our team will confirm dispatch shortly.`;
}

export interface CodServiceDependencies {
  prisma?: typeof defaultPrisma;
  scheduler?: ReminderScheduler;
  publishBusinessEvent?: typeof defaultPublishBusinessEvent;
  httpClient?: Pick<typeof axios, 'put'>;
}

export class CodService {
  private prisma: typeof defaultPrisma;
  private scheduler: ReminderScheduler;
  private publishBusinessEvent: typeof defaultPublishBusinessEvent;
  private httpClient: Pick<typeof axios, 'put'>;

  constructor(deps: CodServiceDependencies = {}) {
    this.prisma = deps.prisma || defaultPrisma;
    this.scheduler = deps.scheduler || bullReminderScheduler;
    this.publishBusinessEvent = deps.publishBusinessEvent || defaultPublishBusinessEvent;
    this.httpClient = deps.httpClient || axios;
  }

  private async requireOwnedBusiness(businessId: string, userId?: string) {
    const business = await this.prisma.business.findUnique({ where: { id: businessId } });
    if (!business) throw new NotFoundError('Business');
    if (userId && business.userId !== userId) throw new AuthorizationError();
    return business;
  }

  toPublicIntegration(integration: any) {
    const base = (env.BACKEND_PUBLIC_URL || `http://localhost:${env.PORT}`).replace(/\/+$/, '');
    return {
      id: integration.id,
      businessId: integration.businessId,
      platform: integration.platform,
      storeName: integration.storeName,
      storeDomain: integration.storeDomain,
      hasWebhookSecret: Boolean(integration.webhookSecret),
      hasApiAccessToken: Boolean(integration.apiAccessToken),
      autoSendConfirmation: integration.autoSendConfirmation,
      reminderDelayHours: integration.reminderDelayHours,
      isActive: integration.isActive,
      lastWebhookAt: integration.lastWebhookAt,
      webhookUrl: `${base}/api/cod/webhooks/${integration.platform}/${integration.businessId}`,
      createdAt: integration.createdAt,
      updatedAt: integration.updatedAt,
    };
  }

  async listIntegrations(businessId: string, userId: string) {
    await this.requireOwnedBusiness(businessId, userId);
    const items = await this.prisma.storeIntegration.findMany({
      where: { businessId },
      orderBy: { createdAt: 'desc' },
    });
    return items.map((item) => this.toPublicIntegration(item));
  }

  async upsertIntegration(
    businessId: string,
    userId: string,
    input: {
      platform: string;
      storeName: string;
      storeDomain: string;
      webhookSecret?: string;
      apiAccessToken?: string;
      autoSendConfirmation?: boolean;
      reminderDelayHours?: number;
      isActive?: boolean;
    }
  ) {
    await this.requireOwnedBusiness(businessId, userId);
    if (input.platform !== 'shopify' && input.platform !== 'woocommerce') {
      throw new ValidationError('Platform must be shopify or woocommerce', { field: 'platform' });
    }
    const storeName = String(input.storeName || '').trim();
    const storeDomain = String(input.storeDomain || '')
      .trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\/+$/, '');
    if (storeName.length < 2) throw new ValidationError('Store name is required', { field: 'storeName' });
    if (!storeDomain || !storeDomain.includes('.')) {
      throw new ValidationError('Valid store domain is required (e.g. mystore.myshopify.com)', { field: 'storeDomain' });
    }

    const existing = await this.prisma.storeIntegration.findUnique({
      where: { businessId_platform: { businessId, platform: input.platform } },
    });

    const rawSecret = input.webhookSecret?.trim();
    if (!existing && (!rawSecret || rawSecret.length < 8)) {
      throw new ValidationError('Webhook secret (at least 8 characters) is required', { field: 'webhookSecret' });
    }

    const delayRaw = Number(input.reminderDelayHours ?? existing?.reminderDelayHours ?? 4);
    const reminderDelayHours = Number.isFinite(delayRaw) ? Math.min(Math.max(1, Math.round(delayRaw)), 24) : 4;

    const record = await this.prisma.storeIntegration.upsert({
      where: { businessId_platform: { businessId, platform: input.platform } },
      create: {
        businessId,
        platform: input.platform,
        storeName: storeName.slice(0, 120),
        storeDomain: storeDomain.slice(0, 180),
        webhookSecret: encryptTenantSecret(businessId, rawSecret!),
        apiAccessToken: input.apiAccessToken?.trim()
          ? encryptTenantSecret(businessId, input.apiAccessToken.trim())
          : null,
        autoSendConfirmation: input.autoSendConfirmation ?? true,
        reminderDelayHours,
        isActive: input.isActive ?? true,
      },
      update: {
        storeName: storeName.slice(0, 120),
        storeDomain: storeDomain.slice(0, 180),
        webhookSecret: rawSecret ? encryptTenantSecret(businessId, rawSecret) : undefined,
        apiAccessToken: input.apiAccessToken?.trim()
          ? encryptTenantSecret(businessId, input.apiAccessToken.trim())
          : undefined,
        autoSendConfirmation: input.autoSendConfirmation,
        reminderDelayHours,
        isActive: input.isActive,
      },
    });

    return this.toPublicIntegration(record);
  }

  private async cancelOrderReminders(codOrderId: string, reason: string) {
    const pending = await this.prisma.scheduledReminder.findMany({
      where: { codOrderId, status: { in: ['scheduled', 'processing'] } },
    });
    for (const rem of pending) {
      if (rem.bullJobId) await this.scheduler.remove(rem.bullJobId).catch(() => undefined);
    }
    if (pending.length > 0) {
      await this.prisma.scheduledReminder.updateMany({
        where: { codOrderId, status: { in: ['scheduled', 'processing'] } },
        data: { status: 'cancelled', error: reason },
      });
    }
  }

  private async queueCodMessages(
    business: { id: string; name: string; language: string },
    order: {
      id: string;
      orderNumber: string;
      customerName: string;
      customerPhone: string;
      shippingAddress: string;
      itemsSummary: string | null;
      totalAmount: number;
      currency: string;
    },
    reminderDelayHours: number
  ) {
    const now = new Date();
    const initialMsg = buildCodConfirmationMessage('cod_confirmation', {
      businessName: business.name,
      orderNumber: order.orderNumber,
      customerName: order.customerName,
      itemsSummary: order.itemsSummary,
      totalAmount: order.totalAmount,
      currency: order.currency,
      shippingAddress: order.shippingAddress,
      language: business.language,
    });

    const confirmationReminder = await this.prisma.scheduledReminder.create({
      data: {
        businessId: business.id,
        codOrderId: order.id,
        customerPhone: order.customerPhone,
        type: 'cod_confirmation',
        channel: 'whatsapp_text',
        messageContent: initialMsg,
        scheduledFor: now,
        status: 'scheduled',
      },
    });
    const job1 = await this.scheduler.enqueue(confirmationReminder.id, 0);
    await this.prisma.scheduledReminder.update({
      where: { id: confirmationReminder.id },
      data: { bullJobId: job1 },
    });

    const delayMs = reminderDelayHours * 60 * 60 * 1000;
    const followUpMsg = buildCodConfirmationMessage('cod_reminder', {
      businessName: business.name,
      orderNumber: order.orderNumber,
      customerName: order.customerName,
      itemsSummary: order.itemsSummary,
      totalAmount: order.totalAmount,
      currency: order.currency,
      shippingAddress: order.shippingAddress,
      language: business.language,
    });
    const nudgeReminder = await this.prisma.scheduledReminder.create({
      data: {
        businessId: business.id,
        codOrderId: order.id,
        customerPhone: order.customerPhone,
        type: 'cod_reminder',
        channel: 'whatsapp_text',
        messageContent: followUpMsg,
        scheduledFor: new Date(now.getTime() + delayMs),
        status: 'scheduled',
      },
    });
    const job2 = await this.scheduler.enqueue(nudgeReminder.id, delayMs);
    await this.prisma.scheduledReminder.update({
      where: { id: nudgeReminder.id },
      data: { bullJobId: job2 },
    });
  }

  async ingestStoreWebhook(
    businessId: string,
    platform: StorePlatform,
    rawBody: Buffer,
    signatureHeader: string | undefined,
    payload: Record<string, any>
  ) {
    const integration = await this.prisma.storeIntegration.findUnique({
      where: { businessId_platform: { businessId, platform } },
      include: { business: true },
    });
    if (!integration || !integration.isActive || !integration.business?.isActive) {
      throw new NotFoundError('Store integration');
    }

    const secret = decryptTenantSecret(businessId, integration.webhookSecret);
    const valid =
      platform === 'shopify'
        ? verifyShopifyWebhookSignature(rawBody, signatureHeader, secret)
        : verifyWooCommerceWebhookSignature(rawBody, signatureHeader, secret);
    if (!valid) {
      throw new AuthenticationError('Invalid store webhook signature');
    }

    await this.prisma.storeIntegration.update({
      where: { id: integration.id },
      data: { lastWebhookAt: new Date() },
    });

    const parsed =
      platform === 'shopify'
        ? parseShopifyOrderPayload(payload)
        : parseWooCommerceOrderPayload(payload);
    if (!parsed) {
      return { skipped: true, reason: 'unparseable_order' };
    }
    if (!parsed.isCod) {
      return { skipped: true, reason: 'not_cod' };
    }
    if (!parsed.customerPhone || !/^\d{7,20}$/.test(parsed.customerPhone)) {
      return { skipped: true, reason: 'missing_phone' };
    }

    const existing = await this.prisma.codOrder.findUnique({
      where: {
        businessId_platform_externalOrderId: {
          businessId,
          platform,
          externalOrderId: parsed.externalOrderId,
        },
      },
    });
    if (existing) {
      return { duplicate: true, order: existing };
    }

    const order = await this.prisma.codOrder.create({
      data: {
        businessId,
        platform,
        externalOrderId: parsed.externalOrderId,
        orderNumber: parsed.orderNumber,
        customerName: parsed.customerName,
        customerPhone: parsed.customerPhone,
        shippingAddress: parsed.shippingAddress,
        itemsSummary: parsed.itemsSummary || null,
        totalAmount: parsed.totalAmount,
        currency: parsed.currency,
        status: 'pending',
      },
    });

    if (integration.autoSendConfirmation) {
      await this.queueCodMessages(integration.business, order, integration.reminderDelayHours);
    }

    this.publishBusinessEvent({
      type: 'order.updated',
      businessId,
      data: { orderId: order.id, status: order.status },
    });

    return { created: true, order };
  }

  async createManualCodOrder(
    businessId: string,
    userId: string,
    input: {
      orderNumber?: string;
      customerName: string;
      customerPhone: string;
      shippingAddress: string;
      itemsSummary?: string;
      totalAmount: number;
      currency?: string;
      sendConfirmationNow?: boolean;
    }
  ) {
    const business = await this.requireOwnedBusiness(businessId, userId);
    const customerName = String(input.customerName || '').trim();
    const customerPhone = normalizeCustomerPhone(input.customerPhone);
    const shippingAddress = String(input.shippingAddress || '').trim();
    const totalAmount = Math.round(Number(input.totalAmount));

    if (customerName.length < 2) throw new ValidationError('Customer name is required', { field: 'customerName' });
    if (!/^\d{7,20}$/.test(customerPhone)) {
      throw new ValidationError('Valid WhatsApp phone number is required', { field: 'customerPhone' });
    }
    if (shippingAddress.length < 5) {
      throw new ValidationError('Delivery address is required', { field: 'shippingAddress' });
    }
    if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
      throw new ValidationError('Valid COD order total is required', { field: 'totalAmount' });
    }

    const externalOrderId = `manual_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
    const orderNumber = (input.orderNumber || '').trim() || `#COD-${Date.now().toString().slice(-5)}`;
    const order = await this.prisma.codOrder.create({
      data: {
        businessId: business.id,
        platform: 'manual',
        externalOrderId,
        orderNumber,
        customerName: customerName.slice(0, 120),
        customerPhone,
        shippingAddress: shippingAddress.slice(0, 400),
        itemsSummary: input.itemsSummary?.trim().slice(0, 500) || null,
        totalAmount,
        currency: (input.currency || 'PKR').toUpperCase().slice(0, 6),
        status: 'pending',
      },
    });

    if (input.sendConfirmationNow !== false) {
      await this.queueCodMessages(business, order, 4);
    }

    this.publishBusinessEvent({
      type: 'order.updated',
      businessId: business.id,
      data: { orderId: order.id, status: order.status },
    });

    return order;
  }

  async syncOrderToStore(order: {
    id: string;
    businessId: string;
    platform: string;
    externalOrderId: string;
    status: string;
    shippingAddress: string;
  }) {
    if (order.platform !== 'shopify' && order.platform !== 'woocommerce') return;
    const integration = await this.prisma.storeIntegration.findUnique({
      where: {
        businessId_platform: { businessId: order.businessId, platform: order.platform },
      },
    });
    if (!integration?.apiAccessToken) return;

    try {
      const token = decryptTenantSecret(order.businessId, integration.apiAccessToken);
      if (order.platform === 'shopify') {
        const tag =
          order.status === 'confirmed'
            ? 'cod-confirmed'
            : order.status === 'cancelled'
              ? 'cod-cancelled'
              : 'cod-address-updated';
        await this.httpClient.put(
          `https://${integration.storeDomain}/admin/api/2025-01/orders/${order.externalOrderId}.json`,
          {
            order: {
              id: order.externalOrderId,
              tags: tag,
              note: `WhatsApp COD status: ${order.status}. Delivery address: ${order.shippingAddress}`,
            },
          },
          {
            headers: { 'X-Shopify-Access-Token': token, 'Content-Type': 'application/json' },
            timeout: 10_000,
          }
        );
      } else {
        const authHeader = `Basic ${Buffer.from(token).toString('base64')}`;
        const wcStatus = order.status === 'cancelled' ? 'cancelled' : 'processing';
        await this.httpClient.put(
          `https://${integration.storeDomain}/wp-json/wc/v3/orders/${order.externalOrderId}`,
          {
            status: wcStatus,
            customer_note: `WhatsApp COD status: ${order.status}. Delivery address: ${order.shippingAddress}`,
          },
          {
            headers: { Authorization: authHeader, 'Content-Type': 'application/json' },
            timeout: 10_000,
          }
        );
      }
      await this.prisma.codOrder.update({
        where: { id: order.id },
        data: { syncedAt: new Date(), syncError: null },
      });
    } catch (error) {
      logger.warn('Store COD sync failed', { orderId: order.id, error: String(error) });
      await this.prisma.codOrder
        .update({
          where: { id: order.id },
          data: { syncError: String(error).slice(0, 500) },
        })
        .catch(() => undefined);
    }
  }

  async listOrders(
    businessId: string,
    userId: string,
    filters: { status?: string; search?: string } = {}
  ) {
    await this.requireOwnedBusiness(businessId, userId);
    const where: Record<string, any> = { businessId };
    if (filters.status && filters.status !== 'all') where.status = filters.status;
    if (filters.search?.trim()) {
      const q = filters.search.trim();
      where.OR = [
        { orderNumber: { contains: q, mode: 'insensitive' } },
        { customerName: { contains: q, mode: 'insensitive' } },
        { customerPhone: { contains: q, mode: 'insensitive' } },
      ];
    }

    const [orders, allOrders] = await Promise.all([
      this.prisma.codOrder.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      this.prisma.codOrder.findMany({
        where: { businessId },
        select: { status: true, totalAmount: true, currency: true },
      }),
    ]);

    const stats = {
      total: allOrders.length,
      pending: 0,
      confirmed: 0,
      cancelled: 0,
      addressUpdated: 0,
      confirmationRate: 0,
      estimatedRtoSaved: 0,
      currency: allOrders[0]?.currency || 'PKR',
    };

    for (const item of allOrders) {
      if (item.status === 'pending') stats.pending += 1;
      else if (item.status === 'confirmed') stats.confirmed += 1;
      else if (item.status === 'cancelled') {
        stats.cancelled += 1;
        stats.estimatedRtoSaved += item.totalAmount;
      } else if (item.status === 'address_updated') stats.addressUpdated += 1;
    }

    const decided = stats.confirmed + stats.cancelled;
    stats.confirmationRate = decided > 0 ? Math.round((stats.confirmed / decided) * 100) : 0;

    return { orders, stats };
  }

  async updateOrderStatus(
    businessId: string,
    userId: string,
    orderId: string,
    input: { status: string; shippingAddress?: string; cancelReason?: string }
  ) {
    await this.requireOwnedBusiness(businessId, userId);
    if (!['pending', 'confirmed', 'cancelled', 'address_updated'].includes(input.status)) {
      throw new ValidationError('Invalid COD order status', { field: 'status' });
    }
    const existing = await this.prisma.codOrder.findFirst({ where: { id: orderId, businessId } });
    if (!existing) throw new NotFoundError('COD Order');

    const now = new Date();
    const updated = await this.prisma.codOrder.update({
      where: { id: existing.id },
      data: {
        status: input.status,
        shippingAddress: input.shippingAddress?.trim() || existing.shippingAddress,
        confirmedAt: input.status === 'confirmed' ? now : existing.confirmedAt,
        cancelledAt: input.status === 'cancelled' ? now : existing.cancelledAt,
        cancelReason: input.cancelReason?.trim() || existing.cancelReason,
      },
    });

    if (input.status !== 'pending') {
      await this.cancelOrderReminders(existing.id, `Order marked ${input.status}`);
      await this.syncOrderToStore(updated);
    }

    this.publishBusinessEvent({
      type: 'order.updated',
      businessId,
      data: { orderId: updated.id, status: updated.status },
    });

    return updated;
  }

  async resendConfirmation(businessId: string, userId: string, orderId: string) {
    const business = await this.requireOwnedBusiness(businessId, userId);
    const order = await this.prisma.codOrder.findFirst({ where: { id: orderId, businessId } });
    if (!order) throw new NotFoundError('COD Order');

    const content = buildCodConfirmationMessage('cod_confirmation', {
      businessName: business.name,
      orderNumber: order.orderNumber,
      customerName: order.customerName,
      itemsSummary: order.itemsSummary,
      totalAmount: order.totalAmount,
      currency: order.currency,
      shippingAddress: order.shippingAddress,
      language: business.language,
    });
    const reminder = await this.prisma.scheduledReminder.create({
      data: {
        businessId: business.id,
        codOrderId: order.id,
        customerPhone: order.customerPhone,
        type: 'cod_confirmation',
        channel: 'whatsapp_text',
        messageContent: content,
        scheduledFor: new Date(),
        status: 'scheduled',
      },
    });
    const bullJobId = await this.scheduler.enqueue(reminder.id, 0);
    await this.prisma.scheduledReminder.update({ where: { id: reminder.id }, data: { bullJobId } });

    return { queued: true, reminderId: reminder.id };
  }

  /**
   * Handles incoming WhatsApp replies for pending COD orders when business.workflowMode === 'cod_confirmation'.
   */
  async handleCustomerReply(
    business: { id: string; name: string; language: string; workflowMode?: string | null },
    customerPhone: string,
    text: string
  ): Promise<{ action: CodReplyAction['type']; orderId: string; reply: string } | null> {
    if (business.workflowMode !== 'cod_confirmation') return null;

    const action = detectCodReplyAction(text);
    if (!action) return null;

    const order = await this.prisma.codOrder.findFirst({
      where: {
        businessId: business.id,
        customerPhone,
        status: { in: ['pending', 'address_updated'] },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!order) return null;

    const now = new Date();
    const nextStatus: CodOrderStatus =
      action.type === 'confirm' ? 'confirmed' : action.type === 'cancel' ? 'cancelled' : 'address_updated';

    const updated = await this.prisma.codOrder.update({
      where: { id: order.id },
      data: {
        status: nextStatus,
        shippingAddress: action.type === 'address' ? action.newAddress : order.shippingAddress,
        confirmedAt: action.type === 'confirm' ? now : order.confirmedAt,
        cancelledAt: action.type === 'cancel' ? now : order.cancelledAt,
        cancelReason: action.type === 'cancel' ? 'Cancelled by customer via WhatsApp' : order.cancelReason,
      },
    });

    await this.cancelOrderReminders(order.id, `Customer replied ${action.type} via WhatsApp`);
    await this.syncOrderToStore(updated);

    this.publishBusinessEvent({
      type: 'order.updated',
      businessId: business.id,
      data: { orderId: updated.id, status: updated.status },
    });

    return {
      action: action.type,
      orderId: updated.id,
      reply: localizedCodReplyAck(action, business.language, business.name, updated.orderNumber),
    };
  }
}

export const codService = new CodService();
