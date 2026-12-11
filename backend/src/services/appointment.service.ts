import { prisma as defaultPrisma } from '../config/database.js';
import {
  AuthorizationError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../utils/errors.js';
import { publishBusinessEvent as defaultPublishBusinessEvent } from './realtime.js';
import {
  bullReminderScheduler,
  ReminderScheduler,
} from '../workers/automationWorker.js';

export type WeekdayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export type AppointmentStatus = 'pending' | 'confirmed' | 'completed' | 'cancelled' | 'no_show';
export type ReminderType = 'confirmation' | 'reminder_24h' | 'reminder_2h' | 'followup';

export interface DaySchedule {
  enabled: boolean;
  start: string;
  end: string;
}

export interface AppointmentConfig {
  enabled: boolean
  slotDurationMinutes: number
  bufferMinutes: number
  maxAdvanceDays: number
  workingHours: Record<WeekdayKey, DaySchedule>
  reminder24hEnabled: boolean
  reminder2hEnabled: boolean
  followUpEnabled: boolean
  followUpDelayHours: number
  leadFollowUp24hEnabled: boolean
  reminderTemplateName: string
  followUpTemplateName: string
  confirmationMessage: string
}

export interface AppointmentSlot {
  start: string;
  end: string;
  label: string;
  date: string;
  available: boolean;
}

export const VALID_APPOINTMENT_STATUSES: AppointmentStatus[] = [
  'pending',
  'confirmed',
  'completed',
  'cancelled',
  'no_show',
];

const WEEKDAY_KEYS: WeekdayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export const DEFAULT_APPOINTMENT_CONFIG: AppointmentConfig = {
  enabled: true,
  slotDurationMinutes: 30,
  bufferMinutes: 15,
  maxAdvanceDays: 14,
  workingHours: {
    mon: { enabled: true, start: '10:00', end: '19:00' },
    tue: { enabled: true, start: '10:00', end: '19:00' },
    wed: { enabled: true, start: '10:00', end: '19:00' },
    thu: { enabled: true, start: '10:00', end: '19:00' },
    fri: { enabled: true, start: '10:00', end: '19:00' },
    sat: { enabled: true, start: '11:00', end: '17:00' },
    sun: { enabled: false, start: '11:00', end: '17:00' },
  },
  reminder24hEnabled: true,
  reminder2hEnabled: true,
  followUpEnabled: true,
  followUpDelayHours: 24,
  leadFollowUp24hEnabled: true,
  reminderTemplateName: '',
  followUpTemplateName: '',
  confirmationMessage: '',
};

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

function isValidTimeZone(tz: string): boolean {
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function normalizeTimezone(tz?: string | null): string {
  const candidate = (tz || '').trim();
  if (candidate && isValidTimeZone(candidate)) return candidate;
  return 'Asia/Karachi';
}

export function normalizeAppointmentConfig(raw: unknown): AppointmentConfig {
  const input = raw && typeof raw === 'object' ? (raw as Record<string, any>) : {};
  const workingHours = { ...DEFAULT_APPOINTMENT_CONFIG.workingHours };

  if (input.workingHours && typeof input.workingHours === 'object') {
    for (const day of ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as WeekdayKey[]) {
      const candidate = input.workingHours[day];
      if (candidate && typeof candidate === 'object') {
        const start = typeof candidate.start === 'string' && TIME_PATTERN.test(candidate.start)
          ? candidate.start
          : workingHours[day].start;
        const end = typeof candidate.end === 'string' && TIME_PATTERN.test(candidate.end)
          ? candidate.end
          : workingHours[day].end;
        workingHours[day] = {
          enabled: typeof candidate.enabled === 'boolean' ? candidate.enabled : workingHours[day].enabled,
          start,
          end,
        };
      }
    }
  }

  const slotDuration = Number(input.slotDurationMinutes);
  const buffer = Number(input.bufferMinutes);
  const maxAdvance = Number(input.maxAdvanceDays);
  const followUpDelay = Number(input.followUpDelayHours);

  return {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : DEFAULT_APPOINTMENT_CONFIG.enabled,
    slotDurationMinutes:
      Number.isFinite(slotDuration) && slotDuration >= 10 && slotDuration <= 240
        ? Math.round(slotDuration)
        : DEFAULT_APPOINTMENT_CONFIG.slotDurationMinutes,
    bufferMinutes:
      Number.isFinite(buffer) && buffer >= 0 && buffer <= 120
        ? Math.round(buffer)
        : DEFAULT_APPOINTMENT_CONFIG.bufferMinutes,
    maxAdvanceDays:
      Number.isFinite(maxAdvance) && maxAdvance >= 1 && maxAdvance <= 90
        ? Math.round(maxAdvance)
        : DEFAULT_APPOINTMENT_CONFIG.maxAdvanceDays,
    workingHours,
    reminder24hEnabled:
      typeof input.reminder24hEnabled === 'boolean'
        ? input.reminder24hEnabled
        : DEFAULT_APPOINTMENT_CONFIG.reminder24hEnabled,
    reminder2hEnabled:
      typeof input.reminder2hEnabled === 'boolean'
        ? input.reminder2hEnabled
        : DEFAULT_APPOINTMENT_CONFIG.reminder2hEnabled,
    followUpEnabled:
      typeof input.followUpEnabled === 'boolean'
        ? input.followUpEnabled
        : DEFAULT_APPOINTMENT_CONFIG.followUpEnabled,
    followUpDelayHours:
      Number.isFinite(followUpDelay) && followUpDelay >= 1 && followUpDelay <= 168
        ? Math.round(followUpDelay)
        : DEFAULT_APPOINTMENT_CONFIG.followUpDelayHours,
    leadFollowUp24hEnabled:
      typeof input.leadFollowUp24hEnabled === 'boolean'
        ? input.leadFollowUp24hEnabled
        : DEFAULT_APPOINTMENT_CONFIG.leadFollowUp24hEnabled,
    reminderTemplateName:
      typeof input.reminderTemplateName === 'string'
        ? input.reminderTemplateName.trim().slice(0, 100)
        : '',
    followUpTemplateName:
      typeof input.followUpTemplateName === 'string'
        ? input.followUpTemplateName.trim().slice(0, 100)
        : '',
    confirmationMessage:
      typeof input.confirmationMessage === 'string'
        ? input.confirmationMessage.trim().slice(0, 500)
        : '',
  };
}

/**
 * Computes the UTC Date corresponding to a local calendar date (YYYY-MM-DD) and HH:mm in a target IANA timezone.
 */
export function zonedDateTimeToUtc(dateStr: string, timeStr: string, timezone: string): Date {
  const [year, month, day] = dateStr.split('-').map(Number);
  const [hour, minute] = timeStr.split(':').map(Number);

  // Start with a UTC guess matching those wall-clock digits, then adjust by the timezone offset at that instant.
  const utcGuess = new Date(Date.UTC(year, month - 1, day, hour, minute, 0, 0));
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(utcGuess);

  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value || '0');
  const zonedAsUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour') === 24 ? 0 : get('hour'),
    get('minute'),
    get('second')
  );
  const offsetMs = zonedAsUtc - utcGuess.getTime();
  return new Date(utcGuess.getTime() - offsetMs);
}

