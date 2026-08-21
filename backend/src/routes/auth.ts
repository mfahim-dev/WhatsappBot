import { Router, Request, Response, RequestHandler } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authService } from '../services/auth.service.js';
import { ApiResponse } from '../types/index.js';
import { adminAuthMiddleware, authMiddleware } from '../middleware/auth.js';
import { AuthenticationError } from '../utils/errors.js';
import { loginRateLimit, signupRateLimit } from '../middleware/rateLimits.js';
import { clearAdminAuthCookie, clearAuthCookie, setAdminAuthCookie, setAuthCookie } from '../utils/authCookie.js';

type AuthService = Pick<typeof authService, 'signup' | 'login' | 'getUserById'>;

export function createAuthRouter(options: {
  service?: AuthService;
  signupLimiter?: RequestHandler;
  loginLimiter?: RequestHandler;
} = {}) {
const router = Router();
const service = options.service || authService;
const signupLimiter = options.signupLimiter || signupRateLimit;
const loginLimiter = options.loginLimiter || loginRateLimit;

router.post(
  '/signup',
  signupLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { email, password, fullName, phone } = req.body;

    const result = await service.signup(email, password, fullName, phone);
    setAuthCookie(res, result.token);

    const response: ApiResponse = {
      success: true,
      data: { user: result.user },
      timestamp: new Date().toISOString(),
    };

    res.status(201).json(response);
  })
);

router.post(
  '/login',
  loginLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { email, password } = req.body;

    const result = await service.login(email, password);
    setAuthCookie(res, result.token);

    const response: ApiResponse = {
      success: true,
      data: { user: result.user },
      timestamp: new Date().toISOString(),
    };

    res.status(200).json(response);
  })
);

router.post(
  '/admin-login',
  loginLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { email, password } = req.body;

    const result = await service.login(email, password);

    if (result.user.role !== 'ADMIN') {
      throw new AuthenticationError('This account is not authorized for the website owner console.');
    }

    setAdminAuthCookie(res, result.token);

    const response: ApiResponse = {
      success: true,
      data: { user: result.user },
      timestamp: new Date().toISOString(),
    };

    res.status(200).json(response);
  })
);

router.post('/logout', (_req: Request, res: Response) => {
  clearAuthCookie(res);
  res.status(200).json({
    success: true,
    data: { signedOut: true },
    timestamp: new Date().toISOString(),
  });
});

router.post('/admin-logout', (_req: Request, res: Response) => {
  clearAdminAuthCookie(res);
  res.status(200).json({
    success: true,
    data: { signedOut: true },
    timestamp: new Date().toISOString(),
  });
});

router.get(
  '/me',
  authMiddleware,
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user) {
      throw new AuthenticationError();
    }

    const user = await service.getUserById(req.user.userId);

    const response: ApiResponse = {
      success: true,
      data: { ...user, user },
      timestamp: new Date().toISOString(),
    };

    res.status(200).json(response);
  })
);

router.get(
  '/admin-me',
  adminAuthMiddleware,
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.user || req.user.role !== 'ADMIN') {
      throw new AuthenticationError('No authenticated admin session');
    }

    const user = await service.getUserById(req.user.userId);

    if (user.role !== 'ADMIN') {
      clearAdminAuthCookie(res);
      throw new AuthenticationError('Administrator access has been revoked');
    }

    const response: ApiResponse = {
      success: true,
      data: { user },
      timestamp: new Date().toISOString(),
    };

    res.status(200).json(response);
  })
);

return router;
}

export default createAuthRouter();
