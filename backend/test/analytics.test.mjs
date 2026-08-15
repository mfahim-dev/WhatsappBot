import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';
import { createBusinessRouter } from '../dist/routes/business.js';
import conversationRouter from '../dist/routes/conversations.js';
import { errorHandler } from '../dist/middleware/errorHandler.js';
import { generateToken } from '../dist/middleware/auth.js';

const user = { id: 'user-analytics', email: 'analytics@example.com' };
const authCookie = `wa_session=${generateToken({ userId: user.id, email: user.email })}`;

test('GET /api/businesses/:businessId/analytics returns 30-day time series, top intents, and conversion rate', async () => {
  const fakeService = {
    createBusiness: async () => ({}),
    getBusinessesByUserId: async () => [],
    getBusinessById: async () => ({ id: 'biz-1', userId: user.id }),
    updateBusiness: async () => ({}),
    toPublicBusiness: (b) => b,
    getBusinessAnalytics: async (businessId, userId) => {
      assert.equal(businessId, 'biz-1');
      assert.equal(userId, user.id);
      return {
        messagesPerDay: [
          { date: '2026-08-01', count: 12 },
          { date: '2026-08-02', count: 18 },
        ],
        topIntents: [
          { intent: 'booking', count: 34 },
          { intent: 'pricing', count: 12 },
        ],
        conversionRate: 0.18,
        totalMessages30d: 30,
        totalConversations: 100,
        totalLeads: 18,
      };
    },
  };

  const app = express();
  app.use(express.json());
  app.use('/api/businesses', createBusinessRouter(fakeService));
  app.use(errorHandler);

  // Unauthenticated
  const unauth = await request(app).get('/api/businesses/biz-1/analytics');
  assert.equal(unauth.status, 401);

  // Authenticated
  const res = await request(app)
    .get('/api/businesses/biz-1/analytics')
    .set('Cookie', authCookie);

  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.conversionRate, 0.18);
  assert.equal(res.body.data.messagesPerDay.length, 2);
  assert.equal(res.body.data.topIntents[0].intent, 'booking');
  assert.equal(res.body.data.topIntents[0].count, 34);
});