export function getLocalDateString(date: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
}

export function formatSlotLabel(date: Date, timezone: string): string {
  const tz = normalizeTimezone(timezone);
  const dayPart = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(date);
  const timePart = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
  return `${dayPart} · ${timePart}`;
}

function addDaysToDateString(dateStr: string, daysToAdd: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + daysToAdd));
  return dt.toISOString().slice(0, 10);
}

function weekdayKeyForDateString(dateStr: string): WeekdayKey {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return WEEKDAY_KEYS[dt.getUTCDay()];
}

function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function formatMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function generateAvailableSlots(params: {
  config: AppointmentConfig;
  timezone: string;
  startDate?: string;
  days?: number;
  bookedRanges?: Array<{ slotStart: Date; slotEnd: Date }>;
  now?: Date;
  minLeadMinutes?: number;
}): AppointmentSlot[] {
  const tz = normalizeTimezone(params.timezone);
  const now = params.now || new Date();
  const minStartMs = now.getTime() + (params.minLeadMinutes ?? 15) * 60_000;
  const startDate = params.startDate && /^\d{4}-\d{2}-\d{2}$/.test(params.startDate)
    ? params.startDate
    : getLocalDateString(now, tz);
  const days = Math.min(Math.max(1, params.days ?? 7), params.config.maxAdvanceDays);
  const booked = params.bookedRanges || [];
  const duration = params.config.slotDurationMinutes;
  const step = duration + params.config.bufferMinutes;
  const bufferMs = params.config.bufferMinutes * 60_000;

  const slots: AppointmentSlot[] = [];

  for (let offset = 0; offset < days; offset++) {
    const dateStr = addDaysToDateString(startDate, offset);
    const weekday = weekdayKeyForDateString(dateStr);
    const schedule = params.config.workingHours[weekday];
    if (!schedule?.enabled) continue;

    const startMin = parseMinutes(schedule.start);
    const endMin = parseMinutes(schedule.end);
    if (endMin <= startMin) continue;

    for (let cursor = startMin; cursor + duration <= endMin; cursor += step) {
      const slotStart = zonedDateTimeToUtc(dateStr, formatMinutes(cursor), tz);
      const slotEnd = new Date(slotStart.getTime() + duration * 60_000);
      if (slotStart.getTime() < minStartMs) continue;

      const overlaps = booked.some((existing) => {
        const existingStart = existing.slotStart.getTime() - bufferMs;
        const existingEnd = existing.slotEnd.getTime() + bufferMs;
        return slotStart.getTime() < existingEnd && slotEnd.getTime() > existingStart;
      });

      slots.push({
        start: slotStart.toISOString(),
        end: slotEnd.toISOString(),
        label: formatSlotLabel(slotStart, tz),
        date: dateStr,
        available: !overlaps,
      });
    }
  }

  return slots;
}

