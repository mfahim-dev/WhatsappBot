import { Request, Response, Router } from 'express';
import { authMiddleware } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { webhookRateLimit } from '../middleware/rateLimits.js';
import { billingService } from '../services/billing.service.js';
import { businessService } from '../services/business.service.js';
import { paddleService as defaultPaddleService } from '../services/paddle.service.js';
import { ApiResponse } from '../types/index.js';
import { AuthenticationError } from '../utils/errors.js';

type BillingService = Pick<typeof billingService,
  'getBillingInfo' | 'listPayments' | 'requestActivation' | 'submitTransaction'
>;
type BusinessOwnershipService = Pick<typeof businessService, 'getBusinessById'>;
type PaddleBillingService = Pick<typeof defaultPaddleService, 'createCheckoutSession' | 'processWebhook'>;

export function createBillingRouter(
  service: BillingService = billingService,
  businesses: BusinessOwnershipService = businessService,
  paddle: PaddleBillingService = defaultPaddleService
) {
  const router = Router();

  // Public HMAC-verified Paddle billing webhook (must precede authMiddleware)
  router.post(
    '/paddle/webhook',
    webhookRateLimit,
    asyncHandler(async (req: Request, res: Response) => {
      const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));
      const signature = req.headers['paddle-signature'] as string | undefined;
      const data = await paddle.processWebhook(rawBody, signature, req.body || {});
      res.status(200).json({ success: true, data, timestamp: new Date().toISOString() });
    })
  );

  router.use(authMiddleware);

  async function ownedBusiness(req: Request) {
    if (!req.user) throw new AuthenticationError();
    return businesses.getBusinessById(req.params.businessId, req.user.userId);
  }

  router.get(
    '/:businessId/info',
    asyncHandler(async (req: Request, res: Response) => {
      const business = await ownedBusiness(req);
      const data = await service.getBillingInfo(business.id);
      const response: ApiResponse = { success: true, data, timestamp: new Date().toISOString() };
      res.status(200).json(response);
    })
  );

  router.get(
    '/:businessId/payments',
    asyncHandler(async (req: Request, res: Response) => {
      const business = await ownedBusiness(req);
      const data = await service.listPayments(business.id);
      const response: ApiResponse = { success: true, data, timestamp: new Date().toISOString() };
      res.status(200).json(response);
    })
  );

  router.post(
    '/:businessId/request-activation',
    asyncHandler(async (req: Request, res: Response) => {
      const business = await ownedBusiness(req);
      const { payment, paymentDetails } = await service.requestActivation(business.id, req.body || {});
      const response: ApiResponse = {
        success: true,
        data: {
          payment,
          paymentDetails,
          message: 'Payment request created. Transfer the exact amount, then submit the transaction reference below.',
        },
        timestamp: new Date().toISOString(),
      };
      res.status(201).json(response);
    })
  );

  router.post(
    '/:businessId/submit-transaction',
    asyncHandler(async (req: Request, res: Response) => {
      const business = await ownedBusiness(req);
      const payment = await service.submitTransaction(
        business.id,
        req.body || {}
      );
      const response: ApiResponse = {
        success: true,
        data: {
          payment,
          message: 'Transaction reference submitted. The website owner will verify the transfer before activation.',
        },
        timestamp: new Date().toISOString(),
      };
      res.status(200).json(response);
    })
  );

  // Global USD checkout via Paddle (Phase 2)
  router.post(
    '/:businessId/paddle/checkout',
    asyncHandler(async (req: Request, res: Response) => {
      const business = await ownedBusiness(req);
      const data = await paddle.createCheckoutSession(business.id, req.user!.userId, req.body?.planId);
      const response: ApiResponse = { success: true, data, timestamp: new Date().toISOString() };
      res.status(201).json(response);
    })
  );

  return router;
}

export default createBillingRouter();
