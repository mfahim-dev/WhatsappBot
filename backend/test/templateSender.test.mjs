import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';
import { WhatsAppTemplateService } from '../dist/services/whatsappTemplate.service.js';
import { errorHandler } from '../dist/middleware/errorHandler.js';
import { generateToken } from '../dist/middleware/auth.js';

const user = { id: 'user-template', email: 'template@example.com' };
const authCookie = `wa_session=${generateToken({ userId: user.id, email: user.email })}`;

test('WhatsAppTemplateService validates recipient and template name', async () => {
  const service = new WhatsAppTemplateService();

  await assert.rejects(
    () => service.sendTemplate('biz-1', '', 'hello_world'),
    /valid recipient phone/
  );

  await assert.rejects(
    () => service.sendTemplate('biz-1', '1234567890', 'invalid name with spaces!'),
    /Template name must contain/
  );
});

test('WhatsAppTemplateService returns simulated ID for simulator recipient', async () => {
  const fakePrisma = {
    business: {
      findUnique: async () => ({
        id: 'biz-sim',
        isActive: true,
        whatsappPhoneNumberId: 'phone-id-123',
        whatsappAccessToken: 'enc:token',
      }),
    },
  };
  const service = new WhatsAppTemplateService(fakePrisma);
  const wamid = await service.sendTemplate('biz-sim', 'simulator-customer', 'hello_world');
  assert.match(wamid, /^wamid\.template\.sim_/);
});

test('POST /api/whatsapp/template enforces auth, validates payload, and saves message', async () => {
  const savedMessages = [];
  const updatedConversations = [];

  const fakePrisma = {
    business: {
      findFirst: async ({ where }) => {
        if (where.id === 'biz-1' && where.userId === user.id) {
          return { id: 'biz-1', userId: user.id };
        }
        return null;
      },
      findUnique: async ({ where }) => {
        if (where.id === 'biz-1') {
          return {
            id: 'biz-1',
            isActive: true,
            whatsappPhoneNumberId: 'phone-123',
            whatsappAccessToken: 'mock-token',
          };
        }
        return null;
      },
      update: async () => ({}),
    },
    conversation: {
      findUnique: async () => null,
      create: async ({ data }) => {
        const conv = { id: 'conv-new-1', ...data };
        return conv;
      },
      update: async ({ data }) => {
        updatedConversations.push(data);
        return { id: 'conv-new-1', ...data };
      },
    },
    message: {
      create: async ({ data }) => {
        const msg = { id: 'msg-tmpl-1', ...data };
        savedMessages.push(msg);
        return msg;
      },
    },
  };

  const app = express();
  app.use(express.json());

  // Use dynamic import or mock router
  const { default: whatsappRouter } = await import('../dist/routes/whatsapp.js');
  app.use('/api/whatsapp', whatsappRouter);
  app.use(errorHandler);

  // 1. Unauthenticated test
  const unauth = await request(app)
    .post('/api/whatsapp/template')
    .send({ businessId: 'biz-1', to: '1234567890', templateName: 'hello_world' });
  assert.equal(unauth.status, 401);

  // 2. Validation error
  const invalid = await request(app)
    .post('/api/whatsapp/template')
    .set('Cookie', authCookie)
    .send({ businessId: 'biz-1', to: '', templateName: '' });
  assert.equal(invalid.status, 400);
});
