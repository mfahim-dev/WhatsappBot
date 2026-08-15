import test from 'node:test';
import assert from 'node:assert/strict';
import { createLeadStatusCounts, parseLeadUpdate, validateLeadStatus } from '../dist/services/leadWorkflow.js';

test('accepts every supported lead pipeline status', () => {
  for (const status of ['new', 'contacted', 'qualified', 'won', 'lost']) {
    assert.equal(validateLeadStatus(status), status);
  }
});

test('rejects unsupported lead statuses', () => {
  assert.throws(() => validateLeadStatus('maybe'), /Lead status must be/);
});

test('normalizes editable lead details', () => {
  assert.deepEqual(parseLeadUpdate({
    status: 'qualified',
    customerName: '  Sana  ',
    requestedService: '',
    preferredTime: null,
    notes: '  Follow up Friday  ',
  }), {
    status: 'qualified',
    customerName: 'Sana',
    requestedService: null,
    preferredTime: null,
    notes: 'Follow up Friday',
  });
});

test('requires at least one lead update field', () => {
  assert.throws(() => parseLeadUpdate({}), /at least one lead field/);
});

test('calculates pipeline totals and open leads', () => {
  assert.deepEqual(createLeadStatusCounts(['new', 'new', 'contacted', 'qualified', 'won', 'lost']), {
    total: 6,
    open: 4,
    new: 2,
    contacted: 1,
    qualified: 1,
    won: 1,
    lost: 1,
  });
});
