import { Request, Response, Router } from 'express';
import { authMiddleware } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { billingService } from '../services/billing.service.js';
import { businessService } from '../services/business.service.js';
import { ApiResponse } from '../types/index.js';
import { AuthenticationError } from '../utils/errors.js';

type BillingService = Pick<typeof billingService,
  'getBillingInfo' | 'listPayments' | 'requestActivation' | 'submitTransaction'
>;
type BusinessOwnershipService = Pick<typeof businessService, 'getBusinessById'>;

export function createBillingRouter(
  service: BillingService = billingService,
  businesses: BusinessOwnershipService = businessService
) {
  const router = Router();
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
        req.body?.paymentId,
        req.body?.transactionRef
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

  return router;
}

export default createBillingRouter();
