import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  CodService,
  detectCodReplyAction,
  normalizeCustomerPhone,
  parseShopifyOrderPayload,
  parseWooCommerceOrderPayload,
  verifyShopifyWebhookSignature,
  verifyWooCommerceWebhookSignature,
} from '../dist/services/cod.service.js';
import {
  PaddleService,
  verifyPaddleWebhookSignature,
} from '../dist/services/paddle.service.js';
import { MetaEmbeddedSignupService } from '../dist/services/metaEmbeddedSignup.service.js';
import { AppointmentService, DEFAULT_APPOINTMENT_CONFIG } from '../dist/services/appointment.service.js';
import { createAutomationJobProcessor } from '../dist/workers/automationWorker.js';
import { createMessageJobProcessor } from '../dist/workers/messageProcessor.js';
import { decryptTenantSecret, encryptTenantSecret } from '../dist/utils/secrets.js';
import { env } from '../dist/config/env.js';

test('normalizeCustomerPhone converts local Pakistani numbers to 923xxxxxxxxx', () => {
  assert.equal(normalizeCustomerPhone('0300-1234567'), '923001234567');
  assert.equal(normalizeCustomerPhone('+92 321 9876543'), '923219876543');
  assert.equal(normalizeCustomerPhone('3001112233'), '923001112233');
});

test('Shopify and WooCommerce HMAC webhook verification accepts valid signatures and rejects tampered payloads', () => {
  const raw = Buffer.from('{"id":1001,"total_price":"4500"}');
  const secret = 'store-webhook-secret-123';
  const validSig = crypto.createHmac('sha256', secret).update(raw).digest('base64');

  assert.equal(verifyShopifyWebhookSignature(raw, validSig, secret), true);
  assert.equal(verifyShopifyWebhookSignature(raw, 'tampered', secret), false);
  assert.equal(verifyWooCommerceWebhookSignature(raw, validSig, secret), true);
  assert.equal(verifyWooCommerceWebhookSignature(raw, 'tampered', secret), false);
});

test('Shopify and WooCommerce payload parsers extract COD orders and customer phone', () => {
  const shopify = parseShopifyOrderPayload({
    id: 55123,
    name: '#1042',
    total_price: '6950.00',
    currency: 'PKR',
    payment_gateway_names: ['Cash on Delivery (COD)'],
    shipping_address: {
      name: 'Bilal Ahmed',
      phone: '0300-1234567',
      address1: 'House 14, Block C, DHA Phase 5',
      city: 'Lahore',
      country: 'Pakistan',
    },
    line_items: [{ quantity: 1, title: '3-Piece Linen Suit' }],
  });
  assert.ok(shopify);
  assert.equal(shopify.isCod, true);
  assert.equal(shopify.customerPhone, '923001234567');
  assert.equal(shopify.totalAmount, 6950);

  const woo = parseWooCommerceOrderPayload({
    id: 882,
    number: '882',
    payment_method: 'cod',
    total: '3200',
    currency: 'PKR',
    billing: { first_name: 'Sana', last_name: 'Khan', phone: '03219876543', address_1: 'F-7 Markaz', city: 'Islamabad' },
    line_items: [{ quantity: 2, name: 'Organic Serum' }],
  });
  assert.ok(woo);
  assert.equal(woo.isCod, true);
  assert.equal(woo.customerPhone, '923219876543');
});

test('detectCodReplyAction handles confirm, cancel, and ADDRESS updates in English, Roman Urdu, and Urdu', () => {
  assert.deepEqual(detectCodReplyAction('1'), { type: 'confirm' });
  assert.deepEqual(detectCodReplyAction('CONFIRM'), { type: 'confirm' });
  assert.deepEqual(detectCodReplyAction('2'), { type: 'cancel' });
  assert.deepEqual(detectCodReplyAction('mansookh'), { type: 'cancel' });
  assert.deepEqual(detectCodReplyAction('ADDRESS: House 22, Street 5, Gulberg III, Lahore'), {
    type: 'address',
    newAddress: 'House 22, Street 5, Gulberg III, Lahore',
  });
});

