import { Router, Request, Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authMiddleware } from '../middleware/auth.js';
import { prisma } from '../config/database.js';
import { ApiResponse, PaginatedResponse } from '../types/index.js';
import { PAGINATION } from '../config/constants.js';
import { whatsappService } from '../services/whatsapp.service.js';
import { AuthenticationError, AuthorizationError, NotFoundError, ValidationError } from '../utils/errors.js';
import { createLeadStatusCounts, isLeadStatus, parseLeadUpdate } from '../services/leadWorkflow.js';
import { buildLeadAnalytics, getLeadAnalyticsWindow, parseLeadAnalyticsPeriod } from '../services/leadAnalytics.js';
import { publishBusinessEvent, subscribeToBusiness } from '../services/realtime.js';
import { businessService } from '../services/business.service.js';
import { consumeTenantRateLimit } from '../middleware/rateLimits.js';

const router = Router();

export function escapeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return '""';
  let str = String(val);
  if (/^\s*[=+\-@\t\r]/.test(str)) str = `'${str}`;
  return `"${str.replace(/"/g, '""')}"`;
}

// All routes require authentication
router.use(authMiddleware);

router.get(
  '/business/:businessId/events',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();
    const business = await prisma.business.findFirst({
      where: { id: req.params.businessId, userId: req.user.userId },
      select: { id: true },
    });
    if (!business) throw new AuthorizationError();

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    res.write(`event: connected\ndata: ${JSON.stringify({ businessId: business.id })}\n\n`);
    const unsubscribe = subscribeToBusiness(business.id, res);
    const heartbeat = setInterval(() => res.write(': heartbeat\n\n'), 25_000);
    req.on('close', () => { clearInterval(heartbeat); unsubscribe(); });
  })
);

