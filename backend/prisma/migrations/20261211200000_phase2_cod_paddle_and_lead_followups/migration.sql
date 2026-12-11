-- Phase 1.5 & Phase 2: 24h lead follow-ups, E-Commerce COD confirmation, and Paddle USD billing

ALTER TABLE "Business"
  ADD COLUMN IF NOT EXISTS "billingProvider" TEXT NOT NULL DEFAULT 'manual_pkr',
  ADD COLUMN IF NOT EXISTS "billingCurrency" TEXT NOT NULL DEFAULT 'PKR',
  ADD COLUMN IF NOT EXISTS "paddleCustomerId" TEXT,
  ADD COLUMN IF NOT EXISTS "paddleSubscriptionId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "Business_paddleCustomerId_key" ON "Business"("paddleCustomerId");
CREATE UNIQUE INDEX IF NOT EXISTS "Business_paddleSubscriptionId_key" ON "Business"("paddleSubscriptionId");

ALTER TABLE "ScheduledReminder"
  ADD COLUMN IF NOT EXISTS "leadId" TEXT,
  ADD COLUMN IF NOT EXISTS "codOrderId" TEXT;

CREATE INDEX IF NOT EXISTS "ScheduledReminder_leadId_idx" ON "ScheduledReminder"("leadId");
CREATE INDEX IF NOT EXISTS "ScheduledReminder_codOrderId_idx" ON "ScheduledReminder"("codOrderId");

CREATE TABLE IF NOT EXISTS "StoreIntegration" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "platform" TEXT NOT NULL,
  "storeName" TEXT NOT NULL,
  "storeDomain" TEXT NOT NULL,
  "webhookSecret" TEXT NOT NULL,
  "apiAccessToken" TEXT,
  "autoSendConfirmation" BOOLEAN NOT NULL DEFAULT true,
  "reminderDelayHours" INTEGER NOT NULL DEFAULT 4,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "lastWebhookAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "StoreIntegration_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "StoreIntegration_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "StoreIntegration_businessId_platform_key" ON "StoreIntegration"("businessId", "platform");
CREATE INDEX IF NOT EXISTS "StoreIntegration_businessId_idx" ON "StoreIntegration"("businessId");

CREATE TABLE IF NOT EXISTS "CodOrder" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "platform" TEXT NOT NULL,
  "externalOrderId" TEXT NOT NULL,
  "orderNumber" TEXT NOT NULL,
  "conversationId" TEXT,
  "customerName" TEXT NOT NULL,
  "customerPhone" TEXT NOT NULL,
  "shippingAddress" TEXT NOT NULL,
  "itemsSummary" TEXT,
  "totalAmount" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'PKR',
  "status" TEXT NOT NULL DEFAULT 'pending',
  "confirmationSentAt" TIMESTAMP(3),
  "confirmedAt" TIMESTAMP(3),
  "cancelledAt" TIMESTAMP(3),
  "cancelReason" TEXT,
  "syncedAt" TIMESTAMP(3),
  "syncError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "CodOrder_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CodOrder_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "CodOrder_businessId_platform_externalOrderId_key" ON "CodOrder"("businessId", "platform", "externalOrderId");
CREATE INDEX IF NOT EXISTS "CodOrder_businessId_status_idx" ON "CodOrder"("businessId", "status");
CREATE INDEX IF NOT EXISTS "CodOrder_customerPhone_idx" ON "CodOrder"("customerPhone");