export function buildReminderMessage(
  type: ReminderType,
  params: {
    businessName: string;
    customerName: string;
    serviceName?: string | null;
    slotLabel: string;
    language: string;
    address?: string | null;
    customNote?: string | null;
  }
): string {
  const service = params.serviceName?.trim() || 'appointment';
  const addressPart = params.address?.trim() ? ` (${params.address.trim()})` : '';
  const lang = params.language === 'urdu' || params.language === 'roman_urdu' ? params.language : 'english';

  if (lang === 'urdu') {
    if (type === 'confirmation') {
      return `سلام ${params.customerName}، ${params.businessName} میں آپ کی ${service} اپائنٹمنٹ ${params.slotLabel} کے لیے بک ہو گئی ہے${addressPart}۔ تصدیق کے لیے CONFIRM یا منسوخی کے لیے CANCEL لکھیں۔`;
    }
    if (type === 'reminder_24h') {
      return `یاددہانی: ${params.customerName}، کل ${params.slotLabel} کو ${params.businessName} میں آپ کی ${service} اپائنٹمنٹ ہے${addressPart}۔ تصدیق کے لیے CONFIRM یا منسوخی کے لیے CANCEL لکھیں۔`;
    }
    if (type === 'reminder_2h') {
      return `یاددہانی: ${params.customerName}، آپ کی ${service} اپائنٹمنٹ تقریباً 2 گھنٹے بعد (${params.slotLabel}) ${params.businessName} میں ہے۔ ہم آپ کے منتظر ہیں۔`;
    }
    return `شکریہ ${params.customerName}! ${params.businessName} تشریف لانے کا شکریہ۔ امید ہے آپ کا تجربہ اچھا رہا ہوگا۔ اگر مزید مدد یا نئی اپائنٹمنٹ چاہیے تو ہمیں پیغام بھیجیں۔`;
  }

  if (lang === 'roman_urdu') {
    if (type === 'confirmation') {
      return `Assalam-o-Alaikum ${params.customerName}, ${params.businessName} mein aapki ${service} appointment ${params.slotLabel} ke liye schedule ho gayi hai${addressPart}. Confirm karne ke liye CONFIRM ya cancel karne ke liye CANCEL reply karein.`;
    }
    if (type === 'reminder_24h') {
      return `Reminder: ${params.customerName}, kal ${params.slotLabel} par ${params.businessName} mein aapki ${service} appointment hai${addressPart}. Confirm karne ke liye CONFIRM ya cancel karne ke liye CANCEL reply karein.`;
    }
    if (type === 'reminder_2h') {
      return `Reminder: ${params.customerName}, aapki ${service} appointment 2 ghante baad (${params.slotLabel}) ${params.businessName} mein hai${addressPart}. Koi masla ho to batayein.`;
    }
    return `Shukriya ${params.customerName}! ${params.businessName} visit karne ka bohot shukriya. Umeed hai aapka experience acha raha. Agli appointment ya kisi sawal ke liye humein yahin message karein.`;
  }

  if (type === 'confirmation') {
    const extra = params.customNote?.trim() ? ` ${params.customNote.trim()}` : '';
    return `Hi ${params.customerName}, your ${service} appointment at ${params.businessName} is scheduled for ${params.slotLabel}${addressPart}.${extra} Reply CONFIRM to confirm or CANCEL to cancel.`;
  }
  if (type === 'reminder_24h') {
    return `Reminder: Hi ${params.customerName}, you have a ${service} appointment at ${params.businessName} tomorrow (${params.slotLabel})${addressPart}. Reply CONFIRM to confirm or CANCEL to cancel.`;
  }
  if (type === 'reminder_2h') {
    return `Reminder: Hi ${params.customerName}, your ${service} appointment at ${params.businessName} starts in about 2 hours (${params.slotLabel})${addressPart}. Reply CANCEL if you cannot make it.`;
  }
  return `Thank you for visiting ${params.businessName}, ${params.customerName}! We hope your ${service} went well. Reply here anytime if you have questions or would like to book your next visit.`;
}

const CONFIRM_REPLY_PATTERN = /^(?:confirm(?:ed)?|yes|yep|yeah|ok|okay|done|haan|han|ji|jee|ji haan|confirm hai|جی|ہاں|کنفرم)[\s!.?]*$/iu;
const CANCEL_REPLY_PATTERN = /^(?:cancel(?:led|ed)?|no|nope|mansookh|cancel kar(?: dein| do)?|nahi aa sakt[ai]|کینسل|منسوخ)[\s!.?]*$/iu;

export function detectAppointmentReplyAction(text: string): 'confirm' | 'cancel' | null {
  const cleaned = (text || '').trim();
  if (!cleaned || cleaned.length > 60) return null;
  if (CONFIRM_REPLY_PATTERN.test(cleaned)) return 'confirm';
  if (CANCEL_REPLY_PATTERN.test(cleaned)) return 'cancel';
  return null;
}

function localizedReplyConfirmation(
  action: 'confirm' | 'cancel',
  language: string,
  businessName: string,
  slotLabel: string
): string {
  if (language === 'urdu') {
    return action === 'confirm'
      ? `شکریہ! ${businessName} میں ${slotLabel} کی آپ کی اپائنٹمنٹ کنفرم ہو گئی ہے۔`
      : `آپ کی ${slotLabel} کی اپائنٹمنٹ منسوخ کر دی گئی ہے۔ نیا وقت لینے کے لیے ہمیں پیغام بھیجیں۔`;
  }
  if (language === 'roman_urdu') {
    return action === 'confirm'
      ? `Shukriya! ${businessName} mein ${slotLabel} ki aapki appointment confirm ho gayi hai.`
      : `Aapki ${slotLabel} ki appointment cancel kar di gayi hai. Naya slot book karne ke liye yahin message karein.`;
  }
  return action === 'confirm'
    ? `Thank you! Your appointment at ${businessName} for ${slotLabel} is confirmed.`
    : `Your appointment for ${slotLabel} at ${businessName} has been cancelled. Reply anytime if you would like to book a new slot.`;
}

