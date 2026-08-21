import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLeadAnalytics, getLeadAnalyticsWindow, parseLeadAnalyticsPeriod } from '../dist/services/leadAnalytics.js';

const now = new Date('2026-08-21T12:00:00.000Z');

test('lead analytics calculates trends, conversion, services, and follow-up work', () => {
  const leads = [
    { status: 'new', requestedService: 'Hydrafacial', createdAt: new Date('2026-08-21T08:00:00.000Z') },
    { status: 'qualified', requestedService: 'hydrafacial', createdAt: new Date('2026-08-20T08:00:00.000Z') },
    { status: 'won', requestedService: 'Laser Hair Removal', createdAt: new Date('2026-08-19T08:00:00.000Z') },
    { status: 'lost', requestedService: null, createdAt: new Date('2026-08-18T08:00:00.000Z') },
    { status: 'contacted', requestedService: 'Consultation', createdAt: new Date('2026-08-13T08:00:00.000Z') },
  ];

  const analytics = buildLeadAnalytics(leads, 7, 3, now);
  assert.equal(analytics.totalLeads, 4);
  assert.equal(analytics.previousPeriodLeads, 1);
  assert.equal(analytics.growthRate, 300);
  assert.equal(analytics.leadToWinRate, 25);
  assert.equal(analytics.closedWinRate, 50);
  assert.equal(analytics.qualificationRate, 50);
  assert.equal(analytics.needsFollowUp, 3);
  assert.equal(analytics.leadsPerDay.length, 7);
  assert.deepEqual(analytics.topServices[0], { service: 'Hydrafacial', count: 2, percentage: 50 });
});

test('lead analytics uses safe defaults for empty data and unsupported periods', () => {
  assert.equal(parseLeadAnalyticsPeriod('14'), 30);
  assert.equal(parseLeadAnalyticsPeriod('90'), 90);
  const analytics = buildLeadAnalytics([], 30, 0, now);
  assert.equal(analytics.totalLeads, 0);
  assert.equal(analytics.growthRate, null);
  assert.equal(analytics.leadToWinRate, 0);
  assert.equal(analytics.topServices.length, 0);
  assert.equal(analytics.leadsPerDay.length, 30);
  assert.equal(getLeadAnalyticsWindow(7, now).currentStart.toISOString(), '2026-08-15T00:00:00.000Z');
});
