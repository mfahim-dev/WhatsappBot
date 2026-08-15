import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import http from 'node:http';
import request from 'supertest';
import { createEventsRouter } from '../dist/routes/events.js';
import { errorHandler } from '../dist/middleware/errorHandler.js';
import { generateToken } from '../dist/middleware/auth.js';
import {
  subscribeToBusiness,
  publishBusinessEvent,
  getSubscriberCount,
  clearSubscribers,
} from '../dist/services/realtime.js';

const user = { id: 'user-1', email: 'owner@example.com' };
const authCookie = `wa_session=${generateToken({ userId: user.id, email: user.email })}`;

function appWithEvents(customPrisma) {
  const app = express();
  app.use(express.json());
  const prisma = customPrisma || {
    business: {
      findFirst: async ({ where }) => {
        if (where.id === 'business-1' && where.userId === user.id) {
          return { id: 'business-1', userId: user.id };
        }
        return null;
      },
    },
  };
  app.use('/api/events', createEventsRouter({ prisma, heartbeatIntervalMs: 50 }));
  app.use(errorHandler);
  return app;
}

test('SSE /api/events/:businessId rejects unauthenticated requests with 401', async () => {
  const app = appWithEvents();
  const res = await request(app).get('/api/events/business-1');
  assert.equal(res.status, 401);
});

test('SSE /api/events/:businessId rejects unauthorized business with 403', async () => {
  const app = appWithEvents();
  const res = await request(app)
    .get('/api/events/other-business')
    .set('Cookie', authCookie);
  assert.equal(res.status, 403);
});

test('SSE /api/events/:businessId establishes stream, sends connected event, and receives published events', async () => {
  clearSubscribers();
  const app = appWithEvents();
  const server = http.createServer(app);

  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;

  const receivedChunks = [];
  let clientReq;

  const streamPromise = new Promise((resolve, reject) => {
    clientReq = http.get(
      {
        hostname: '127.0.0.1',
        port,
        path: '/api/events/business-1',
        headers: {
          Cookie: authCookie,
        },
      },
      (res) => {
        assert.equal(res.statusCode, 200);
        assert.equal(res.headers['content-type'], 'text/event-stream');

        res.on('data', (chunk) => {
          const text = chunk.toString();
          receivedChunks.push(text);
          if (text.includes('new_message')) {
            clientReq.destroy();
            resolve();
          }
        });
        res.on('error', (err) => {
          if (err.code === 'ECONNRESET') resolve();
          else reject(err);
        });
      }
    );
    clientReq.on('error', (err) => {
      if (err.code === 'ECONNRESET') resolve();
      else reject(err);
    });
  });

  // Wait for connection to register
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(getSubscriberCount('business-1'), 1);

  // Publish event
  publishBusinessEvent({
    type: 'new_message',
    businessId: 'business-1',
    data: { conversationId: 'conv-123', content: 'Hello live inbox' },
  });

  await streamPromise;
  await new Promise((resolve) => server.close(resolve));

  const combined = receivedChunks.join('');
  assert.match(combined, /event: connected/);
  assert.match(combined, /"type":"connected"/);
  assert.match(combined, /"type":"new_message"/);
  assert.match(combined, /Hello live inbox/);
});

test('realtime service supports subscription lifecycle and clears on disconnect', () => {
  clearSubscribers();
  const writes = [];
  const fakeRes = {
    write: (data) => writes.push(data),
  };

  const unsubscribe = subscribeToBusiness('biz-test', fakeRes);
  assert.equal(getSubscriberCount('biz-test'), 1);

  publishBusinessEvent({
    type: 'new_lead',
    businessId: 'biz-test',
    data: { conversationId: 'conv-1' },
  });

  assert.ok(writes.some((w) => w.includes('new_lead')));

  unsubscribe();
  assert.equal(getSubscriberCount('biz-test'), 0);

  writes.length = 0;
  publishBusinessEvent({
    type: 'new_lead',
    businessId: 'biz-test',
    data: { conversationId: 'conv-2' },
  });
  assert.equal(writes.length, 0);
});
