import { ValidationError } from '../utils/errors.js';

export const LEAD_STATUSES = ['new', 'contacted', 'qualified', 'won', 'lost'] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export function isLeadStatus(value: unknown): value is LeadStatus {
  return typeof value === 'string' && LEAD_STATUSES.includes(value as LeadStatus);
}

export function validateLeadStatus(value: unknown): LeadStatus {
  if (!isLeadStatus(value)) {
    throw new ValidationError('Lead status must be new, contacted, qualified, won, or lost', {
      field: 'status',
    });
  }
  return value;
}

function optionalText(value: unknown, field: string, maxLength: number): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') throw new ValidationError(`${field} must be text`, { field });
  const normalized = value.trim();
  if (normalized.length > maxLength) {
    throw new ValidationError(`${field} must be ${maxLength} characters or fewer`, { field });
  }
  return normalized || null;
}

export function parseLeadUpdate(input: Record<string, unknown>) {
  const update: {
    status?: LeadStatus;
    customerName?: string | null;
    requestedService?: string | null;
    preferredTime?: string | null;
    notes?: string | null;
  } = {};

  if (input.status !== undefined) update.status = validateLeadStatus(input.status);
  update.customerName = optionalText(input.customerName, 'customerName', 120);
  update.requestedService = optionalText(input.requestedService, 'requestedService', 200);
  update.preferredTime = optionalText(input.preferredTime, 'preferredTime', 200);
  update.notes = optionalText(input.notes, 'notes', 2000);
  for (const key of Object.keys(update) as Array<keyof typeof update>) {
    if (update[key] === undefined) delete update[key];
  }
  if (Object.keys(update).length === 0) {
    throw new ValidationError('Provide at least one lead field to update');
  }
  return update;
}

export function createLeadStatusCounts(statuses: string[]) {
  const counts: Record<LeadStatus | 'total' | 'open', number> = {
    total: statuses.length,
    open: 0,
    new: 0,
    contacted: 0,
    qualified: 0,
    won: 0,
    lost: 0,
  };
  for (const status of statuses) {
    if (isLeadStatus(status)) counts[status] += 1;
    if (status !== 'won' && status !== 'lost') counts.open += 1;
  }
  return counts;
}
