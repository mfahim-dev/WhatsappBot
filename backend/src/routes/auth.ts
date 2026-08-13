import { Router, Request, Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authService } from '../services/auth.service.js';
import { ApiResponse } from '../types/index.js';
import { authMiddleware } from '../middleware/auth.js';
import { AuthenticationError } from '../utils/errors.js';

const router = Router();

router.post(
  '/signup',
  asyncHandler(async (req: Request, res: Response) => {
    const { email, password, fullName, phone } = req.body;

    const result = await authService.signup(email, password, fullName, phone);

    const response: ApiResponse = {
      success: true,
      data: result,
      timestamp: new Date().toISOString(),
    };

    res.status(201).json(response);
  })
);

router.post(
  '/login',
  asyncHandler(async (req: Request, res: Response) => {
    const { email, password } = req.body;

    const result = await authService.login(email, password);

    const response: ApiResponse = {
      success: true,
      data: result,
      timestamp: new Date().toISOString(),
    };

    res.status(200).json(response);
  })
);

router.get(
  '/me',
  authMiddleware,
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) {
      throw new AuthenticationError();
    }

    const user = await authService.getUserById(req.user.userId);

    const response: ApiResponse = {
      success: true,
      data: user,
      timestamp: new Date().toISOString(),
    };

    res.status(200).json(response);
  })
);

export default router;
