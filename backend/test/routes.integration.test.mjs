import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';
import { createAuthRouter } from '../dist/routes/auth.js';
import { createBusinessRouter } from '../dist/routes/business.js';
import { errorHandler } from '../dist/middleware/errorHandler.js';
import { generateToken } from '../dist/middleware/auth.js';

const noLimit = (_req, _res, next) => next();
const user = { id: 'user-1', email: 'owner@example.com', fullName: 'Owner' };

function appWith(path, router) {
  const app = express();
  app.use(express.json());
  app.use(path, router);
  app.use(errorHandler);
  return app;
}

test('auth signup sets an httpOnly cookie and never exposes the JWT', async () => {
  const service = {
    signup: async () => ({ user, token: 'signed.jwt.value' }),
    login: async () => ({ user, token: 'signed.jwt.value' }),
    getUserById: async () => user,
  };
  const response = await request(appWith('/api/auth', createAuthRouter({ service, signupLimiter: noLimit, loginLimiter: noLimit })))
    .post('/api/auth/signup').send({ email: user.email, password: 'Password1', fullName: user.fullName });
  assert.equal(response.status, 201);
  assert.equal(response.body.data.user.email, user.email);
  assert.equal(response.body.data.token, undefined);
  assert.match(response.headers['set-cookie'][0], /^wa_session=/);
  assert.match(response.headers['set-cookie'][0], /HttpOnly/);
  assert.match(response.headers['set-cookie'][0], /SameSite=Lax/);
});

test('auth login, me, and logout complete the cookie session lifecycle', async () => {
  const service = {
    signup: async () => ({ user, token: generateToken({ userId: user.id, email: user.email }) }),
    login: async () => ({ user, token: generateToken({ userId: user.id, email: user.email }) }),
    getUserById: async (id) => ({ ...user, requestedId: id }),
  };
  const app = appWith('/api/auth', createAuthRouter({ service, signupLimiter: noLimit, loginLimiter: noLimit }));
  const agent = request.agent(app);
  assert.equal((await agent.post('/api/auth/login').send({ email: user.email, password: 'Password1' })).status, 200);
  const me = await agent.get('/api/auth/me');
  assert.equal(me.status, 200);
  assert.equal(me.body.data.requestedId, user.id);
  const logout = await agent.post('/api/auth/logout');
  assert.equal(logout.status, 200);
  assert.match(logout.headers['set-cookie'][0], /wa_session=;/);
});

test('business CRUD routes enforce auth and pass the authenticated owner id', async () => {
  const calls = [];
  const record = { id: 'business-1', userId: user.id, name: 'Clinic', industry: 'aesthetic_clinic' };
  const service = {
    createBusiness: async (userId, body) => { calls.push(['create', userId, body]); return { ...record, ...body }; },
    getBusinessesByUserId: async (userId) => { calls.push(['list', userId]); return [record]; },
    getBusinessById: async (id, userId) => { calls.push(['get', id, userId]); return record; },
    updateBusiness: async (id, userId, body) => { calls.push(['update', id, userId, body]); return { ...record, ...body }; },
    toPublicBusiness: (business) => ({ ...business, setupCompletion: 100 }),
  };
  const app = appWith('/api/businesses', createBusinessRouter(service));
  assert.equal((await request(app).get('/api/businesses')).status, 401);
  const cookie = `wa_session=${generateToken({ userId: user.id, email: user.email })}`;
  assert.equal((await request(app).post('/api/businesses').set('Cookie', cookie).send({ name: 'Clinic' })).status, 201);
  assert.equal((await request(app).get('/api/businesses').set('Cookie', cookie)).status, 200);
  assert.equal((await request(app).get('/api/businesses/business-1').set('Cookie', cookie)).status, 200);
  assert.equal((await request(app).patch('/api/businesses/business-1').set('Cookie', cookie).send({ name: 'Clinic Two' })).status, 200);
  assert.deepEqual(calls.map((call) => call[0]), ['create', 'list', 'get', 'update']);
  assert.ok(calls.every((call) => call.includes(user.id)));
});
