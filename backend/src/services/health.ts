import { prisma } from '../config/database.js';
import { getRedisClient } from '../config/redis.js';

type DependencyStatus = 'up' | 'down';

export type HealthCheckResult = {
  ready: boolean;
  checks: {
    database: DependencyStatus;
    redis: DependencyStatus;
  };
  durationMs: number;
};

type HealthDependencies = {
  database: () => Promise<unknown>;
  redis: () => Promise<unknown>;
};

const defaultDependencies: HealthDependencies = {
  database: () => prisma.$queryRaw`SELECT 1`,
  redis: async () => (await getRedisClient()).ping(),
};

async function withTimeout(check: () => Promise<unknown>, timeoutMs: number) {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      check(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Health check timed out')), timeoutMs);
      }),
    ]);
    return 'up' as const;
  } catch {
    return 'down' as const;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function checkDependencies(
  dependencies: HealthDependencies = defaultDependencies,
  timeoutMs = 2_000,
): Promise<HealthCheckResult> {
  const startedAt = process.hrtime.bigint();
  const [database, redis] = await Promise.all([
    withTimeout(dependencies.database, timeoutMs),
    withTimeout(dependencies.redis, timeoutMs),
  ]);
  const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;

  return {
    ready: database === 'up' && redis === 'up',
    checks: { database, redis },
    durationMs: Number(durationMs.toFixed(1)),
  };
}