export interface AppointmentServiceDependencies {
  prisma?: typeof defaultPrisma;
  scheduler?: ReminderScheduler;
  publishBusinessEvent?: typeof defaultPublishBusinessEvent;
}

export class AppointmentService {
  private prisma: typeof defaultPrisma;
  private scheduler: ReminderScheduler;
  private publishBusinessEvent: typeof defaultPublishBusinessEvent;

  constructor(deps: AppointmentServiceDependencies = {}) {
    this.prisma = deps.prisma || defaultPrisma;
    this.scheduler = deps.scheduler || bullReminderScheduler;
    this.publishBusinessEvent = deps.publishBusinessEvent || defaultPublishBusinessEvent;
  }

  private async requireOwnedBusiness(businessId: string, userId?: string) {
    const business = await this.prisma.business.findUnique({ where: { id: businessId } });
    if (!business) throw new NotFoundError('Business');
    if (userId && business.userId !== userId) throw new AuthorizationError();
    return business;
  }

  async getSettings(businessId: string, userId: string) {
    const business = await this.requireOwnedBusiness(businessId, userId);
    return {
      workflowMode: business.workflowMode || 'general',
      timezone: normalizeTimezone(business.timezone),
      appointmentConfig: normalizeAppointmentConfig(business.appointmentConfig),
    };
  }

  async updateSettings(
    businessId: string,
    userId: string,
    input: {
      workflowMode?: string;
      timezone?: string;
      appointmentConfig?: Partial<AppointmentConfig>;
    }
  ) {
    const business = await this.requireOwnedBusiness(businessId, userId);
    const currentConfig = normalizeAppointmentConfig(business.appointmentConfig);
    const nextConfig = input.appointmentConfig
      ? normalizeAppointmentConfig({
          ...currentConfig,
          ...input.appointmentConfig,
          workingHours: {
            ...currentConfig.workingHours,
            ...(input.appointmentConfig.workingHours || {}),
          },
        })
      : currentConfig;

    const workflowMode =
      input.workflowMode && ['general', 'appointments', 'cod_confirmation'].includes(input.workflowMode)
        ? input.workflowMode
        : business.workflowMode;
    const timezone = input.timezone ? normalizeTimezone(input.timezone) : normalizeTimezone(business.timezone);

    const updated = await this.prisma.business.update({
      where: { id: business.id },
      data: {
        workflowMode,
        timezone,
        appointmentConfig: nextConfig as any,
      },
    });

    return {
      workflowMode: updated.workflowMode,
      timezone: updated.timezone,
      appointmentConfig: normalizeAppointmentConfig(updated.appointmentConfig),
    };
  }

  async getAvailableSlots(
    businessId: string,
    userId: string | null,
    options: { date?: string; days?: number; includeBooked?: boolean } = {}
  ): Promise<AppointmentSlot[]> {
    const business = await this.requireOwnedBusiness(businessId, userId || undefined);
    const config = normalizeAppointmentConfig(business.appointmentConfig);
    const timezone = normalizeTimezone(business.timezone);

    const now = new Date();
    const days = Math.min(Math.max(1, options.days ?? 7), config.maxAdvanceDays);
    const rangeEnd = new Date(now.getTime() + (days + 2) * 24 * 60 * 60 * 1000);

    const booked = await this.prisma.appointment.findMany({
      where: {
        businessId: business.id,
        status: { in: ['pending', 'confirmed'] },
        slotEnd: { gte: now },
        slotStart: { lte: rangeEnd },
      },
      select: { slotStart: true, slotEnd: true },
    });

    const slots = generateAvailableSlots({
      config,
      timezone,
      startDate: options.date,
      days,
      bookedRanges: booked,
      now,
    });

    return options.includeBooked ? slots : slots.filter((slot) => slot.available);
  }

  async getUpcomingSlotsSummary(businessId: string, limit = 6): Promise<AppointmentSlot[]> {
    try {
      const slots = await this.getAvailableSlots(businessId, null, { days: 5 });
      return slots.slice(0, limit);
    } catch {
      return [];
    }
  }

  async listAppointments(
    businessId: string,
    userId: string,
    filters: { status?: string; upcomingOnly?: boolean; search?: string } = {}
  ) {
    await this.requireOwnedBusiness(businessId, userId);

    const where: Record<string, any> = { businessId };
    if (filters.status && filters.status !== 'all') {
      where.status = filters.status;
    }
    if (filters.upcomingOnly) {
      where.slotStart = { gte: new Date() };
    }
    if (filters.search?.trim()) {
      const q = filters.search.trim();
      where.OR = [
        { customerName: { contains: q, mode: 'insensitive' } },
        { customerPhone: { contains: q, mode: 'insensitive' } },
        { serviceName: { contains: q, mode: 'insensitive' } },
      ];
    }

    const appointments = await this.prisma.appointment.findMany({
      where,
      include: {
        reminders: {
          orderBy: { scheduledFor: 'asc' },
        },
      },
      orderBy: { slotStart: 'asc' },
      take: 100,
    });

    return appointments;
  }

