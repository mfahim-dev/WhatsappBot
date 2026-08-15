import { Router, Request, Response } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { authMiddleware as defaultAuthMiddleware } from '../middleware/auth.js';
import { prisma as defaultPrisma } from '../config/database.js';
import { AuthenticationError, AuthorizationError } from '../utils/errors.js';
import { subscribeToBusiness as defaultSubscribeToBusiness } from '../services/realtime.js';

export interface EventsRouterDependencies {
  prisma?: typeof defaultPrisma;
  authMiddleware?: typeof defaultAuthMiddleware;
  subscribeToBusiness?: typeof defaultSubscribeToBusiness;
  heartbeatIntervalMs?: number;
}

export function createEventsRouter(dependencies: EventsRouterDependencies = {}) {
  const prisma = dependencies.prisma || defaultPrisma;
  const authMiddleware = dependencies.authMiddleware || defaultAuthMiddleware;
  const subscribeToBusiness = dependencies.subscribeToBusiness || defaultSubscribeToBusiness;
  const heartbeatIntervalMs = dependencies.heartbeatIntervalMs ?? 25_000;

  const router = Router();

  router.use(authMiddleware);

  router.get(
    '/:businessId',
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user) throw new AuthenticationError();

      const { businessId } = req.params;
      const business = await prisma.business.findFirst({
        where: { id: businessId, userId: req.user.userId },
        select: { id: true },
      });

      if (!business) throw new AuthorizationError();

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      // Initial connected event
      const connectedPayload = JSON.stringify({ type: 'connected', businessId: business.id });
      res.write(`event: connected\ndata: ${connectedPayload}\n\n`);
      res.write(`data: ${connectedPayload}\n\n`);

      const unsubscribe = subscribeToBusiness(business.id, res);

      const heartbeat = setInterval(() => {
        try {
          res.write(': heartbeat\n\n');
        } catch {
          clearInterval(heartbeat);
          unsubscribe();
        }
      }, heartbeatIntervalMs);

      req.on('close', () => {
        clearInterval(heartbeat);
        unsubscribe();
      });
    })
  );

  return router;
}

export default createEventsRouter();
