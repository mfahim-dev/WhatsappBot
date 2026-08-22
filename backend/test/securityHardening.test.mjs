import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequireAdmin } from '../dist/middleware/requireAdmin.js';
import { escapeCsvCell } from '../dist/routes/conversations.js';

test('administrator authorization uses the current database role', async () => {
  const guard = createRequireAdmin(async () => 'OWNER');
  const req = { user: { userId: 'former-admin', role: 'ADMIN' } };
  const error = await new Promise((resolve) => guard(req, {}, resolve));
  assert.equal(error?.statusCode, 403);
  assert.match(error?.message || '', /revoked/);
});

test('CSV export neutralizes spreadsheet formulas from WhatsApp content', () => {
  assert.equal(escapeCsvCell('=HYPERLINK("https://evil.test")'), '"\'=HYPERLINK(""https://evil.test"")"');
  assert.equal(escapeCsvCell('  @SUM(1,2)'), '"\'  @SUM(1,2)"');
  assert.equal(escapeCsvCell('ordinary text'), '"ordinary text"');
});
