import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDependencies } from '../dist/services/health.js';

test('readiness reports ready only when database and Redis are available', async () => {
  const healthy = await checkDependencies({ database: async () => 1, redis: async () => 'PONG' }, 50);
  assert.equal(healthy.ready, true);
  assert.deepEqual(healthy.checks, { database: 'up', redis: 'up' });

  const unhealthy = await checkDependencies({
    database: async () => { throw new Error('database unavailable'); },
    redis: async () => 'PONG',
  }, 50);
  assert.equal(unhealthy.ready, false);
  assert.deepEqual(unhealthy.checks, { database: 'down', redis: 'up' });
});

test('readiness times out slow dependencies without leaking error details', async () => {
  const result = await checkDependencies({
    database: () => new Promise(() => undefined),
    redis: async () => 'PONG',
  }, 5);
  assert.equal(result.ready, false);
  assert.deepEqual(result.checks, { database: 'down', redis: 'up' });
  assert.equal('error' in result, false);
});
