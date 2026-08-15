import test from 'node:test';
import assert from 'node:assert/strict';
import { createMessageJobProcessor } from '../dist/workers/messageProcessor.js';

function fixture({ canProcess = true, sendError = null } = {}) {
  const calls = { messageCreates: [], messageUpdates: [], leadUpserts: [], events: [], incremented: 0 };
  const conversation = { id: 'conversation-1', businessId: 'business-1', customerName: 'Sana', isHumanTakeover: false };
  let messageNumber = 0;
  const prisma = {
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
    businessService: { checkMessageLimit: async () => canProcess, incrementMessageCount: async () => { calls.incremented += 1; } },
    aiService: { getDefaultPrompt: async () => 'system', generateResponse: async () => ({ content: 'Approved reply', tokensUsed: 12 }) },
    whatsappService: { sendMessage: async () => { if (sendError) throw sendError; return 'wamid.reply'; } },
    publishBusinessEvent: (event) => calls.events.push(event),
  };
  return { calls, dependencies };
}

const job = { data: { businessId: 'business-1', message: { from: '923001234567', customerName: 'Sana', text: 'I want to book an appointment', messageId: 'wamid.incoming' } } };

test('BullMQ processor persists incoming/outgoing messages, creates a lead, and sends WhatsApp', async () => {
  const { calls, dependencies } = fixture();
  const result = await createMessageJobProcessor(dependencies)(job);
  assert.equal(result.responseMessageId, 'wamid.reply');
  assert.equal(calls.messageCreates[0].deliveryStatus, 'received');
  assert.equal(calls.messageCreates[1].deliveryStatus, 'pending');
  assert.equal(calls.messageUpdates[0].data.deliveryStatus, 'sent');
  assert.equal(calls.leadUpserts.length, 1);
  assert.equal(calls.incremented, 1);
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
