import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { verifyWhatsAppWebhook } from '../dist/middleware/verifyWhatsApp.js';
import { env } from '../dist/config/env.js';

function run(req) {
  return new Promise((resolve) => {
    const res = { statusCode: 200, body: undefined, status(code) { this.statusCode = code; return this; }, send(body) { this.body = body; resolve({ res: this }); } };
    try { verifyWhatsAppWebhook(req, res, (error) => resolve({ res, error })); } catch (error) { resolve({ res, error }); }
  });
}

test('accepts Meta GET verification only with the configured token', async () => {
  const accepted = await run({ method: 'GET', query: { 'hub.mode': 'subscribe', 'hub.verify_token': env.WHATSAPP_WEBHOOK_VERIFY_TOKEN, 'hub.challenge': 'challenge-123' }, headers: {} });
  assert.equal(accepted.res.statusCode, 200);
  assert.equal(accepted.res.body, 'challenge-123');
  const rejected = await run({ method: 'GET', query: { 'hub.mode': 'subscribe', 'hub.verify_token': 'wrong' }, headers: {} });
  assert.equal(rejected.res.statusCode, 403);
});

test('validates POST payloads with an exact HMAC SHA-256 signature', async () => {
  const previous = env.META_APP_SECRET;
  env.META_APP_SECRET = 'meta-test-secret';
  const rawBody = Buffer.from('{"entry":[{"id":"1"}]}');
  const signature = `sha256=${crypto.createHmac('sha256', env.META_APP_SECRET).update(rawBody).digest('hex')}`;
  const valid = await run({ method: 'POST', query: {}, headers: { 'x-hub-signature-256': signature }, rawBody, body: {} });
  assert.equal(valid.error, undefined);
  const invalid = await run({ method: 'POST', query: {}, headers: { 'x-hub-signature-256': 'sha256=wrong' }, rawBody, body: {} });
  assert.equal(invalid.error?.statusCode, 401);
  const missing = await run({ method: 'POST', query: {}, headers: {}, rawBody, body: {} });
  assert.equal(missing.error?.statusCode, 401);
  env.META_APP_SECRET = previous;
});
