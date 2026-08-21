import { Request, Response, NextFunction } from 'express';
import jwt, { SignOptions } from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AuthenticationError } from '../utils/errors.js';
import { AuthPayload } from '../types/index.js';
import { ADMIN_COOKIE_NAME, AUTH_COOKIE_NAME, readCookie } from '../utils/authCookie.js';

declare global {
  namespace Express {
    interface Request {
      user?: AuthPayload;
    }
  }
}

// Customer Auth Middleware: Reads ONLY wa_session
export function authMiddleware(req: Request, res: Response, next: NextFunction) {
  const token = readCookie(req.headers.cookie, AUTH_COOKIE_NAME);

  if (!token) {
    throw new AuthenticationError('No authenticated session');
  }

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as AuthPayload;
    req.user = decoded;
    next();
  } catch (error) {
    throw new AuthenticationError('Invalid or expired token');
  }
}

// Admin Auth Middleware: Reads ONLY wa_admin_session
export function adminAuthMiddleware(req: Request, res: Response, next: NextFunction) {
  const token = readCookie(req.headers.cookie, ADMIN_COOKIE_NAME);

  if (!token) {
    throw new AuthenticationError('No authenticated session');
  }

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as AuthPayload;
    req.user = decoded;
    next();
  } catch (error) {
    throw new AuthenticationError('Invalid or expired token');
  }
}

export function generateToken(payload: AuthPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
  });
}