// GET: List conversations for a business
router.get(
  '/business/:businessId',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();

    const { businessId } = req.params;
    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(
      parseInt(req.query.limit as string) || PAGINATION.DEFAULT_LIMIT,
      PAGINATION.MAX_LIMIT
    );

    // Verify business ownership
    const business = await prisma.business.findFirst({
      where: {
        id: businessId,
        userId: req.user.userId,
      },
    });

    if (!business) throw new AuthorizationError();

    const search = String(req.query.search || '').trim().slice(0, 120);
    const view = String(req.query.view || 'all');
    const where = {
      businessId,
      ...(search ? {
        OR: [
          { customerName: { contains: search, mode: 'insensitive' as const } },
          { customerPhoneNumber: { contains: search } },
        ],
      } : {}),
      ...(view === 'leads' ? { appointmentRequested: true } : {}),
      ...(view === 'takeover' ? { isHumanTakeover: true } : {}),
    };

    const [total, conversations] = await Promise.all([
      prisma.conversation.count({ where }),
      prisma.conversation.findMany({
        where,
        include: {
          messageHistory: {
            orderBy: { createdAt: 'desc' },
            take: 5, // Last 5 messages preview
          },
        },
        orderBy: { lastMessageAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const response: ApiResponse<PaginatedResponse<any>> = {
      success: true,
      data: {
        data: conversations,
        pagination: {
          total,
          page,
          limit,
          pages: Math.ceil(total / limit),
        },
      },
      timestamp: new Date().toISOString(),
    };

    res.status(200).json(response);
  })
);

// GET: Export leads as CSV
router.get(
  '/business/:businessId/leads/export',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();
    const business = await prisma.business.findFirst({
      where: { id: req.params.businessId, userId: req.user.userId },
    });
    if (!business) throw new AuthorizationError();

    const status = String(req.query.status || 'all');
    if (status !== 'all' && !isLeadStatus(status)) {
      throw new ValidationError('Invalid lead status filter', { field: 'status' });
    }

    const fromStr = typeof req.query.from === 'string' ? req.query.from.trim() : '';
    const toStr = typeof req.query.to === 'string' ? req.query.to.trim() : '';

    let fromDate: Date | undefined;
    let toDate: Date | undefined;

    if (fromStr) {
      fromDate = new Date(fromStr);
      if (isNaN(fromDate.getTime())) {
        throw new ValidationError('Invalid from date format (expected YYYY-MM-DD)', { field: 'from' });
      }
      fromDate.setHours(0, 0, 0, 0);
    }

    if (toStr) {
      toDate = new Date(toStr);
      if (isNaN(toDate.getTime())) {
        throw new ValidationError('Invalid to date format (expected YYYY-MM-DD)', { field: 'to' });
      }
      toDate.setHours(23, 59, 59, 999);
    }

    const where: any = {
      businessId: business.id,
      ...(status !== 'all' ? { status } : {}),
      ...(fromDate || toDate
        ? {
            createdAt: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {}),
    };

    const leads = await prisma.lead.findMany({
      where,
      orderBy: { createdAt: 'desc' },
    });

    const safeName = (business.name || 'business')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const filename = `${safeName || 'business'}-leads-${new Date().toISOString().slice(0, 10)}.csv`;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-cache');

    // UTF-8 BOM + Header
    res.write('\uFEFFDate,Customer Name,Phone,Service,Preferred Time,Status,Notes\r\n');

    for (const lead of leads) {
      const date = lead.createdAt ? lead.createdAt.toISOString().slice(0, 10) : '';
      const row = [
        escapeCsvCell(date),
        escapeCsvCell(lead.customerName || ''),
        escapeCsvCell(lead.customerPhone || ''),
        escapeCsvCell(lead.requestedService || ''),
        escapeCsvCell(lead.preferredTime || ''),
        escapeCsvCell(lead.status || ''),
        escapeCsvCell(lead.notes || ''),
      ].join(',');
      res.write(`${row}\r\n`);
    }

    res.end();
  })
);

router.get(
  '/business/:businessId/leads/analytics',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();
    const business = await prisma.business.findFirst({
      where: { id: req.params.businessId, userId: req.user.userId },
      select: { id: true },
    });
    if (!business) throw new NotFoundError('Business');

    const periodDays = parseLeadAnalyticsPeriod(req.query.period);
    const now = new Date();
    const { previousStart } = getLeadAnalyticsWindow(periodDays, now);
    const followUpCutoff = new Date(now.getTime() - 48 * 60 * 60 * 1000);
    const [leads, needsFollowUp] = await prisma.$transaction([
      prisma.lead.findMany({
        where: { businessId: business.id, createdAt: { gte: previousStart, lte: now } },
        select: { status: true, requestedService: true, createdAt: true },
      }),
      prisma.lead.count({
        where: {
          businessId: business.id,
          status: { in: ['new', 'contacted'] },
          updatedAt: { lte: followUpCutoff },
        },
      }),
    ]);
    res.json({
      success: true,
      data: buildLeadAnalytics(leads, periodDays, needsFollowUp, now),
      timestamp: now.toISOString(),
    });
  })
);

router.get(
  '/business/:businessId/leads',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();
    const business = await prisma.business.findFirst({
      where: { id: req.params.businessId, userId: req.user.userId },
    });
    if (!business) throw new NotFoundError('Business');

    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '50'), 10) || 50));
    const status = String(req.query.status || 'all');
    const search = String(req.query.search || '').trim().slice(0, 120);
    if (status !== 'all' && !isLeadStatus(status)) {
      throw new ValidationError('Invalid lead status filter', { field: 'status' });
    }
    const where = {
      businessId: business.id,
      ...(status !== 'all' ? { status } : {}),
      ...(search ? {
        OR: [
          { customerName: { contains: search, mode: 'insensitive' as const } },
          { customerPhone: { contains: search } },
          { requestedService: { contains: search, mode: 'insensitive' as const } },
          { notes: { contains: search, mode: 'insensitive' as const } },
        ],
      } : {}),
    };
    const [leads, total, allStatuses] = await prisma.$transaction([
      prisma.lead.findMany({ where, orderBy: { updatedAt: 'desc' }, skip: (page - 1) * limit, take: limit }),
      prisma.lead.count({ where }),
      prisma.lead.findMany({ where: { businessId: business.id }, select: { status: true } }),
    ]);
    res.json({
      success: true,
      data: {
        data: leads,
        stats: createLeadStatusCounts(allStatuses.map((lead) => lead.status)),
        pagination: { total, page, limit, pages: Math.ceil(total / limit) },
      },
      timestamp: new Date().toISOString(),
    });
  })
);

