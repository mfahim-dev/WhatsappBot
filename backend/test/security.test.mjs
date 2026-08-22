import test from 'node:test';
import assert from 'node:assert/strict';
import { AUTH_COOKIE_NAME, getAuthCookieOptions, readCookie } from '../dist/utils/authCookie.js';
import { decryptSecret, decryptTenantSecret, encryptSecret, encryptTenantSecret } from '../dist/utils/secrets.js';
import { RATE_LIMIT_POLICY } from '../dist/middleware/rateLimits.js';

test('encrypts stored secrets with the dedicated v2 key format', () => {
  const encrypted = encryptSecret('temporary-meta-token');
  assert.match(encrypted, /^enc:v2:/);
  assert.notEqual(encrypted, 'temporary-meta-token');
  assert.equal(decryptSecret(encrypted), 'temporary-meta-token');
});

test('binds WhatsApp access-token encryption to its tenant', () => {
  const encrypted = encryptTenantSecret('business-a', 'temporary-meta-token');
  assert.match(encrypted, /^enc:v3:/);
  assert.equal(decryptTenantSecret('business-a', encrypted), 'temporary-meta-token');
  assert.throws(() => decryptTenantSecret('business-b', encrypted));
});

test('authentication cookie is inaccessible to browser JavaScript', () => {
  const options = getAuthCookieOptions();
  assert.equal(AUTH_COOKIE_NAME, 'wa_session');
  assert.equal(options.httpOnly, true);
  assert.equal(options.sameSite, 'lax');
  assert.equal(options.path, '/');
  assert.equal(options.secure, false);
});

test('cookie parser reads the session among other cookies', () => {
  assert.equal(readCookie('theme=dark; wa_session=abc.def; locale=en', AUTH_COOKIE_NAME), 'abc.def');
  assert.equal(readCookie(undefined, AUTH_COOKIE_NAME), undefined);
});

test('rate-limit policy protects authentication and webhook traffic', () => {
  assert.deepEqual(RATE_LIMIT_POLICY.login, { windowMs: 15 * 60 * 1000, limit: 10 });
  assert.deepEqual(RATE_LIMIT_POLICY.signup, { windowMs: 60 * 60 * 1000, limit: 10 });
  assert.deepEqual(RATE_LIMIT_POLICY.webhook, { windowMs: 60 * 1000, limit: 300 });
});