  async getStats(businessId: string, userId: string) {
    await this.requireOwnedBusiness(businessId, userId);
    const now = new Date();

    const [appointments, scheduledReminders, sentReminders] = await Promise.all([
      this.prisma.appointment.findMany({
        where: { businessId },
        select: { status: true, slotStart: true },
      }),
      this.prisma.scheduledReminder.count({
        where: { businessId, status: 'scheduled' },
      }),
      this.prisma.scheduledReminder.count({
        where: { businessId, status: 'sent' },
      }),
    ]);

    const counts = {
      total: appointments.length,
      upcoming: 0,
      pending: 0,
      confirmed: 0,
      completed: 0,
      cancelled: 0,
      noShow: 0,
      remindersScheduled: scheduledReminders,
      remindersSent: sentReminders,
    };

    for (const appt of appointments) {
      if (appt.status === 'pending') counts.pending += 1;
      else if (appt.status === 'confirmed') counts.confirmed += 1;
      else if (appt.status === 'completed') counts.completed += 1;
      else if (appt.status === 'cancelled') counts.cancelled += 1;
      else if (appt.status === 'no_show') counts.noShow += 1;

      if (
        (appt.status === 'pending' || appt.status === 'confirmed') &&
        appt.slotStart.getTime() >= now.getTime()
      ) {
        counts.upcoming += 1;
      }
    }

    return counts;
  }

  private async ensureNoSlotConflict(
    businessId: string,
    slotStart: Date,
    slotEnd: Date,
    bufferMinutes: number,
    excludeAppointmentId?: string
  ) {
    const bufferMs = bufferMinutes * 60_000;
    const windowStart = new Date(slotStart.getTime() - bufferMs);
    const windowEnd = new Date(slotEnd.getTime() + bufferMs);

    const conflict = await this.prisma.appointment.findFirst({
      where: {
        businessId,
        id: excludeAppointmentId ? { not: excludeAppointmentId } : undefined,
        status: { in: ['pending', 'confirmed'] },
        slotStart: { lt: windowEnd },
        slotEnd: { gt: windowStart },
      },
      select: { id: true, customerName: true, slotStart: true },
    });

    if (conflict) {
      throw new ConflictError('This appointment slot overlaps with an existing booking');
    }
  }

  private async cancelAppointmentReminders(appointmentId: string, reason: string) {
    const pending = await this.prisma.scheduledReminder.findMany({
      where: {
        appointmentId,
        status: { in: ['scheduled', 'processing'] },
      },
    });

    for (const reminder of pending) {
      if (reminder.bullJobId) {
        await this.scheduler.remove(reminder.bullJobId).catch(() => undefined);
      }
    }

    if (pending.length > 0) {
      await this.prisma.scheduledReminder.updateMany({
        where: {
          appointmentId,
          status: { in: ['scheduled', 'processing'] },
        },
        data: { status: 'cancelled', error: reason },
      });
    }
  }

  private async scheduleRemindersForAppointment(
    business: {
      id: string;
      name: string;
      language: string;
      address: string | null;
      timezone?: string | null;
      appointmentConfig?: unknown;
    },
    appointment: {
      id: string;
      conversationId: string | null;
      customerName: string;
      customerPhone: string;
      serviceName: string | null;
      slotStart: Date;
      slotEnd: Date;
    },
    options: { sendConfirmationNow?: boolean; now?: Date } = {}
  ) {
    const config = normalizeAppointmentConfig(business.appointmentConfig);
    const timezone = normalizeTimezone(business.timezone);
    const slotLabel = formatSlotLabel(appointment.slotStart, timezone);
    const now = options.now || new Date();

    const jobsToCreate: Array<{
      type: ReminderType;
      scheduledFor: Date;
      templateName: string;
    }> = [];

    if (options.sendConfirmationNow) {
      jobsToCreate.push({
        type: 'confirmation',
        scheduledFor: now,
        templateName: '',
      });
    }

    const twentyFourHoursBefore = new Date(appointment.slotStart.getTime() - 24 * 60 * 60 * 1000);
    if (config.reminder24hEnabled && twentyFourHoursBefore.getTime() > now.getTime() + 60_000) {
      jobsToCreate.push({
        type: 'reminder_24h',
        scheduledFor: twentyFourHoursBefore,
        templateName: config.reminderTemplateName,
      });
    }

    const twoHoursBefore = new Date(appointment.slotStart.getTime() - 2 * 60 * 60 * 1000);
    if (config.reminder2hEnabled && twoHoursBefore.getTime() > now.getTime() + 60_000) {
      jobsToCreate.push({
        type: 'reminder_2h',
        scheduledFor: twoHoursBefore,
        templateName: config.reminderTemplateName,
      });
    }

    if (config.followUpEnabled) {
      const followUpAt = new Date(
        appointment.slotEnd.getTime() + config.followUpDelayHours * 60 * 60 * 1000
      );
      if (followUpAt.getTime() > now.getTime()) {
        jobsToCreate.push({
          type: 'followup',
          scheduledFor: followUpAt,
          templateName: config.followUpTemplateName,
        });
      }
    }

    const createdReminders = [];
    for (const item of jobsToCreate) {
      const content = buildReminderMessage(item.type, {
        businessName: business.name,
        customerName: appointment.customerName,
        serviceName: appointment.serviceName,
        slotLabel,
        language: business.language,
        address: business.address,
        customNote: config.confirmationMessage,
      });

      const channel = item.templateName ? 'whatsapp_template' : 'whatsapp_text';
      const reminder = await this.prisma.scheduledReminder.create({
        data: {
          businessId: business.id,
          appointmentId: appointment.id,
          conversationId: appointment.conversationId,
          customerPhone: appointment.customerPhone,
          type: item.type,
          channel,
          templateName: item.templateName || null,
          messageContent: content,
          scheduledFor: item.scheduledFor,
          status: 'scheduled',
        },
      });

      const delayMs = Math.max(0, item.scheduledFor.getTime() - now.getTime());
      const bullJobId = await this.scheduler.enqueue(reminder.id, delayMs);
      const updated = await this.prisma.scheduledReminder.update({
        where: { id: reminder.id },
        data: { bullJobId },
      });
      createdReminders.push(updated);
    }

    return createdReminders;
  }

