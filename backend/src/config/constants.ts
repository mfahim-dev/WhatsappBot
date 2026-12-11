// API Response timeouts and retries
export const TIMEOUTS = {
  WHATSAPP_WEBHOOK: 30 * 1000, // 30s - WhatsApp timeout
  API_REQUEST: 60 * 1000, // 60s
  CLAUDE_REQUEST: 120 * 1000, // 120s
};

// Rate limits
export const RATE_LIMITS = {
  FREE_MONTHLY_MESSAGES: 100,
  STARTER_MONTHLY_MESSAGES: 1000,
  PRO_MONTHLY_MESSAGES: 10000,
};

// Message queues
export const QUEUE_NAMES = {
  MESSAGE_PROCESSOR: 'message-processor',
  AUTOMATION_REMINDERS: 'automation-reminders',
  WEBHOOK_EVENTS: 'webhook-events',
  PAYMENT_WEBHOOK: 'payment-webhook',
};

// Job priorities
export const JOB_PRIORITIES = {
  HIGH: 10,
  NORMAL: 50,
  LOW: 100,
};

// Pagination defaults
export const PAGINATION = {
  DEFAULT_LIMIT: 20,
  MAX_LIMIT: 100,
};

// Token limits (for Claude)
export const TOKEN_LIMITS = {
  MAX_CONTEXT_TOKENS: 8000, // Leave room for response
  ESTIMATED_TOKEN_COST_PER_MESSAGE: 50, // Conservative estimate
};

// Message retention (in days)
export const DATA_RETENTION = {
  MESSAGE_HISTORY: 90,
  WEBHOOK_EVENTS: 30,
  LOGS: 7,
};
