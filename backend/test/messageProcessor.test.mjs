import test from 'node:test';
import assert from 'node:assert/strict';
import { createMessageJobProcessor } from '../dist/workers/messageProcessor.js';

function fixture({ canProcess = true, sendError = null } = {}) {
  const calls = { messageCreates: [], messageUpdates: [], leadUpserts: [], events: [], reserved: 0, webhookUpdates: [] };
  const conversation = { id: 'conversation-1', businessId: 'business-1', customerName: 'Sana', isHumanTakeover: false };
  let messageNumber = 0;
  const prisma = {
    webhookEvent: {
      findUnique: async ({ where }) => where.id === 'event-1' ? {
        id: 'event-1', businessId: 'business-1', eventType: 'message_received', processed: false,
        payload: { message: { from: '923001234567', customerName: 'Sana', text: 'I want to book an appointment', messageId: 'wamid.incoming' } },
      } : null,
      update: async (args) => { calls.webhookUpdates.push(args); return args.data; },
    },
    conversation: {
      findUnique: async () => conversation,
      create: async () => conversation,
      update: async (args) => ({ ...conversation, ...args.data }),
    },
    business: { findUnique: async () => ({ id: 'business-1', userId: 'user-1', language: 'english', isBotPaused: false }) },
    message: {
      create: async (args) => { const result = { id: `message-${++messageNumber}`, ...args.data }; calls.messageCreates.push(result); return result; },
      findMany: async () => [],
      update: async (args) => { calls.messageUpdates.push(args); return args.data; },
    },
    lead: { upsert: async (args) => { calls.leadUpserts.push(args); return args.create; } },
    $transaction: async (operations) => Promise.all(operations),
  };
  const dependencies = {
    prisma,
    businessService: {
      reserveMessageQuota: async () => {
        if (!canProcess) throw Object.assign(new Error('quota'), { code: 'RATE_LIMIT_EXCEEDED' });
        calls.reserved += 1;
      },
    },
    aiService: { getDefaultPrompt: async () => 'system', generateResponse: async () => ({ content: 'Approved reply', tokensUsed: 12 }) },
    whatsappService: { sendMessage: async () => { if (sendError) throw sendError; return 'wamid.reply'; } },
    publishBusinessEvent: (event) => calls.events.push(event),
  };
  return { calls, dependencies };
}

const job = { data: { eventId: 'event-1' } };

test('BullMQ processor rejects jobs that directly select a tenant', async () => {
  const { dependencies } = fixture();
  await assert.rejects(
    () => createMessageJobProcessor(dependencies)({ data: { businessId: 'business-2', message: {} } }),
    /eventId is required/
  );
});

test('BullMQ processor persists incoming/outgoing messages, creates a lead, and sends WhatsApp', async () => {
  const { calls, dependencies } = fixture();
  const result = await createMessageJobProcessor(dependencies)(job);
  assert.equal(result.responseMessageId, 'wamid.reply');
  assert.equal(calls.messageCreates[0].deliveryStatus, 'received');
  assert.equal(calls.messageCreates[1].deliveryStatus, 'pending');
  assert.equal(calls.messageUpdates[0].data.deliveryStatus, 'sent');
  assert.equal(calls.leadUpserts.length, 1);
  assert.equal(calls.reserved, 1);
  assert.equal(calls.webhookUpdates.at(-1).data.processed, true);
  assert.ok(calls.events.some((event) => event.type === 'lead.updated'));
});

test('BullMQ processor skips work when the business has exhausted its limit', async () => {
  const { calls, dependencies } = fixture({ canProcess: false });
  const result = await createMessageJobProcessor(dependencies)(job);
  assert.deepEqual(result, { skipped: true, reason: 'message_limit' });
  assert.equal(calls.messageCreates.length, 0);
});

test('BullMQ processor marks the pending reply failed when WhatsApp rejects delivery', async () => {
  const { calls, dependencies } = fixture({ sendError: new Error('Meta unavailable') });
  await assert.rejects(() => createMessageJobProcessor(dependencies)(job), /Meta unavailable/);
  assert.equal(calls.messageUpdates.at(-1).data.deliveryStatus, 'failed');
  assert.match(calls.messageUpdates.at(-1).data.failureReason, /Meta unavailable/);
  assert.ok(calls.events.some((event) => event.type === 'message.status'));
});