router.patch(
  '/leads/:leadId',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();
    const lead = await prisma.lead.findFirst({
      where: { id: req.params.leadId, business: { userId: req.user.userId } },
    });
    if (!lead) throw new NotFoundError('Lead');

    const data = parseLeadUpdate(req.body || {});
    const updated = await prisma.$transaction(async (transaction) => {
      const result = await transaction.lead.update({ where: { id: lead.id }, data });
      if (lead.conversationId && data.status) {
        await transaction.conversation.update({
          where: { id: lead.conversationId },
          data: { leadStatus: data.status },
        });
      }
      return result;
    });
    publishBusinessEvent({ type: 'lead.updated', businessId: lead.businessId, data: { leadId: lead.id } });
    res.json({ success: true, data: updated, timestamp: new Date().toISOString() });
  })
);

// GET: Get single conversation with full history
router.get(
  '/:conversationId',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();

    const conversation = await prisma.conversation.findFirst({
      where: {
        id: req.params.conversationId,
        user: { id: req.user.userId },
      },
      include: {
        messageHistory: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!conversation) throw new NotFoundError('Conversation');

    const response: ApiResponse = {
      success: true,
      data: conversation,
      timestamp: new Date().toISOString(),
    };

    res.status(200).json(response);
  })
);

router.patch(
  '/:conversationId/takeover',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();
    const conversation = await prisma.conversation.findFirst({
      where: { id: req.params.conversationId, userId: req.user.userId },
    });
    if (!conversation) throw new NotFoundError('Conversation');

    const updated = await prisma.conversation.update({
      where: { id: conversation.id },
      data: { isHumanTakeover: Boolean(req.body.enabled) },
    });
    res.json({ success: true, data: updated, timestamp: new Date().toISOString() });
  })
);

router.post(
  '/:conversationId/reply',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();
    const message = String(req.body.message || '').trim();
    if (!message || message.length > 1000) {
      throw new ValidationError('A message between 1 and 1000 characters is required', {
        field: 'message',
      });
    }

    const conversation = await prisma.conversation.findFirst({
      where: { id: req.params.conversationId, userId: req.user.userId },
    });
    if (!conversation) throw new NotFoundError('Conversation');

    await consumeTenantRateLimit(conversation.businessId, 'manual-reply', 60, 60_000);

    const isSimulator = conversation.customerPhoneNumber === 'simulator-customer';
    let whatsappMessageId: string | undefined;
    if (!isSimulator) {
      await businessService.reserveMessageQuota(conversation.businessId);
      try {
        whatsappMessageId = await whatsappService.sendMessage(
          conversation.businessId,
          conversation.customerPhoneNumber,
          message
        );
      } catch (error) {
        await businessService.refundMessageQuota(conversation.businessId);
        throw error;
      }
    }
    const saved = await prisma.message.create({
      data: {
        conversationId: conversation.id,
        role: 'assistant',
        content: message,
        whatsappMessageId,
        deliveryStatus: isSimulator ? 'sent' : 'sent',
        statusUpdatedAt: new Date(),
      },
    });
    await prisma.conversation.update({
      where: { id: conversation.id },
      data: { isHumanTakeover: true, lastMessageAt: new Date() },
    });
    publishBusinessEvent({ type: 'conversation.updated', businessId: conversation.businessId, data: { conversationId: conversation.id } });
    res.status(201).json({
      success: true,
      data: { ...saved, deliveryMode: isSimulator ? 'simulator' : 'whatsapp' },
      timestamp: new Date().toISOString(),
    });
  })
);

export default router;
