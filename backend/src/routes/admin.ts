import { Request, Response, Router } from 'express';
import { adminAuthMiddleware } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { requireAdmin } from '../middleware/requireAdmin.js';
import { RequestHandler } from 'express';
import { adminService } from '../services/admin.service.js';
import { ApiResponse } from '../types/index.js';
import { ValidationError } from '../utils/errors.js';

type AdminService = Pick<typeof adminService,
  'getUsageOverview' | 'listPendingPayments' | 'listAllPayments' | 'verifyPayment' | 'getAdminAuditLog' | 'listTenants' | 'updateTenantPlan' | 'getPaymentProof'
>;

export function createAdminRouter(service: AdminService = adminService, adminGuard: RequestHandler = requireAdmin) {
  const router = Router();
  router.use(adminAuthMiddleware, adminGuard);

  router.get('/usage/overview', asyncHandler(async (_req: Request, res: Response) => {
    const data = await service.getUsageOverview();
    const response: ApiResponse = { success: true, data, timestamp: new Date().toISOString() };
    res.status(200).json(response);
  }));

  router.get('/payments/pending', asyncHandler(async (_req: Request, res: Response) => {
    const data = await service.listPendingPayments();
    const response: ApiResponse = { success: true, data, timestamp: new Date().toISOString() };
    res.status(200).json(response);
  }));

  router.get('/payments', asyncHandler(async (req: Request, res: Response) => {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const data = await service.listAllPayments(status);
    const response: ApiResponse = { success: true, data, timestamp: new Date().toISOString() };
    res.status(200).json(response);
  }));

  router.patch('/payments/:id/verify', asyncHandler(async (req: Request, res: Response) => {
    if (req.body?.status !== 'succeeded' && req.body?.status !== 'rejected') {
      throw new ValidationError('Status must be either succeeded or rejected');
    }

    const payment = await service.verifyPayment(req.user!.userId, req.user!.email, req.params.id, {
      status: req.body.status,
      rejectionReason: req.body.rejectionReason,
      fundsVerified: req.body.fundsVerified,
    });
    const response: ApiResponse = {
      success: true,
      data: {
        payment,
        message: req.body.status === 'succeeded'
          ? 'Payment confirmed and the business plan is active.'
          : 'Payment rejected.',
      },
      timestamp: new Date().toISOString(),
    };
    res.status(200).json(response);
  }));

  router.get('/payments/:id/proof', asyncHandler(async (req: Request, res: Response) => {
    const proof = await service.getPaymentProof(req.params.id);
    res.setHeader('Content-Type', proof.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${proof.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.status(200).send(proof.buffer);
  }));

  router.get('/tenants', asyncHandler(async (_req: Request, res: Response) => {
    const data = await service.listTenants();
    res.status(200).json({ success: true, data, timestamp: new Date().toISOString() } satisfies ApiResponse);
  }));

  router.patch('/tenants/:id/plan', asyncHandler(async (req: Request, res: Response) => {
    const data = await service.updateTenantPlan(req.user!.userId, req.user!.email, req.params.id, req.body || {});
    res.status(200).json({ success: true, data, timestamp: new Date().toISOString() } satisfies ApiResponse);
  }));

  router.get('/logs', asyncHandler(async (req: Request, res: Response) => {
    const parsed = typeof req.query.limit === 'string' ? Number.parseInt(req.query.limit, 10) : 50;
    const data = await service.getAdminAuditLog(parsed);
    const response: ApiResponse = { success: true, data, timestamp: new Date().toISOString() };
    res.status(200).json(response);
  }));

  return router;
}

export default createAdminRouter();