  async createAppointment(
    businessId: string,
    userId: string | null,
    input: {
      customerName: string;
      customerPhone: string;
      serviceName?: string;
      slotStart: string | Date;
      slotEnd?: string | Date;
      notes?: string;
      source?: string;
      conversationId?: string;
      leadId?: string;
      sendConfirmationNow?: boolean;
    }
  ) {
    const business = await this.requireOwnedBusiness(businessId, userId || undefined);
    const config = normalizeAppointmentConfig(business.appointmentConfig);

    const customerName = String(input.customerName || '').trim();
    const rawPhone = String(input.customerPhone || '').trim();
    const customerPhone = rawPhone === 'simulator-customer' ? rawPhone : rawPhone.replace(/[^\d]/g, '');

    if (customerName.length < 2 || customerName.length > 120) {
      throw new ValidationError('Customer name must be between 2 and 120 characters', {
        field: 'customerName',
      });
    }
    if (customerPhone !== 'simulator-customer' && !/^\d{7,20}$/.test(customerPhone)) {
      throw new ValidationError('Enter a valid WhatsApp phone number with country code (e.g. 923001234567)', {
        field: 'customerPhone',
      });
    }

    const slotStart = new Date(input.slotStart);
    if (Number.isNaN(slotStart.getTime())) {
      throw new ValidationError('Valid appointment start time is required', { field: 'slotStart' });
    }
    const slotEnd = input.slotEnd
      ? new Date(input.slotEnd)
      : new Date(slotStart.getTime() + config.slotDurationMinutes * 60_000);
    if (Number.isNaN(slotEnd.getTime()) || slotEnd.getTime() <= slotStart.getTime()) {
      throw new ValidationError('Appointment end time must be after start time', { field: 'slotEnd' });
    }

    await this.ensureNoSlotConflict(business.id, slotStart, slotEnd, config.bufferMinutes);

    const source =
      input.source && ['dashboard', 'whatsapp', 'simulator'].includes(input.source)
        ? input.source
        : 'dashboard';

    const appointment = await this.prisma.appointment.create({
      data: {
        businessId: business.id,
        conversationId: input.conversationId || null,
        leadId: input.leadId || null,
        customerName,
        customerPhone,
        serviceName: input.serviceName?.trim().slice(0, 140) || null,
        slotStart,
        slotEnd,
        status: 'pending',
        source,
        notes: input.notes?.trim().slice(0, 1000) || null,
      },
    });

    const reminders = await this.scheduleRemindersForAppointment(business, appointment, {
      sendConfirmationNow: Boolean(input.sendConfirmationNow),
    });

    await this.cancelSilentLeadFollowUps(business.id, customerPhone, 'Customer booked an appointment').catch(
      () => undefined
    );

    this.publishBusinessEvent({
      type: 'appointment.updated',
      businessId: business.id,
      data: { appointmentId: appointment.id },
    });

    return { ...appointment, reminders };
  }

  /**
   * Schedules a single 24-hour WhatsApp follow-up nudge for a silent lead who asked about
   * pricing/booking but has not yet booked a slot.
   */
  async scheduleSilentLeadFollowUp(
    business: {
      id: string;
      name: string;
      language: string;
      workflowMode?: string | null;
      appointmentConfig?: unknown;
    },
    params: {
      leadId: string;
      conversationId: string;
      customerPhone: string;
      customerName?: string | null;
      delayHours?: number;
      now?: Date;
    }
  ) {
    const config = normalizeAppointmentConfig(business.appointmentConfig);
    if (!config.leadFollowUp24hEnabled) return null;

    // Avoid duplicate scheduled 24h follow-ups for the same lead/phone
    const existing = await this.prisma.scheduledReminder.findFirst({
      where: {
        businessId: business.id,
        customerPhone: params.customerPhone,
        type: 'lead_followup_24h',
        status: 'scheduled',
      },
    });
    if (existing) return existing;

    const now = params.now || new Date();
    const delayMs = (params.delayHours ?? 23) * 60 * 60 * 1000; // 23h stays inside Meta 24h window when possible
    const scheduledFor = new Date(now.getTime() + delayMs);
    const name = params.customerName?.trim() || 'there';

    const messageContent =
      business.language === 'urdu'
        ? `سلام ${name}، ${business.name} کی طرف سے یاددہانی: کیا آپ اپنی اپائنٹمنٹ یا سروس کے بارے میں مزید معلومات چاہتے ہیں؟ ہم مدد کے لیے حاضر ہیں۔`
        : business.language === 'roman_urdu'
          ? `Assalam-o-Alaikum ${name}, ${business.name} ki taraf se quick follow-up: kya aap apni appointment slot ya service details confirm karna chahenge? Reply karein, hum available hain.`
          : `Hi ${name}, just checking in from ${business.name} — would you like us to reserve an appointment slot or answer any questions about our services?`;

    const channel = config.followUpTemplateName ? 'whatsapp_template' : 'whatsapp_text';
    const reminder = await this.prisma.scheduledReminder.create({
      data: {
        businessId: business.id,
        leadId: params.leadId,
        conversationId: params.conversationId,
        customerPhone: params.customerPhone,
        type: 'lead_followup_24h',
        channel,
        templateName: config.followUpTemplateName || null,
        messageContent,
        scheduledFor,
        status: 'scheduled',
      },
    });

    const bullJobId = await this.scheduler.enqueue(reminder.id, delayMs);
    const updated = await this.prisma.scheduledReminder.update({
      where: { id: reminder.id },
      data: { bullJobId },
    });

    this.publishBusinessEvent({
      type: 'reminder.updated',
      businessId: business.id,
      data: { reminderId: updated.id, status: 'scheduled' },
    });

    return updated;
  }

