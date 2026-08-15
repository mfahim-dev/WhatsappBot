import { Router, Request, Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authMiddleware } from '../middleware/auth.js';
import { businessService } from '../services/business.service.js';
import { ApiResponse } from '../types/index.js';
import { AuthenticationError } from '../utils/errors.js';

type BusinessService = Pick<typeof businessService,
  'createBusiness' | 'getBusinessesByUserId' | 'getBusinessById' | 'updateBusiness' | 'toPublicBusiness' | 'getBusinessAnalytics'
>;

export function createBusinessRouter(service: BusinessService = businessService) {
const router = Router();

// All routes require authentication
router.use(authMiddleware);

// GET: Business analytics (messages per day, top intents, conversion rate)
router.get(
  '/:businessId/analytics',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();

    const analytics = await service.getBusinessAnalytics(
      req.params.businessId,
      req.user.userId
    );

    const response: ApiResponse = {
      success: true,
      data: analytics,
      timestamp: new Date().toISOString(),
    };

    res.status(200).json(response);
  })
);

// POST: Create new business
router.post(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();

    const business = await service.createBusiness(req.user.userId, req.body);

    const response: ApiResponse = {
      success: true,
      data: service.toPublicBusiness(business),
      timestamp: new Date().toISOString(),
    };

    res.status(201).json(response);
  })
);

// GET: List all businesses for user
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();

    const businesses = await service.getBusinessesByUserId(
      req.user.userId
    );

    const response: ApiResponse = {
      success: true,
      data: businesses,
      timestamp: new Date().toISOString(),
    };

    res.status(200).json(response);
  })
);

// GET: Get single business
router.get(
  '/:businessId',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();

    const business = await service.getBusinessById(
      req.params.businessId,
      req.user.userId
    );

    const response: ApiResponse = {
      success: true,
      data: service.toPublicBusiness(business),
      timestamp: new Date().toISOString(),
    };

    res.status(200).json(response);
  })
);

// PATCH: Update business
router.patch(
  '/:businessId',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new AuthenticationError();

    const business = await service.updateBusiness(
      req.params.businessId,
      req.user.userId,
      req.body
    );

    const response: ApiResponse = {
      success: true,
      data: service.toPublicBusiness(business),
      timestamp: new Date().toISOString(),
    };

    res.status(200).json(response);
  })
);

return router;
}

export default createBusinessRouter();
