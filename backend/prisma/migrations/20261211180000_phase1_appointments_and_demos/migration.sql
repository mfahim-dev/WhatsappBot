-- Phase 1: Appointment slots, automated WhatsApp reminders/follow-ups, and personalized demo links

ALTER TABLE "Business"
  ADD COLUMN IF NOT EXISTS "workflowMode" TEXT NOT NULL DEFAULT 'general',
  ADD COLUMN IF NOT EXISTS "timezone" TEXT NOT NULL DEFAULT 'Asia/Karachi',
  ADD COLUMN IF NOT EXISTS "appointmentConfig" JSONB;

CREATE TABLE IF NOT EXISTS "Appointment" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "conversationId" TEXT,
  "leadId" TEXT,
  "customerName" TEXT NOT NULL,
  "customerPhone" TEXT NOT NULL,
  "serviceName" TEXT,
  "slotStart" TIMESTAMP(3) NOT NULL,
  "slotEnd" TIMESTAMP(3) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "source" TEXT NOT NULL DEFAULT 'dashboard',
  "notes" TEXT,
  "confirmedAt" TIMESTAMP(3),
  "cancelledAt" TIMESTAMP(3),
  "cancelReason" TEXT,
  "reminder24hSentAt" TIMESTAMP(3),
  "reminder2hSentAt" TIMESTAMP(3),
  "followUpSentAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "Appointment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Appointment_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "Appointment_businessId_slotStart_idx" ON "Appointment"("businessId", "slotStart");
CREATE INDEX IF NOT EXISTS "Appointment_businessId_status_idx" ON "Appointment"("businessId", "status");
CREATE INDEX IF NOT EXISTS "Appointment_customerPhone_idx" ON "Appointment"("customerPhone");

CREATE TABLE IF NOT EXISTS "ScheduledReminder" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "appointmentId" TEXT,
  "conversationId" TEXT,
  "customerPhone" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "channel" TEXT NOT NULL DEFAULT 'whatsapp_text',
  "templateName" TEXT,
  "messageContent" TEXT NOT NULL,
  "scheduledFor" TIMESTAMP(3) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'scheduled',
  "bullJobId" TEXT,
  "whatsappMessageId" TEXT,
  "sentAt" TIMESTAMP(3),
  "error" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "ScheduledReminder_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ScheduledReminder_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ScheduledReminder_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "ScheduledReminder_bullJobId_key" ON "ScheduledReminder"("bullJobId");
CREATE INDEX IF NOT EXISTS "ScheduledReminder_businessId_status_idx" ON "ScheduledReminder"("businessId", "status");
CREATE INDEX IF NOT EXISTS "ScheduledReminder_appointmentId_idx" ON "ScheduledReminder"("appointmentId");
CREATE INDEX IF NOT EXISTS "ScheduledReminder_scheduledFor_idx" ON "ScheduledReminder"("scheduledFor");

CREATE TABLE IF NOT EXISTS "DemoLink" (
  "id" TEXT NOT NULL,
  "businessId" TEXT NOT NULL,
  "token" TEXT NOT NULL,
  "prospectName" TEXT,
  "prospectBusinessName" TEXT,
  "prospectPhone" TEXT,
  "customGreeting" TEXT,
  "language" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "viewCount" INTEGER NOT NULL DEFAULT 0,
  "messageCount" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "DemoLink_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DemoLink_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "DemoLink_token_key" ON "DemoLink"("token");
CREATE INDEX IF NOT EXISTS "DemoLink_businessId_idx" ON "DemoLink"("businessId");
CREATE INDEX IF NOT EXISTS "DemoLink_token_idx" ON "DemoLink"("token");