  async cancelSilentLeadFollowUps(businessId: string, customerPhone: string, reason: string) {
    const pending = await this.prisma.scheduledReminder.findMany({
      where: {
        businessId,
        customerPhone,
        type: 'lead_followup_24h',
        status: 'scheduled',
      },
    });

    for (const rem of pending) {
      if (rem.bullJobId) await this.scheduler.remove(rem.bullJobId).catch(() => undefined);
    }

    if (pending.length > 0) {
      await this.prisma.scheduledReminder.updateMany({
        where: { id: { in: pending.map((r) => r.id) } },
        data: { status: 'cancelled', error: reason },
      });
    }
  }

  async updateAppointmentStatus(
    businessId: string,
    userId: string,
    appointmentId: string,
    input: { status: string; cancelReason?: string; notes?: string }
  ) {
    await this.requireOwnedBusiness(businessId, userId);

    if (!VALID_APPOINTMENT_STATUSES.includes(input.status as AppointmentStatus)) {
      throw new ValidationError(`Status must be one of: ${VALID_APPOINTMENT_STATUSES.join(', ')}`, {
        field: 'status',
      });
    }

    const existing = await this.prisma.appointment.findFirst({
      where: { id: appointmentId, businessId },
    });
    if (!existing) throw new NotFoundError('Appointment');

    const now = new Date();
    const data: Record<string, any> = {
      status: input.status,
      notes: input.notes !== undefined ? input.notes.trim().slice(0, 1000) || null : existing.notes,
    };

    if (input.status === 'confirmed' && !existing.confirmedAt) {
      data.confirmedAt = now;
    }
    if (input.status === 'cancelled') {
      data.cancelledAt = now;
      data.cancelReason = input.cancelReason?.trim().slice(0, 300) || null;
      await this.cancelAppointmentReminders(existing.id, 'Appointment cancelled');
    } else if (input.status === 'no_show') {
      await this.cancelAppointmentReminders(existing.id, 'Customer marked no-show');
    } else if (input.status === 'completed') {
      // Cancel only pre-visit reminders; keep post-visit follow-up active
      const preVisit = await this.prisma.scheduledReminder.findMany({
        where: {
          appointmentId: existing.id,
          type: { in: ['confirmation', 'reminder_24h', 'reminder_2h'] },
          status: 'scheduled',
        },
      });
      for (const rem of preVisit) {
        if (rem.bullJobId) await this.scheduler.remove(rem.bullJobId).catch(() => undefined);
      }
      if (preVisit.length > 0) {
        await this.prisma.scheduledReminder.updateMany({
          where: { id: { in: preVisit.map((r) => r.id) } },
          data: { status: 'cancelled', error: 'Appointment already completed' },
        });
      }
    }

    const updated = await this.prisma.appointment.update({
      where: { id: existing.id },
      data,
      include: { reminders: { orderBy: { scheduledFor: 'asc' } } },
    });

    this.publishBusinessEvent({
      type: 'appointment.updated',
      businessId,
      data: { appointmentId: updated.id, status: updated.status },
    });

    return updated;
  }

  async rescheduleAppointment(
    businessId: string,
    userId: string,
    appointmentId: string,
    input: { slotStart: string | Date; slotEnd?: string | Date; notes?: string; sendConfirmationNow?: boolean }
  ) {
    const business = await this.requireOwnedBusiness(businessId, userId);
    const config = normalizeAppointmentConfig(business.appointmentConfig);

    const existing = await this.prisma.appointment.findFirst({
      where: { id: appointmentId, businessId },
    });
    if (!existing) throw new NotFoundError('Appointment');

    const slotStart = new Date(input.slotStart);
    if (Number.isNaN(slotStart.getTime())) {
      throw new ValidationError('Valid appointment start time is required', { field: 'slotStart' });
    }
    const slotEnd = input.slotEnd
      ? new Date(input.slotEnd)
      : new Date(slotStart.getTime() + config.slotDurationMinutes * 60_000);
    if (Number.isNaN(slotEnd.getTime()) || slotEnd.getTime() <= slotStart.getTime()) {
      throw new ValidationError('Appointment end time must be after start time', { field: 'slotEnd' });
    }

    await this.ensureNoSlotConflict(businessId, slotStart, slotEnd, config.bufferMinutes, existing.id);
    await this.cancelAppointmentReminders(existing.id, 'Appointment rescheduled');

    const updated = await this.prisma.appointment.update({
      where: { id: existing.id },
      data: {
        slotStart,
        slotEnd,
        status: existing.status === 'cancelled' ? 'pending' : existing.status,
        cancelledAt: null,
        cancelReason: null,
        notes: input.notes !== undefined ? input.notes.trim().slice(0, 1000) || null : existing.notes,
      },
    });

    const reminders = await this.scheduleRemindersForAppointment(business, updated, {
      sendConfirmationNow: Boolean(input.sendConfirmationNow),
    });

    this.publishBusinessEvent({
      type: 'appointment.updated',
      businessId,
      data: { appointmentId: updated.id, rescheduled: true },
    });

    return { ...updated, reminders };
  }

