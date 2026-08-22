ALTER TABLE "WebhookEvent" ADD COLUMN "externalId" TEXT;

CREATE UNIQUE INDEX "WebhookEvent_businessId_externalId_key"
ON "WebhookEvent"("businessId", "externalId");
