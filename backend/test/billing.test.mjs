import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import request from 'supertest';
import { createBillingRouter } from '../dist/routes/billing.js';
import { toPublicPayment } from '../dist/services/billing.service.js';
import { errorHandler } from '../dist/middleware/errorHandler.js';
import { generateToken } from '../dist/middleware/auth.js';

const user = { id: 'owner-1', email: 'business@test.test' };
const business = { id: 'business-1', userId: user.id, name: 'Clinic' };

function createApp(service, businesses) {
  const app = express();
  app.use(express.json());
  app.use('/api/billing', createBillingRouter(service, businesses));
  app.use(errorHandler);
  return app;
}

test('manual billing routes enforce business ownership and create a payment request', async () => {
  const calls = [];
  const service = {
    getBillingInfo: async () => ({}),
    listPayments: async () => [],
    requestActivation: async (id, input) => { calls.push(['request', id, input]); return { payment: { id: 'payment-1' }, paymentDetails: { accountTitle: 'Owner', bank: 'Bank', raastId: '0300' } }; },
    submitTransaction: async () => ({}),
  };
  const businesses = { getBusinessById: async (id, userId) => { calls.push(['owner', id, userId]); return business; } };
  const app = createApp(service, businesses);
  assert.equal((await request(app).post('/api/billing/business-1/request-activation')).status, 401);

  const cookie = `wa_session=${generateToken({ userId: user.id, email: user.email, role: 'OWNER' })}`;
  const response = await request(app).post('/api/billing/business-1/request-activation')
    .set('Cookie', cookie).send({ plan: 'pilot', paymentMethod: 'raast' });
  assert.equal(response.status, 201);
  assert.equal(response.body.data.payment.id, 'payment-1');
  assert.deepEqual(calls[0], ['owner', business.id, user.id]);
  assert.equal(calls[1][0], 'request');
});

test('transaction submission is scoped to the authenticated business owner', async () => {
  const calls = [];
  const service = {
    getBillingInfo: async () => ({}),
    listPayments: async () => [],
    requestActivation: async () => ({}),
    submitTransaction: async (...args) => { calls.push(args); return { id: 'payment-1', transactionRef: 'RAAST-123' }; },
  };
  const businesses = { getBusinessById: async () => business };
  const app = createApp(service, businesses);
  const cookie = `wa_session=${generateToken({ userId: user.id, email: user.email, role: 'OWNER' })}`;
  const response = await request(app).post('/api/billing/business-1/submit-transaction')
    .set('Cookie', cookie).send({ paymentId: 'payment-1', transactionRef: 'RAAST-123', payerName: 'Customer' });
  assert.equal(response.status, 200);
  assert.deepEqual(calls[0], [business.id, { paymentId: 'payment-1', transactionRef: 'RAAST-123', payerName: 'Customer' }]);
});

test('legacy receipt images are stripped from every public payment response', () => {
  const payment = toPublicPayment({ id: 'payment-1', referenceId: 'INV-1', legacyReceiptData: 'data:image/png;base64,secret', paymentProofData: 'data:image/png;base64,private' });
  assert.equal(payment.id, 'payment-1');
  assert.equal(payment.referenceId, 'INV-1');
  assert.equal('legacyReceiptData' in payment, false);
  assert.equal('paymentProofData' in payment, false);
  assert.equal(payment.hasPaymentProof, true);
});
