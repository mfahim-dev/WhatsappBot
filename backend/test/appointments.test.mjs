import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';
import {
  AppointmentService,
  DEFAULT_APPOINTMENT_CONFIG,
  buildReminderMessage,
  detectAppointmentReplyAction,
  generateAvailableSlots,
  zonedDateTimeToUtc,
} from '../dist/services/appointment.service.js';
import { createAutomationJobProcessor } from '../dist/workers/automationWorker.js';
import { createMessageJobProcessor } from '../dist/workers/messageProcessor.js';
import { createDemoRouter } from '../dist/routes/demo.js';
import { errorHandler } from '../dist/middleware/errorHandler.js';
import { evaluatePreviewResponse } from '../dist/services/previewEngine.js';

test('generateAvailableSlots respects Asia/Karachi hours, closed Sunday, and booked buffer conflicts', () => {
  // 2026-12-12 is Saturday (11:00–17:00), 2026-12-13 is Sunday (closed)
  const bookedStart = zonedDateTimeToUtc('2026-12-12', '11:00', 'Asia/Karachi');
  const bookedEnd = zonedDateTimeToUtc('2026-12-12', '11:30', 'Asia/Karachi');
  const now = zonedDateTimeToUtc('2026-12-12', '09:00', 'Asia/Karachi');

  const slots = generateAvailableSlots({
    config: DEFAULT_APPOINTMENT_CONFIG,
    timezone: 'Asia/Karachi',
    startDate: '2026-12-12',
    days: 2,
    bookedRanges: [{ slotStart: bookedStart, slotEnd: bookedEnd }],
    now,
  });

  // Sunday should produce 0 slots
  assert.equal(slots.some((s) => s.date === '2026-12-13'), false);
  // Saturday first slot (11:00) must be marked unavailable
  const firstSlot = slots.find((s) => s.start === bookedStart.toISOString());
  assert.ok(firstSlot);
  assert.equal(firstSlot.available, false);
  // Next slot at 11:45 (30m + 15m buffer) should be available
  const secondSlotStart = zonedDateTimeToUtc('2026-12-12', '11:45', 'Asia/Karachi');
  const secondSlot = slots.find((s) => s.start === secondSlotStart.toISOString());
  assert.ok(secondSlot);
  assert.equal(secondSlot.available, true);
});

test('detectAppointmentReplyAction matches English, Roman Urdu, and Urdu confirm/cancel replies without false positives', () => {
  assert.equal(detectAppointmentReplyAction('CONFIRM'), 'confirm');
  assert.equal(detectAppointmentReplyAction('Haan'), 'confirm');
  assert.equal(detectAppointmentReplyAction('جی'), 'confirm');
  assert.equal(detectAppointmentReplyAction('cancel'), 'cancel');
  assert.equal(detectAppointmentReplyAction('mansookh'), 'cancel');
  assert.equal(detectAppointmentReplyAction('منسوخ'), 'cancel');
  assert.equal(
    detectAppointmentReplyAction('Yes I would like to ask about your Botox pricing and available consultation times please'),
    null
  );
});

test('buildReminderMessage generates localized copy in English, Roman Urdu, and Urdu', () => {
  const en = buildReminderMessage('reminder_24h', {
    businessName: 'Glow Aesthetics',
    customerName: 'Ayesha',
    serviceName: 'HydraFacial',
    slotLabel: 'Sat, 12 Dec · 11:00 AM',
    language: 'english',
  });
  const ru = buildReminderMessage('reminder_24h', {
    businessName: 'Glow Aesthetics',
    customerName: 'Ayesha',
    serviceName: 'HydraFacial',
    slotLabel: 'Sat, 12 Dec · 11:00 AM',
    language: 'roman_urdu',
  });
  const ur = buildReminderMessage('reminder_24h', {
    businessName: 'Glow Aesthetics',
    customerName: 'Ayesha',
    serviceName: 'HydraFacial',
    slotLabel: 'Sat, 12 Dec · 11:00 AM',
    language: 'urdu',
  });

  assert.match(en, /CONFIRM/);
  assert.match(ru, /CONFIRM/);
  assert.match(ur, /یاددہانی/);
});

