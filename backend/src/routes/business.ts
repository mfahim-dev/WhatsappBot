import { Router, Request, Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authMiddleware } from '../middleware/auth.js';
import { businessService } from '../services/business.service.js';
import { ApiResponse } from '../types/index.js';

const router = Router();

// All routes require authentication
router.use(authMiddleware);

// POST: Create new business
router.post(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new Error('Unauthorized');

    const {
      name,
      industry,
      whatsappPhoneNumber,
      whatsappBusinessId,
      whatsappAccessToken,
      description,
    } = req.body;

    const business = await businessService.createBusiness(
      req.user.userId,
      name,
      industry,
      whatsappPhoneNumber,
      whatsappBusinessId,
      whatsappAccessToken,
      description
    );

    const response: ApiResponse = {
      success: true,
      data: business,
      timestamp: new Date().toISOString(),
    };

    res.status(201).json(response);
  })
);

// GET: List all businesses for user
router.get(
  '/',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new Error('Unauthorized');

    const businesses = await businessService.getBusinessesByUserId(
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
    if (!req.user) throw new Error('Unauthorized');

    const business = await businessService.getBusinessById(
      req.params.businessId,
      req.user.userId
    );

    const response: ApiResponse = {
      success: true,
      data: business,
      timestamp: new Date().toISOString(),
    };

    res.status(200).json(response);
  })
);

// PATCH: Update business
router.patch(
  '/:businessId',
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) throw new Error('Unauthorized');

    const business = await businessService.updateBusiness(
      req.params.businessId,
      req.user.userId,
      req.body
    );

    const response: ApiResponse = {
      success: true,
      data: business,
      timestamp: new Date().toISOString(),
    };

    res.status(200).json(response);
  })
);

export default router;
