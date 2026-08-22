import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';
import { createAdminRouter } from '../dist/routes/admin.js';
import { createAuthRouter } from '../dist/routes/auth.js';
import { AdminService } from '../dist/services/admin.service.js';
import { errorHandler } from '../dist/middleware/errorHandler.js';
import { generateToken } from '../dist/middleware/auth.js';

const noLimit = (_req, _res, next) => next();
const admin = { id: 'admin-1', email: 'owner@platform.test', fullName: 'Website Owner', role: 'ADMIN' };
const owner = { id: 'owner-1', email: 'customer@test.test', fullName: 'Customer', role: 'OWNER' };
const testAdminGuard = (req, res, next) => req.user?.role === 'ADMIN' ? next() : res.status(403).json({ success: false });

function appWith(path, router) {
  const app = express();
  app.use(express.json());
  app.use(path, router);
  app.use(errorHandler);
  return app;
}

test('admin login uses only the dedicated httpOnly admin cookie', async () => {
  const service = {
    signup: async () => ({ user: owner, token: 'owner-token' }),
    login: async () => ({ user: admin, token: generateToken({ userId: admin.id, email: admin.email, role: admin.role }) }),
    getUserById: async () => admin,
  };
  const app = appWith('/api/auth', createAuthRouter({ service, signupLimiter: noLimit, loginLimiter: noLimit }));
  const agent = request.agent(app);
  const response = await agent.post('/api/auth/admin-login').send({ email: admin.email, password: 'Password1!' });
  assert.equal(response.status, 200);
  assert.match(response.headers['set-cookie'][0], /^wa_admin_session=/);
  assert.match(response.headers['set-cookie'][0], /HttpOnly/);
  assert.doesNotMatch(response.headers['set-cookie'][0], /^wa_session=/);
  const me = await agent.get('/api/auth/admin-me');
  assert.equal(me.status, 200);
  assert.equal(me.body.data.user.email, admin.email);
  const logout = await agent.post('/api/auth/admin-logout');
  assert.match(logout.headers['set-cookie'][0], /wa_admin_session=;/);
});

test('admin login rejects ordinary business owners without setting a cookie', async () => {
  const service = {
    signup: async () => ({ user: owner, token: 'owner-token' }),
    login: async () => ({ user: owner, token: 'owner-token' }),
    getUserById: async () => owner,
  };
  const app = appWith('/api/auth', createAuthRouter({ service, signupLimiter: noLimit, loginLimiter: noLimit }));
  const response = await request(app).post('/api/auth/admin-login').send({ email: owner.email, password: 'Password1!' });
  assert.equal(response.status, 401);
  assert.equal(response.headers['set-cookie'], undefined);
});

test('admin routes reject a normal session and accept the dedicated ADMIN session', async () => {
  const service = {
    getUsageOverview: async () => ({ totalBusinesses: 1 }),
    listPendingPayments: async () => [],
    listAllPayments: async () => [],
    verifyPayment: async () => ({}),
    getAdminAuditLog: async () => [],
  };
  const app = appWith('/api/admin', createAdminRouter(service, testAdminGuard));
  const adminToken = generateToken({ userId: admin.id, email: admin.email, role: 'ADMIN' });
  const ownerToken = generateToken({ userId: owner.id, email: owner.email, role: 'OWNER' });

  assert.equal((await request(app).get('/api/admin/usage/overview').set('Cookie', `wa_session=${adminToken}`)).status, 401);
  assert.equal((await request(app).get('/api/admin/usage/overview').set('Cookie', `wa_admin_session=${ownerToken}`)).status, 403);
  const response = await request(app).get('/api/admin/usage/overview').set('Cookie', `wa_admin_session=${adminToken}`);
  assert.equal(response.status, 200);
  assert.equal(response.body.data.totalBusinesses, 1);
});

test('payment verification route passes the authenticated website owner identity', async () => {
  const calls = [];
  const service = {
    getUsageOverview: async () => ({}),
    listPendingPayments: async () => [],
    listAllPayments: async () => [],
    getAdminAuditLog: async () => [],
    verifyPayment: async (...args) => { calls.push(args); return { id: 'payment-1', status: 'succeeded' }; },
  };
  const app = appWith('/api/admin', createAdminRouter(service, testAdminGuard));
  const token = generateToken({ userId: admin.id, email: admin.email, role: 'ADMIN' });
  const response = await request(app).patch('/api/admin/payments/payment-1/verify')
    .set('Cookie', `wa_admin_session=${token}`).send({ status: 'succeeded', fundsVerified: true });
  assert.equal(response.status, 200);
  assert.deepEqual(calls[0].slice(0, 3), [admin.id, admin.email, 'payment-1']);
});

test('admin payment approval updates payment, business, and audit log in one transaction', async () => {
  const events = [];
  const payment = { id: 'payment-1', businessId: 'business-1', referenceId: 'INV-1', transactionRef: 'RAAST-1', payerName: 'Customer', paidAt: new Date('2026-08-21T10:00:00Z'), paidAmount: 12000, paymentProofData: 'data:image/png;base64,proof', proofFileName: 'receipt.png', amount: 12000, planId: 'pilot', status: 'pending', business: { name: 'Clinic' } };
  const tx = {
    payment: {
      findUnique: async () => payment,
      update: async ({ data }) => { events.push(['payment', data]); return { ...payment, ...data }; },
    },
    business: { update: async ({ data }) => { events.push(['business', data]); return data; } },
    adminAuditLog: { create: async ({ data }) => { events.push(['audit', data]); return data; } },
  };
  const db = { $transaction: async (callback) => { events.push(['transaction-start']); const result = await callback(tx); events.push(['transaction-end']); return result; } };
  const service = new AdminService(db);
  const result = await service.verifyPayment(admin.id, admin.email, payment.id, { status: 'succeeded', fundsVerified: true });
  assert.equal(result.status, 'succeeded');
  assert.deepEqual(events.map(([name]) => name), ['transaction-start', 'payment', 'business', 'audit', 'transaction-end']);
  assert.equal(events[2][1].monthlyMessageLimit, 1000);
});

test('admin tenant quota override updates entitlement and records an audit event', async () => {
  const events = [];
  const existing = { id: 'business-1', name: 'Clinic', subscriptionPlanId: null, monthlyMessageLimit: 100 };
  const tx = {
    business: {
      findUnique: async () => existing,
      update: async ({ data }) => { events.push(['business', data]); return { ...existing, ...data }; },
    },
    adminAuditLog: { create: async ({ data }) => { events.push(['audit', data]); return data; } },
  };
  const service = new AdminService({ $transaction: async (callback) => callback(tx) });
  const result = await service.updateTenantPlan(admin.id, admin.email, existing.id, { planId: 'growth', monthlyMessageLimit: 5000, isActive: true });
  assert.equal(result.subscriptionPlanId, 'growth');
  assert.equal(result.monthlyMessageLimit, 5000);
  assert.equal(events[1][1].action, 'override_plan');
  assert.equal(events[1][1].details.previousQuota, 100);
});