function clinicFixture(text) {
  const result = fixture();
  const { dependencies, calls } = result;
  calls.conversationUpdates = [];
  calls.aiCalls = 0;
  calls.sent = [];
  dependencies.prisma.webhookEvent.findUnique = async () => ({
    id: 'event-1', businessId: 'business-1', eventType: 'message_received', processed: false,
    payload: { message: { from: '923001234567', customerName: 'Sana', text, messageId: 'wamid.incoming' } },
  });
  dependencies.prisma.business.findUnique = async () => ({
    id: 'business-1', userId: 'user-1', name: 'Example Aesthetics', industry: 'aesthetic_clinic', language: 'english',
    isBotPaused: false, knowledgeBase: 'Botox: PKR 30,000', welcomeMessage: 'Welcome!',
  });
  const originalUpdate = dependencies.prisma.conversation.update;
  dependencies.prisma.conversation.update = async (args) => { calls.conversationUpdates.push(args); return originalUpdate(args); };
  dependencies.aiService.generateResponse = async () => { calls.aiCalls += 1; return { content: 'AI reply', tokensUsed: 1 }; };
  dependencies.whatsappService.sendMessage = async (_businessId, _to, body) => { calls.sent.push(body); return 'wamid.safety'; };
  return result;
}

test('BullMQ processor sends the emergency reply and hands off urgent clinic messages without calling AI', async () => {
  const { calls, dependencies } = clinicFixture('I have chest pain and cannot breathe');
  const result = await createMessageJobProcessor(dependencies)(job);
  assert.equal(result.handedOff, true);
  assert.equal(result.safetyIntent, 'urgent');
  assert.equal(calls.aiCalls, 0);
  assert.deepEqual(calls.sent.length, 1);
  assert.match(calls.sent[0], /emergency/i);
  assert.ok(calls.conversationUpdates.some((args) => args.data.isHumanTakeover === true));
  assert.ok(calls.events.some((event) => event.type === 'takeover_updated' && event.data.isHumanTakeover === true));
  assert.equal(calls.messageCreates.at(-1).role, 'assistant');
  assert.equal(calls.messageUpdates.at(-1).data.deliveryStatus, 'sent');
  assert.equal(calls.webhookUpdates.at(-1).data.processed, true);
});

test('BullMQ processor refuses medical advice for clinics and hands off to staff', async () => {
  const { calls, dependencies } = clinicFixture('I am pregnant, can I get Botox?');
  const result = await createMessageJobProcessor(dependencies)(job);
  assert.equal(result.safetyIntent, 'medical_advice');
  assert.equal(calls.aiCalls, 0);
  assert.match(calls.sent[0], /cannot diagnose/i);
  assert.ok(calls.conversationUpdates.some((args) => args.data.isHumanTakeover === true));
});

test('BullMQ processor still sends the emergency reply when the customer also asks for staff', async () => {
  const { calls, dependencies } = clinicFixture('Severe bleeding after treatment, get me a staff member');
  const result = await createMessageJobProcessor(dependencies)(job);
  assert.equal(result.safetyIntent, 'urgent');
  assert.match(calls.sent[0], /emergency/i);
});

test('BullMQ processor stays silent on safety messages when staff already took over', async () => {
  const { calls, dependencies } = clinicFixture('I have chest pain');
  dependencies.prisma.conversation.findUnique = async () => ({ id: 'conversation-1', customerName: 'Sana', isHumanTakeover: true });
  const result = await createMessageJobProcessor(dependencies)(job);
  assert.equal(result.handedOff, true);
  assert.equal(calls.sent.length, 0);
  assert.equal(calls.aiCalls, 0);
});

test('BullMQ processor still uses AI for ordinary clinic questions', async () => {
  const { calls, dependencies } = clinicFixture('What is the Botox price?');
  const result = await createMessageJobProcessor(dependencies)(job);
  assert.equal(result.safetyIntent, undefined);
  assert.equal(calls.aiCalls, 1);
});

test('BullMQ processor sends welcomeMessage on first customer contact', async () => {
  const { calls, dependencies } = fixture();
  dependencies.prisma.business.findUnique = async () => ({
    id: 'business-1',
    userId: 'user-1',
    language: 'english',
    isBotPaused: false,
    welcomeMessage: 'Welcome to our clinic! How can we help you?',
  });
  const result = await createMessageJobProcessor(dependencies)(job);
  assert.equal(result.responseMessageId, 'wamid.reply');
  // Should have incoming message + welcome message + assistant reply
  assert.equal(calls.messageCreates.length, 3);
  assert.equal(calls.messageCreates[0].role, 'user');
  assert.equal(calls.messageCreates[1].role, 'assistant');
  assert.equal(calls.messageCreates[1].content, 'Welcome to our clinic! How can we help you?');
  assert.equal(calls.messageCreates[2].role, 'assistant');
  assert.equal(calls.messageCreates[2].content, 'Approved reply');
});
