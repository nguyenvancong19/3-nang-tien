ALTER TABLE "AppSetting" ADD COLUMN "shopAddress" TEXT;
ALTER TABLE "Order" ADD COLUMN "mapPin" TEXT;
CREATE INDEX "Message_createdAt_idx" ON "Message"("createdAt");
