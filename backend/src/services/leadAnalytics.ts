import { createLeadStatusCounts, LEAD_STATUSES, LeadStatus } from './leadWorkflow.js';

export const LEAD_ANALYTICS_PERIODS = [7, 30, 90] as const;
export type LeadAnalyticsPeriod = typeof LEAD_ANALYTICS_PERIODS[number];

type AnalyticsLead = {
  status: string;
  requestedService: string | null;
  createdAt: Date;
};

function startOfUtcDay(value: Date) {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}

export function parseLeadAnalyticsPeriod(value: unknown): LeadAnalyticsPeriod {
  const parsed = Number(value);
  return LEAD_ANALYTICS_PERIODS.includes(parsed as LeadAnalyticsPeriod)
    ? parsed as LeadAnalyticsPeriod
    : 30;
}

export function getLeadAnalyticsWindow(periodDays: LeadAnalyticsPeriod, now = new Date()) {
  const currentStart = startOfUtcDay(now);
  currentStart.setUTCDate(currentStart.getUTCDate() - periodDays + 1);
  const previousStart = new Date(currentStart);
  previousStart.setUTCDate(previousStart.getUTCDate() - periodDays);
  return { currentStart, previousStart };
}

export function buildLeadAnalytics(
  leads: AnalyticsLead[],
  periodDays: LeadAnalyticsPeriod,
  needsFollowUp: number,
  now = new Date(),
) {
  const { currentStart, previousStart } = getLeadAnalyticsWindow(periodDays, now);
  const current = leads.filter((lead) => lead.createdAt >= currentStart && lead.createdAt <= now);
  const previous = leads.filter((lead) => lead.createdAt >= previousStart && lead.createdAt < currentStart);
  const validCurrentStatuses = current
    .map((lead) => lead.status)
    .filter((status): status is LeadStatus => LEAD_STATUSES.includes(status as LeadStatus));
  const statusCounts = createLeadStatusCounts(validCurrentStatuses);

  const dailyCounts = new Map<string, number>();
  for (let offset = 0; offset < periodDays; offset += 1) {
    const date = new Date(currentStart);
    date.setUTCDate(date.getUTCDate() + offset);
    dailyCounts.set(date.toISOString().slice(0, 10), 0);
  }
  for (const lead of current) {
    const date = lead.createdAt.toISOString().slice(0, 10);
    if (dailyCounts.has(date)) dailyCounts.set(date, (dailyCounts.get(date) || 0) + 1);
  }

  const serviceCounts = new Map<string, { service: string; count: number }>();
  for (const lead of current) {
    const service = lead.requestedService?.trim().replace(/\s+/g, ' ') || 'Not specified';
    const key = service.toLocaleLowerCase();
    const existing = serviceCounts.get(key);
    if (existing) existing.count += 1;
    else serviceCounts.set(key, { service, count: 1 });
  }

  const totalLeads = current.length;
  const closedLeads = statusCounts.won + statusCounts.lost;
  const percentage = (numerator: number, denominator: number) => denominator > 0
    ? Number(((numerator / denominator) * 100).toFixed(1))
    : 0;

  return {
    periodDays,
    totalLeads,
    previousPeriodLeads: previous.length,
    growthRate: previous.length > 0
      ? Number((((totalLeads - previous.length) / previous.length) * 100).toFixed(1))
      : null,
    leadToWinRate: percentage(statusCounts.won, totalLeads),
    closedWinRate: percentage(statusCounts.won, closedLeads),
    qualificationRate: percentage(statusCounts.qualified + statusCounts.won, totalLeads),
    needsFollowUp,
    statusCounts,
    leadsPerDay: Array.from(dailyCounts, ([date, count]) => ({ date, count })),
    topServices: Array.from(serviceCounts.values())
      .sort((a, b) => b.count - a.count || a.service.localeCompare(b.service))
      .slice(0, 5)
      .map((item) => ({ ...item, percentage: percentage(item.count, totalLeads) })),
  };
}