test('AppointmentService schedules BullMQ reminders on booking, prevents double-booking, and cancels jobs on cancellation', async () => {
  const appointments = [];
  const reminders = [];
  const scheduledJobs = [];
  const removedJobs = [];
  const events = [];

  const mockPrisma = {
    business: {
      findUnique: async () => ({
        id: 'biz-1',
        userId: 'user-1',
        name: 'Glow Clinic',
        language: 'roman_urdu',
        address: 'DHA Phase 6, Lahore',
        timezone: 'Asia/Karachi',
        workflowMode: 'appointments',
        appointmentConfig: DEFAULT_APPOINTMENT_CONFIG,
      }),
    },
    appointment: {
      findFirst: async ({ where }) => {
        if (where.id) return appointments.find((a) => a.id === where.id && a.businessId === where.businessId) || null;
        return appointments.find((a) => {
          if (a.businessId !== where.businessId) return false;
          if (where.status?.in && !where.status.in.includes(a.status)) return false;
          if (where.slotStart?.lt && !(a.slotStart < where.slotStart.lt)) return false;
          if (where.slotEnd?.gt && !(a.slotEnd > where.slotEnd.gt)) return false;
          return true;
        }) || null;
      },
      create: async ({ data }) => {
        const created = { id: `appt-${appointments.length + 1}`, ...data };
        appointments.push(created);
        return created;
      },
      update: async ({ where, data }) => {
        const appt = appointments.find((a) => a.id === where.id);
        Object.assign(appt, data);
        return { ...appt, reminders: reminders.filter((r) => r.appointmentId === appt.id) };
      },
    },
    scheduledReminder: {
      create: async ({ data }) => {
        const created = { id: `rem-${reminders.length + 1}`, ...data };
        reminders.push(created);
        return created;
      },
      update: async ({ where, data }) => {
        const rem = reminders.find((r) => r.id === where.id);
        Object.assign(rem, data);
        return rem;
      },
      findMany: async ({ where }) => reminders.filter((r) => r.appointmentId === where.appointmentId && where.status.in.includes(r.status)),
      updateMany: async ({ where, data }) => {
        for (const rem of reminders) {
          if (rem.appointmentId === where.appointmentId && where.status.in.includes(rem.status)) {
            Object.assign(rem, data);
          }
        }
        return { count: reminders.length };
      },
    },
  };

  const service = new AppointmentService({
    prisma: mockPrisma,
    scheduler: {
      enqueue: async (reminderId, delayMs) => {
        const jobId = `job:${reminderId}`;
        scheduledJobs.push({ reminderId, delayMs, jobId });
        return jobId;
      },
      remove: async (bullJobId) => {
        removedJobs.push(bullJobId);
      },
    },
    publishBusinessEvent: (e) => events.push(e),
  });

  // Schedule an appointment 48 hours from now so 24h, 2h, and follow-up are all queued
  const futureStart = new Date(Date.now() + 48 * 60 * 60 * 1000);
  const created = await service.createAppointment('biz-1', 'user-1', {
    customerName: 'Sana Tariq',
    customerPhone: '923001234567',
    serviceName: 'Laser Consultation',
    slotStart: futureStart.toISOString(),
    sendConfirmationNow: true,
  });

  assert.equal(created.status, 'pending');
  assert.equal(scheduledJobs.length, 4); // confirmation + 24h + 2h + followup
  assert.ok(events.some((e) => e.type === 'appointment.updated'));

  // Overlapping booking must throw ConflictError
  await assert.rejects(
    () =>
      service.createAppointment('biz-1', 'user-1', {
        customerName: 'Other Customer',
        customerPhone: '923009998877',
        slotStart: futureStart.toISOString(),
      }),
    /overlaps with an existing booking/
  );

  // Cancelling appointment must remove all scheduled BullMQ jobs
  const cancelled = await service.updateAppointmentStatus('biz-1', 'user-1', created.id, {
    status: 'cancelled',
    cancelReason: 'Client requested reschedule',
  });
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(removedJobs.length, 4);
  assert.ok(reminders.every((r) => r.status === 'cancelled'));
});