test('CodService ingests signed Shopify COD webhook, queues confirmation + 4h reminder, and syncs CONFIRM reply back to Shopify', async () => {
  const orders = [];
  const reminders = [];
  const enqueued = [];
  const removed = [];
  const syncedPuts = [];

  const encryptedSecret = encryptTenantSecret('biz-cod', 'shopify-secret-xyz');
  const encryptedToken = encryptTenantSecret('biz-cod', 'shpat_live_token');

  const mockPrisma = {
    storeIntegration: {
      findUnique: async () => ({
        id: 'int-1',
        businessId: 'biz-cod',
        platform: 'shopify',
        storeName: 'Khaas Loom',
        storeDomain: 'khaasloom.myshopify.com',
        webhookSecret: encryptedSecret,
        apiAccessToken: encryptedToken,
        autoSendConfirmation: true,
        reminderDelayHours: 4,
        isActive: true,
        business: { id: 'biz-cod', name: 'Khaas Loom', language: 'roman_urdu', isActive: true, workflowMode: 'cod_confirmation' },
      }),
      update: async () => ({}),
    },
    codOrder: {
      findUnique: async () => null,
      findFirst: async () => orders[0] || null,
      create: async ({ data }) => {
        const order = { id: `ord-${orders.length + 1}`, ...data };
        orders.push(order);
        return order;
      },
      update: async ({ where, data }) => {
        const target = orders.find((o) => o.id === where.id);
        Object.assign(target, data);
        return target;
      },
    },
    scheduledReminder: {
      create: async ({ data }) => {
        const rem = { id: `rem-${reminders.length + 1}`, ...data };
        reminders.push(rem);
        return rem;
      },
      update: async ({ where, data }) => {
        const rem = reminders.find((r) => r.id === where.id);
        Object.assign(rem, data);
        return rem;
      },
      findMany: async () => reminders.filter((r) => r.status === 'scheduled'),
      updateMany: async ({ data }) => {
        for (const r of reminders) Object.assign(r, data);
        return { count: reminders.length };
      },
    },
  };

  const service = new CodService({
    prisma: mockPrisma,
    scheduler: {
      enqueue: async (id, delay) => { enqueued.push({ id, delay }); return `job:${id}`; },
      remove: async (jobId) => { removed.push(jobId); },
    },
    publishBusinessEvent: () => undefined,
    httpClient: {
      put: async (url, body) => { syncedPuts.push({ url, body }); return { data: {} }; },
    },
  });

  const payload = {
    id: 99901,
    name: '#PK-901',
    total_price: '5500',
    currency: 'PKR',
    payment_gateway_names: ['Cash on Delivery'],
    shipping_address: { name: 'Hamza', phone: '03001234567', address1: 'DHA Phase 6', city: 'Lahore' },
    line_items: [{ quantity: 1, title: 'Kurta' }],
  };
  const raw = Buffer.from(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', 'shopify-secret-xyz').update(raw).digest('base64');

  const ingested = await service.ingestStoreWebhook('biz-cod', 'shopify', raw, sig, payload);
  assert.equal(ingested.created, true);
  assert.equal(enqueued.length, 2); // immediate confirmation + 4h reminder

  const replyResult = await service.handleCustomerReply(
    { id: 'biz-cod', name: 'Khaas Loom', language: 'roman_urdu', workflowMode: 'cod_confirmation' },
    '923001234567',
    '1'
  );
  assert.ok(replyResult);
  assert.equal(replyResult.action, 'confirm');
  assert.equal(orders[0].status, 'confirmed');
  assert.equal(removed.length, 2);
  assert.equal(syncedPuts.length, 1);
  assert.match(syncedPuts[0].url, /khaasloom\.myshopify\.com\/admin\/api\/2025-01\/orders\/99901\.json/);
  assert.equal(syncedPuts[0].body.order.tags, 'cod-confirmed');
});

test('messageProcessor routes COD replies when workflowMode is cod_confirmation without calling AI', async () => {
  let aiCalls = 0;
  const sent = [];
  const conversation = { id: 'conv-cod', businessId: 'biz-cod', customerName: 'Hamza', isHumanTakeover: false };
  const processor = createMessageJobProcessor({
    prisma: {
      webhookEvent: {
        findUnique: async () => ({
          id: 'ev-cod',
          businessId: 'biz-cod',
          eventType: 'message_received',
          processed: false,
          payload: { message: { from: '923001234567', customerName: 'Hamza', text: '1', messageId: 'wamid.cod1' } },
        }),
        update: async () => ({}),
      },
      conversation: {
        findUnique: async () => conversation,
        update: async () => conversation,
      },
      business: {
        findUnique: async () => ({
          id: 'biz-cod',
          userId: 'user-1',
          name: 'Khaas Loom',
          industry: 'ecommerce',
          language: 'english',
          workflowMode: 'cod_confirmation',
          isBotPaused: false,
        }),
      },
      message: {
        create: async ({ data }) => ({ id: 'msg-1', ...data }),
        findMany: async () => [],
        update: async () => ({}),
      },
    },
    businessService: { reserveMessageQuota: async () => undefined },
    aiService: {
      getDefaultPrompt: async () => 'sys',
      generateResponse: async () => { aiCalls += 1; return { content: 'AI', tokensUsed: 1 }; },
    },
    whatsappService: {
      sendMessage: async (_b, _to, body) => { sent.push(body); return 'wamid.cod.ack'; },
    },
    publishBusinessEvent: () => undefined,
    codService: {
      handleCustomerReply: async () => ({
        action: 'confirm',
        orderId: 'ord-1',
        reply: 'Thank you! Your order #PK-901 is confirmed.',
      }),
    },
  });

  const res = await processor({ data: { eventId: 'ev-cod' } });
  assert.equal(res.codAction, 'confirm');
  assert.equal(aiCalls, 0);
  assert.match(sent[0], /confirmed/i);
});

test('24-hour silent-lead follow-up schedules once and is skipped by automation worker if lead already booked', async () => {
  const reminders = [];
  const enqueued = [];
  const service = new AppointmentService({
    prisma: {
      scheduledReminder: {
        findFirst: async () => reminders[0] || null,
        create: async ({ data }) => {
          const r = { id: 'lead-rem-1', ...data };
          reminders.push(r);
          return r;
        },
        update: async ({ data }) => Object.assign(reminders[0], data),
      },
    },
    scheduler: {
      enqueue: async (id, delay) => { enqueued.push({ id, delay }); return `job:${id}`; },
      remove: async () => undefined,
    },
    publishBusinessEvent: () => undefined,
  });

  const first = await service.scheduleSilentLeadFollowUp(
    { id: 'biz-1', name: 'Glow Clinic', language: 'roman_urdu', appointmentConfig: DEFAULT_APPOINTMENT_CONFIG },
    { leadId: 'lead-1', conversationId: 'conv-1', customerPhone: '923001234567', customerName: 'Sana' }
  );
  assert.ok(first);
  assert.equal(enqueued.length, 1);

  // Worker skips sending if the customer already booked an upcoming appointment
  let sentCount = 0;
  const worker = createAutomationJobProcessor({
    prisma: {
      scheduledReminder: {
        findUnique: async () => ({
          ...first,
          business: { id: 'biz-1', userId: 'u-1', name: 'Glow Clinic', language: 'roman_urdu', isActive: true, isBotPaused: false },
          appointment: null,
        }),
        update: async ({ data }) => data,
      },
      lead: { findUnique: async () => ({ status: 'new' }) },
      appointment: { findFirst: async () => ({ id: 'existing-appt' }) },
      conversation: { findUnique: async () => ({ isHumanTakeover: false }) },
    },
    whatsappService: { sendMessage: async () => { sentCount += 1; return 'wamid'; } },
    whatsappTemplateService: { sendTemplate: async () => { sentCount += 1; return 'wamid'; } },
    businessService: { reserveMessageQuota: async () => undefined, refundMessageQuota: async () => undefined },
    publishBusinessEvent: () => undefined,
  });

  const workerResult = await worker({ data: { reminderId: 'lead-rem-1' } });
  assert.deepEqual(workerResult, { skipped: true, reason: 'lead_already_handled' });
  assert.equal(sentCount, 0);
});

test('Paddle webhook verification & transaction.completed atomically activate USD subscription', async () => {
  const prevSecret = env.PADDLE_WEBHOOK_SECRET;
  env.PADDLE_WEBHOOK_SECRET = 'pdl_ntfset_test_secret';

  const nowSec = Math.floor(Date.now() / 1000);
  const bodyObj = {
    event_type: 'transaction.completed',
    data: {
      id: 'txn_01abc',
      customer_id: 'ctm_01xyz',
      subscription_id: 'sub_01xyz',
      custom_data: { businessId: 'biz-usd', planId: 'growth_usd' },
      details: { totals: { total: '8900' } },
    },
  };
  const raw = Buffer.from(JSON.stringify(bodyObj));
  const h1 = crypto.createHmac('sha256', env.PADDLE_WEBHOOK_SECRET).update(`${nowSec}:${raw.toString('utf8')}`).digest('hex');
  const sigHeader = `ts=${nowSec};h1=${h1}`;

  assert.equal(verifyPaddleWebhookSignature(raw, sigHeader, env.PADDLE_WEBHOOK_SECRET, { nowSeconds: nowSec }), true);
  assert.equal(verifyPaddleWebhookSignature(raw, `ts=${nowSec};h1=bad`, env.PADDLE_WEBHOOK_SECRET, { nowSeconds: nowSec }), false);

  const upserts = [];
  const businessUpdates = [];
  const paddle = new PaddleService({
    prisma: {
      payment: { upsert: async (args) => { upserts.push(args); return args.create; } },
      business: { update: async (args) => { businessUpdates.push(args); return args.data; } },
      $transaction: async (ops) => Promise.all(ops),
    },
  });

  const res = await paddle.processWebhook(raw, sigHeader, bodyObj);
  assert.equal(res.handled, true);
  assert.equal(upserts[0].create.currency, 'USD');
  assert.equal(upserts[0].create.amount, 89);
  assert.equal(businessUpdates[0].data.billingProvider, 'paddle_usd');
  assert.equal(businessUpdates[0].data.monthlyMessageLimit, 7500);

  env.PADDLE_WEBHOOK_SECRET = prevSecret;
});

test('MetaEmbeddedSignupService exchanges OAuth code, subscribes WABA webhook, and stores encrypted token', async () => {
  const prevAppId = env.META_APP_ID;
  const prevSecret = env.META_APP_SECRET;
  env.META_APP_ID = 'meta-app-123';
  env.META_APP_SECRET = 'meta-secret-456';

  const businessUpdates = [];
  const subscribedUrls = [];

  const service = new MetaEmbeddedSignupService({
    prisma: {
      business: {
        findUnique: async () => ({ id: 'biz-1', userId: 'user-1', name: 'Clinic', whatsappBusinessId: null, whatsappPhoneNumber: null }),
        update: async (args) => { businessUpdates.push(args); return { id: 'biz-1', name: 'Clinic', ...args.data }; },
      },
    },
    httpClient: {
      get: async (url) => {
        if (url.includes('/oauth/access_token')) return { data: { access_token: 'EAA_LIVE_META_TOKEN' } };
        if (url.includes('/phone_numbers')) return { data: { data: [{ id: 'pn-999', display_phone_number: '+92 300 5556677' }] } };
        return { data: {} };
      },
      post: async (url) => { subscribedUrls.push(url); return { data: { success: true } }; },
    },
  });

  const result = await service.completeSignup('biz-1', 'user-1', {
    code: 'AQ_OAUTH_CODE_12345',
    wabaId: 'waba-777',
  });

  assert.equal(result.connected, true);
  assert.equal(subscribedUrls.length, 1);
  assert.match(subscribedUrls[0], /waba-777\/subscribed_apps/);
  assert.equal(businessUpdates[0].data.whatsappPhoneNumberId, 'pn-999');
  assert.equal(businessUpdates[0].data.whatsappPhoneNumber, '923005556677');
  assert.ok(businessUpdates[0].data.whatsappAccessToken.startsWith('enc:v3:'));
  assert.equal(
    decryptTenantSecret('biz-1', businessUpdates[0].data.whatsappAccessToken),
    'EAA_LIVE_META_TOKEN'
  );

  env.META_APP_ID = prevAppId;
  env.META_APP_SECRET = prevSecret;
});
