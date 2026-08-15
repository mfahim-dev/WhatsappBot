import test from 'node:test';
import assert from 'node:assert/strict';
import { getStatusFailureReason, shouldApplyMessageStatus } from '../dist/services/messageStatus.js';

test('advances WhatsApp delivery status without regressing read receipts', () => {
  assert.equal(shouldApplyMessageStatus('sent', 'delivered'), true);
  assert.equal(shouldApplyMessageStatus('delivered', 'read'), true);
  assert.equal(shouldApplyMessageStatus('read', 'delivered'), false);
  assert.equal(shouldApplyMessageStatus('read', 'failed'), false);
});

test('rejects unknown delivery statuses', () => {
  assert.equal(shouldApplyMessageStatus('sent', 'mystery'), false);
});

test('extracts a safe WhatsApp failure reason', () => {
  assert.equal(getStatusFailureReason({ errors: [{ title: 'Recipient unavailable' }] }), 'Recipient unavailable');
  assert.equal(getStatusFailureReason({}), null);
});
