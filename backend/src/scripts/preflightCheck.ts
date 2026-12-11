import { env } from '../config/env.js';
import { checkDependencies } from '../services/health.js';
import { disconnectRedis } from '../config/redis.js';
import { prisma } from '../config/database.js';

interface CheckResult {
  name: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

export function evaluateProductionConfig(config: typeof env): CheckResult[] {
  const results: CheckResult[] = [];

  results.push({
    name: 'JWT & Encryption secrets',
    status: config.JWT_SECRET && config.ENCRYPTION_SECRET && config.JWT_SECRET !== config.ENCRYPTION_SECRET ? 'pass' : 'fail',
    detail:
      config.JWT_SECRET && config.ENCRYPTION_SECRET && config.JWT_SECRET !== config.ENCRYPTION_SECRET
        ? 'Distinct JWT_SECRET and ENCRYPTION_SECRET configured'
        : 'Both JWT_SECRET and ENCRYPTION_SECRET must be set and distinct',
  });

  const hasAnthropic = Boolean(config.ANTHROPIC_API_KEY?.trim());
  results.push({
    name: 'Anthropic Claude API',
    status: hasAnthropic ? 'pass' : 'warn',
    detail: hasAnthropic
      ? `Configured (model: ${config.ANTHROPIC_MODEL})`
      : 'ANTHROPIC_API_KEY is empty — simulator runs in free preview mode; required for live WhatsApp AI replies',
  });

  const hasMeta = Boolean(config.META_APP_SECRET?.trim() && config.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim());
  results.push({
    name: 'Meta WhatsApp Cloud API',
    status: hasMeta ? 'pass' : 'fail',
    detail: hasMeta
      ? `Webhook verification & HMAC signature ready (Graph ${config.WHATSAPP_GRAPH_VERSION})`
      : 'Set META_APP_SECRET and WHATSAPP_WEBHOOK_VERIFY_TOKEN before connecting Meta webhooks',
  });

  const hasRaast = Boolean(config.MANUAL_PAYMENT_ACCOUNT_TITLE?.trim() && config.MANUAL_PAYMENT_RAAST_ID?.trim());
  const hasBank = Boolean(
    config.MANUAL_PAYMENT_ACCOUNT_TITLE?.trim() &&
      config.MANUAL_PAYMENT_BANK_NAME?.trim() &&
      config.MANUAL_PAYMENT_ACCOUNT_NUMBER?.trim() &&
      config.MANUAL_PAYMENT_IBAN?.trim()
  );
  results.push({
    name: 'Pakistan pilot billing (Raast / Bank)',
    status: hasRaast || hasBank ? 'pass' : 'warn',
    detail:
      hasRaast && hasBank
        ? 'Both Raast and Bank transfer details configured'
        : hasRaast
          ? 'Raast details configured'
          : hasBank
            ? 'Bank transfer details configured'
            : 'Configure MANUAL_PAYMENT_* env vars so production customers can pay via Raast/bank',
  });

  const frontendHttps = config.NODE_ENV !== 'production' || config.FRONTEND_URL.startsWith('https://');
  results.push({
    name: 'CORS & Frontend URL',
    status: frontendHttps ? 'pass' : 'warn',
    detail: `FRONTEND_URL=${config.FRONTEND_URL}`,
  });

  let redisAuthOk = true;
  try {
    const parsed = new URL(config.REDIS_URL);
    if (config.NODE_ENV === 'production' && !parsed.password) redisAuthOk = false;
  } catch {
    redisAuthOk = false;
  }
  results.push({
    name: 'Upstash / Redis URL',
    status: redisAuthOk ? 'pass' : 'fail',
    detail: redisAuthOk ? 'Valid Redis URL configured for BullMQ message & reminder workers' : 'Invalid or unauthenticated REDIS_URL',
  });

  return results;
}

async function run() {
  console.log('\n=== WhatsApp Assistant — Phase 1 Production Preflight ===\n');
  const checks = evaluateProductionConfig(env);

  try {
    const deps = await checkDependencies();
    checks.push({
      name: 'PostgreSQL connectivity (Neon)',
      status: deps.checks.database === 'up' ? 'pass' : 'fail',
      detail: deps.checks.database === 'up' ? `Connected (${deps.durationMs}ms)` : 'Database unreachable',
    });
    checks.push({
      name: 'Redis connectivity (Upstash)',
      status: deps.checks.redis === 'up' ? 'pass' : 'fail',
      detail: deps.checks.redis === 'up' ? 'Connected and responding to PING' : 'Redis unreachable',
    });
  } finally {
    await disconnectRedis().catch(() => undefined);
    await prisma.$disconnect().catch(() => undefined);
  }

  let hasFailures = false;
  for (const check of checks) {
    const icon = check.status === 'pass' ? 'PASS' : check.status === 'warn' ? 'WARN' : 'FAIL';
    console.log(`[${icon}] ${check.name}: ${check.detail}`);
    if (check.status === 'fail') hasFailures = true;
  }

  console.log('');
  if (hasFailures) {
    console.error('Preflight failed. Fix all [FAIL] items before going live.');
    process.exit(1);
  }
  console.log('Preflight passed! Ready for live pilot deployment.');
}

if (process.argv[1]?.endsWith('preflightCheck.ts') || process.argv[1]?.endsWith('preflightCheck.js')) {
  run().catch((error) => {
    console.error('Preflight crashed:', error);
    process.exit(1);
  });
}
