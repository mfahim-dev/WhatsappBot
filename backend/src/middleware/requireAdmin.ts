import { Request, Response, NextFunction } from 'express';
import { AuthenticationError, AuthorizationError } from '../utils/errors.js';
import { prisma } from '../config/database.js';

export function createRequireAdmin(
  findRole: (userId: string) => Promise<string | null> = async (userId) => {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    return user?.role || null;
  }
) {
return async function requireAdminMiddleware(req: Request, _res: Response, next: NextFunction) {
  try {
    if (!req.user) throw new AuthenticationError('Authentication required');
    if (req.user.role !== 'ADMIN') throw new AuthorizationError('Admin access required');
    const currentRole = await findRole(req.user.userId);
    if (currentRole !== 'ADMIN') {
      throw new AuthorizationError('Administrator access has been revoked');
    }
    next();
  } catch (error) {
    next(error);
  }
};
}

export const requireAdmin = createRequireAdmin();