test('BullMQ automation worker sends template reminder when configured and records outbound message', async () => {
  const sentTemplates = [];
  const createdMessages = [];
  const updatedReminders = [];
  const updatedAppointments = [];
  const events = [];

  const mockPrisma = {
    scheduledReminder: {
      findUnique: async () => ({
        id: 'rem-1',
        businessId: 'biz-1',
        appointmentId: 'appt-1',
        conversationId: 'conv-1',
        customerPhone: '923001234567',
        type: 'reminder_24h',
        channel: 'whatsapp_template',
        templateName: 'appointment_reminder_v1',
        messageContent: 'Reminder: Your HydraFacial is tomorrow at 11:00 AM',
        status: 'scheduled',
        business: { id: 'biz-1', userId: 'user-1', name: 'Glow Clinic', language: 'english', isActive: true, isBotPaused: false },
        appointment: { id: 'appt-1', customerName: 'Ayesha', serviceName: 'HydraFacial', status: 'pending' },
      }),
      update: async ({ data }) => {
        updatedReminders.push(data);
        return data;
      },
    },
    message: {
      create: async ({ data }) => {
        const msg = { id: 'msg-1', ...data };
        createdMessages.push(msg);
        return msg;
      },
    },
    conversation: {
      update: async () => ({}),
    },
    appointment: {
      update: async ({ data }) => {
        updatedAppointments.push(data);
        return data;
      },
    },
  };

  const processor = createAutomationJobProcessor({
    prisma: mockPrisma,
    whatsappService: { sendMessage: async () => 'wamid.text' },
    whatsappTemplateService: {
      sendTemplate: async (...args) => {
        sentTemplates.push(args);
        return 'wamid.template.123';
      },
    },
    businessService: {
      reserveMessageQuota: async () => undefined,
      refundMessageQuota: async () => undefined,
    },
    publishBusinessEvent: (e) => events.push(e),
  });

  const result = await processor({ data: { reminderId: 'rem-1' } });
  assert.equal(result.whatsappMessageId, 'wamid.template.123');
  assert.equal(sentTemplates.length, 1);
  assert.equal(sentTemplates[0][2], 'appointment_reminder_v1');
  assert.equal(createdMessages.length, 1);
  assert.equal(updatedReminders.at(-1).status, 'sent');
  assert.ok(updatedAppointments[0].reminder24hSentAt instanceof Date);
  assert.ok(events.some((e) => e.type === 'reminder.updated' && e.data.status === 'sent'));
});

test('BullMQ automation worker skips sending if appointment was already cancelled', async () => {
  let sendCount = 0;
  const updatedReminders = [];
  const processor = createAutomationJobProcessor({
    prisma: {
      scheduledReminder: {
        findUnique: async () => ({
          id: 'rem-2',
          businessId: 'biz-1',
          appointmentId: 'appt-2',
          customerPhone: '923001234567',
          type: 'reminder_2h',
          channel: 'whatsapp_text',
          messageContent: 'Reminder',
          status: 'scheduled',
          business: { id: 'biz-1', userId: 'user-1', name: 'Glow', language: 'english', isActive: true, isBotPaused: false },
          appointment: { id: 'appt-2', customerName: 'Ayesha', status: 'cancelled' },
        }),
        update: async ({ data }) => {
          updatedReminders.push(data);
          return data;
        },
      },
    },
    whatsappService: { sendMessage: async () => { sendCount += 1; return 'wamid'; } },
    whatsappTemplateService: { sendTemplate: async () => { sendCount += 1; return 'wamid'; } },
    businessService: { reserveMessageQuota: async () => undefined, refundMessageQuota: async () => undefined },
    publishBusinessEvent: () => undefined,
  });

  const result = await processor({ data: { reminderId: 'rem-2' } });
  assert.deepEqual(result, { skipped: true, reason: 'appointment_cancelled' });
  assert.equal(sendCount, 0);
  assert.equal(updatedReminders[0].status, 'cancelled');
});

test('messageProcessor confirms appointment via WhatsApp reply without invoking AI', async () => {
  let aiCalls = 0;
  const sent = [];
  const conversation = { id: 'conv-1', businessId: 'biz-1', customerName: 'Sana', isHumanTakeover: false };
  const mockPrisma = {
    webhookEvent: {
      findUnique: async () => ({
        id: 'ev-1',
        businessId: 'biz-1',
        eventType: 'message_received',
        processed: false,
        payload: { message: { from: '923001234567', customerName: 'Sana', text: 'CONFIRM', messageId: 'wamid.in1' } },
      }),
      update: async () => ({}),
    },
    conversation: {
      findUnique: async () => conversation,
      update: async () => conversation,
    },
    business: {
      findUnique: async () => ({
        id: 'biz-1',
        userId: 'user-1',
        name: 'Glow Clinic',
        industry: 'aesthetic_clinic',
        language: 'english',
        workflowMode: 'appointments',
        isBotPaused: false,
      }),
    },
    message: {
      create: async ({ data }) => ({ id: 'm-1', ...data }),
      findMany: async () => [],
      update: async () => ({}),
    },
  };

  const processor = createMessageJobProcessor({
    prisma: mockPrisma,
    businessService: { reserveMessageQuota: async () => undefined },
    aiService: {
      getDefaultPrompt: async () => 'sys',
      generateResponse: async () => { aiCalls += 1; return { content: 'AI', tokensUsed: 1 }; },
    },
    whatsappService: {
      sendMessage: async (_b, _to, body) => { sent.push(body); return 'wamid.confirmed'; },
    },
    publishBusinessEvent: () => undefined,
    appointmentService: {
      handleCustomerReply: async () => ({
        action: 'confirm',
        appointmentId: 'appt-1',
        reply: 'Thank you! Your appointment at Glow Clinic is confirmed.',
      }),
    },
  });

  const result = await processor({ data: { eventId: 'ev-1' } });
  assert.equal(result.appointmentAction, 'confirm');
  assert.equal(aiCalls, 0);
  assert.match(sent[0], /confirmed/i);
});

