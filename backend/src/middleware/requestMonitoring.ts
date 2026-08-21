import { randomUUID } from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import { logger } from '../utils/logger.js';

const REQUEST_ID_HEADER = 'x-request-id';

export function requestMonitoring(req: Request, res: Response, next: NextFunction) {
  const incomingRequestId = req.header(REQUEST_ID_HEADER)?.trim();
  const requestId = incomingRequestId && incomingRequestId.length <= 128
    ? incomingRequestId
    : randomUUID();
  const startedAt = process.hrtime.bigint();

  res.setHeader(REQUEST_ID_HEADER, requestId);
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
    const metadata = {
      requestId,
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      durationMs: Number(durationMs.toFixed(1)),
    };

    if (res.statusCode >= 500) logger.error('HTTP request failed', metadata);
    else if (res.statusCode >= 400) logger.warn('HTTP request rejected', metadata);
    else logger.http('HTTP request completed', metadata);
  });

  next();
}
