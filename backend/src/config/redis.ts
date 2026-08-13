import Redis from 'ioredis';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

let redisClient: Redis | null = null;

export async function getRedisClient() {
  if (redisClient === null) {
    redisClient = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      retryStrategy: (retries) => Math.min(retries * 50, 500),
    });

    redisClient.on('error', (err) => logger.error('Redis error:', err));
    redisClient.on('connect', () => logger.info('Redis connected'));

  }

  return redisClient;
}

export async function disconnectRedis() {
  if (redisClient) {
    redisClient.disconnect();
    redisClient = null;
  }
}

export default getRedisClient;