  async listReminders(
    businessId: string,
    userId: string,
    options: { status?: string; limit?: number } = {}
  ) {
    await this.requireOwnedBusiness(businessId, userId);
    const where: Record<string, any> = { businessId };
    if (options.status && options.status !== 'all') {
      where.status = options.status;
    }
    return this.prisma.scheduledReminder.findMany({
      where,
      include: {
        appointment: {
          select: {
            id: true,
            customerName: true,
            serviceName: true,
            slotStart: true,
            status: true,
          },
        },
      },
      orderBy: { scheduledFor: 'desc' },
      take: Math.min(Math.max(1, options.limit ?? 50), 100),
    });
  }

  async cancelReminder(businessId: string, userId: string, reminderId: string) {
    await this.requireOwnedBusiness(businessId, userId);
    const reminder = await this.prisma.scheduledReminder.findFirst({
      where: { id: reminderId, businessId },
    });
    if (!reminder) throw new NotFoundError('Scheduled reminder');
    if (reminder.status !== 'scheduled') {
      throw new ConflictError('Only scheduled reminders can be cancelled');
    }

    if (reminder.bullJobId) {
      await this.scheduler.remove(reminder.bullJobId).catch(() => undefined);
    }

    const updated = await this.prisma.scheduledReminder.update({
      where: { id: reminder.id },
      data: { status: 'cancelled', error: 'Cancelled by staff' },
    });

    this.publishBusinessEvent({
      type: 'reminder.updated',
      businessId,
      data: { reminderId: updated.id, status: 'cancelled' },
    });

    return updated;
  }

  async triggerReminderNow(businessId: string, userId: string, reminderId: string) {
    await this.requireOwnedBusiness(businessId, userId);
    const reminder = await this.prisma.scheduledReminder.findFirst({
      where: { id: reminderId, businessId },
    });
    if (!reminder) throw new NotFoundError('Scheduled reminder');
    if (reminder.status !== 'scheduled' && reminder.status !== 'failed') {
      throw new ConflictError('Only scheduled or failed reminders can be triggered');
    }

    if (reminder.bullJobId) {
      await this.scheduler.remove(reminder.bullJobId).catch(() => undefined);
    }

    const now = new Date();
    const bullJobId = await this.scheduler.enqueue(reminder.id, 0);
    const updated = await this.prisma.scheduledReminder.update({
      where: { id: reminder.id },
      data: { status: 'scheduled', scheduledFor: now, bullJobId, error: null },
    });

    this.publishBusinessEvent({
      type: 'reminder.updated',
      businessId,
      data: { reminderId: updated.id, status: 'scheduled' },
    });

    return updated;
  }

  /**
   * Handles short customer WhatsApp replies (CONFIRM / CANCEL / Haan / Mansookh)
   * when the customer has an upcoming appointment in this business.
   */
  async handleCustomerReply(
    business: { id: string; name: string; language: string; timezone?: string | null; workflowMode?: string | null },
    customerPhone: string,
    text: string
  ): Promise<{ action: 'confirm' | 'cancel'; appointmentId: string; reply: string } | null> {
    if (business.workflowMode !== 'appointments') return null;

    const action = detectAppointmentReplyAction(text);
    if (!action) return null;

    const now = new Date();
    const sevenDaysAhead = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const appointment = await this.prisma.appointment.findFirst({
      where: {
        businessId: business.id,
        customerPhone,
        status: action === 'confirm' ? 'pending' : { in: ['pending', 'confirmed'] },
        slotStart: { gte: now, lte: sevenDaysAhead },
      },
      orderBy: { slotStart: 'asc' },
    });

    if (!appointment) return null;

    const slotLabel = formatSlotLabel(appointment.slotStart, normalizeTimezone(business.timezone));

    if (action === 'confirm') {
      await this.prisma.appointment.update({
        where: { id: appointment.id },
        data: { status: 'confirmed', confirmedAt: now },
      });
    } else {
      await this.cancelAppointmentReminders(appointment.id, 'Cancelled by customer via WhatsApp');
      await this.prisma.appointment.update({
        where: { id: appointment.id },
        data: {
          status: 'cancelled',
          cancelledAt: now,
          cancelReason: 'Cancelled by customer via WhatsApp reply',
        },
      });
    }

    this.publishBusinessEvent({
      type: 'appointment.updated',
      businessId: business.id,
      data: { appointmentId: appointment.id, action },
    });

    return {
      action,
      appointmentId: appointment.id,
      reply: localizedReplyConfirmation(action, business.language, business.name, slotLabel),
    };
  }
}

export const appointmentService = new AppointmentService();
