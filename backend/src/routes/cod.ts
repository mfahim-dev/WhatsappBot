import { Router, Request, Response } from 'express';
import { authMiddleware } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { webhookRateLimit } from '../middleware/rateLimits.js';
import { codService as defaultCodService, StorePlatform } from '../services/cod.service.js';
import { AuthenticationError, ValidationError } from '../utils/errors.js';
import { ApiResponse } from '../types/index.js';

export function createCodRouter(service: typeof defaultCodService = defaultCodService) {
  const router = Router();

  // Public HMAC-verified Shopify / WooCommerce order webhooks
  router.post(
    '/webhooks/:platform/:businessId',
    webhookRateLimit,
    asyncHandler(async (req: Request, res: Response) => {
      const platform = req.params.platform as StorePlatform;
      if (platform !== 'shopify' && platform !== 'woocommerce') {
        throw new ValidationError('Unsupported store platform');
      }
      const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));
      const signatureHeader =
        platform === 'shopify'
          ? (req.headers['x-shopify-hmac-sha256'] as string | undefined)
          : (req.headers['x-wc-webhook-signature'] as string | undefined);

      const data = await service.ingestStoreWebhook(
        req.params.businessId,
        platform,
        rawBody,
        signatureHeader,
        req.body || {}
      );
      res.status(200).json({ success: true, data, timestamp: new Date().toISOString() });
    })
  );

  // Authenticated merchant dashboard endpoints
  router.use(authMiddleware);

  router.get(
    '/business/:businessId/integrations',
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user) throw new AuthenticationError();
      const data = await service.listIntegrations(req.params.businessId, req.user.userId);
      const response: ApiResponse = { success: true, data, timestamp: new Date().toISOString() };
      res.status(200).json(response);
    })
  );

  router.post(
    '/business/:businessId/integrations',
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user) throw new AuthenticationError();
      const data = await service.upsertIntegration(req.params.businessId, req.user.userId, req.body || {});
      const response: ApiResponse = { success: true, data, timestamp: new Date().toISOString() };
      res.status(201).json(response);
    })
  );

  router.get(
    '/business/:businessId/orders',
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user) throw new AuthenticationError();
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const data = await service.listOrders(req.params.businessId, req.user.userId, { status, search });
      const response: ApiResponse = { success: true, data, timestamp: new Date().toISOString() };
      res.status(200).json(response);
    })
  );

  router.post(
    '/business/:businessId/orders',
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user) throw new AuthenticationError();
      const data = await service.createManualCodOrder(req.params.businessId, req.user.userId, req.body || {});
      const response: ApiResponse = { success: true, data, timestamp: new Date().toISOString() };
      res.status(201).json(response);
    })
  );

  router.patch(
    '/business/:businessId/orders/:orderId/status',
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user) throw new AuthenticationError();
      const data = await service.updateOrderStatus(
        req.params.businessId,
        req.user.userId,
        req.params.orderId,
        req.body || {}
      );
      const response: ApiResponse = { success: true, data, timestamp: new Date().toISOString() };
      res.status(200).json(response);
    })
  );

  router.post(
    '/business/:businessId/orders/:orderId/resend',
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user) throw new AuthenticationError();
      const data = await service.resendConfirmation(
        req.params.businessId,
        req.user.userId,
        req.params.orderId
      );
      const response: ApiResponse = { success: true, data, timestamp: new Date().toISOString() };
      res.status(200).json(response);
    })
  );

  return router;
}

export default createCodRouter();