test('previewEngine appends upcoming appointment slots to booking replies', () => {
  const result = evaluatePreviewResponse(
    {
      name: 'Glow Clinic',
      industry: 'aesthetic_clinic',
      language: 'roman_urdu',
      address: 'DHA Lahore',
      openingHours: 'Mon-Sat 10am-7pm',
      bookingInstructions: 'Apna naam aur preferred time batayein.',
      knowledgeBase: '',
      upcomingSlots: [{ label: 'Sat, 12 Dec · 11:00 AM' }, { label: 'Sat, 12 Dec · 11:45 AM' }],
    },
    'Mujhe appointment chahiye'
  );

  assert.equal(result.intent, 'booking');
  assert.match(result.content, /Agle available slots:/);
  assert.match(result.content, /Sat, 12 Dec · 11:00 AM/);
});

test('public demo router exposes only safe prospect profile and previews slot booking + 24h reminder', async () => {
  const demoRecord = {
    id: 'demo-1',
    token: 'tok_abc123',
    prospectName: 'Dr. Sana',
    prospectBusinessName: 'Sana Aesthetics DHA',
    customGreeting: null,
    language: 'roman_urdu',
    isActive: true,
    viewCount: 0,
    messageCount: 0,
    expiresAt: new Date(Date.now() + 86_400_000),
    business: {
      id: 'biz-secret-id',
      name: 'Internal Template Biz',
      assistantName: 'Aisha',
      industry: 'aesthetic_clinic',
      language: 'roman_urdu',
      welcomeMessage: 'Assalam-o-Alaikum!',
      address: 'DHA Phase 6, Lahore',
      openingHours: 'Mon-Sat 10am-7pm',
      bookingInstructions: 'Apna pasandida slot choose karein.',
      knowledgeBase: 'HydraFacial: PKR 8,500',
      structuredKnowledge: null,
      workflowMode: 'appointments',
      timezone: 'Asia/Karachi',
      isActive: true,
    },
  };

  const mockPrisma = {
    demoLink: {
      findUnique: async ({ where }) => (where.token === 'tok_abc123' ? demoRecord : null),
      update: async ({ data }) => {
        if (data.viewCount?.increment) demoRecord.viewCount += 1;
        if (data.messageCount?.increment) demoRecord.messageCount += 1;
        return demoRecord;
      },
    },
  };

  const app = express();
  app.use(express.json());
  app.use(
    '/api/demo',
    createDemoRouter({
      prisma: mockPrisma,
      appointmentService: {
        getUpcomingSlotsSummary: async () => [
          {
            start: '2026-12-12T06:00:00.000Z',
            end: '2026-12-12T06:30:00.000Z',
            label: 'Sat, 12 Dec · 11:00 AM',
            date: '2026-12-12',
            available: true,
          },
        ],
      },
    })
  );
  app.use(errorHandler);

  const profileRes = await request(app).get('/api/demo/tok_abc123');
  assert.equal(profileRes.status, 200);
  assert.equal(profileRes.body.data.businessName, 'Sana Aesthetics DHA');
  assert.equal(profileRes.body.data.businessId, undefined);
  assert.equal(demoRecord.viewCount, 1);

  const slotMsgRes = await request(app).post('/api/demo/tok_abc123/message').send({
    message: 'Book Sat, 12 Dec · 11:00 AM',
    slotStart: '2026-12-12T06:00:00.000Z',
  });
  assert.equal(slotMsgRes.status, 200);
  assert.match(slotMsgRes.body.data.reply, /Sana Aesthetics DHA/);
  assert.match(slotMsgRes.body.data.reminderPreview, /Reminder:/);
  assert.equal(demoRecord.messageCount, 1);

  const missingRes = await request(app).get('/api/demo/does-not-exist');
  assert.equal(missingRes.status, 404);
});
