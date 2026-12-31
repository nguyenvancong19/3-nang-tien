BEGIN;
-- CreateEnum
CREATE TYPE "LossReason" AS ENUM ('DEAD', 'WEIGHT', 'FAMILY', 'OTHER');

-- AlterTable
ALTER TABLE "AppSetting" ADD COLUMN     "accountName" TEXT,
ADD COLUMN     "accountNo" TEXT,
ADD COLUMN     "bankId" TEXT,
ADD COLUMN     "lowStockThreshold" DECIMAL(12,3) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "DailyInventory" ADD COLUMN     "transferredOut" DECIMAL(12,3) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "photoId" TEXT;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "customerId" TEXT,
ADD COLUMN     "photoIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "settlementId" TEXT;

-- CreateTable
CREATE TABLE "Customer" (
    "id" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "name" TEXT,
    "address" TEXT,
    "notes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryShrinkage" (
    "id" TEXT NOT NULL,
    "inventoryId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "reason" "LossReason" NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryShrinkage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryTransfer" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "destinationId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "price" DECIMAL(14,0) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CashSettlement" (
    "id" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "driverId" TEXT NOT NULL,
    "settledBy" TEXT NOT NULL,
    "settledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cash" DECIMAL(18,0) NOT NULL,
    "transfer" DECIMAL(18,0) NOT NULL,

    CONSTRAINT "CashSettlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PushSubscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Customer_phone_key" ON "Customer"("phone");

-- CreateIndex
CREATE INDEX "InventoryShrinkage_inventoryId_createdAt_idx" ON "InventoryShrinkage"("inventoryId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryTransfer_sourceId_destinationId_key" ON "InventoryTransfer"("sourceId", "destinationId");

-- CreateIndex
CREATE INDEX "CashSettlement_day_driverId_idx" ON "CashSettlement"("day", "driverId");

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");

-- CreateIndex
CREATE INDEX "PushSubscription_userId_idx" ON "PushSubscription"("userId");

-- CreateIndex
CREATE INDEX "Order_customerId_createdAt_idx" ON "Order"("customerId", "createdAt");

-- CreateIndex
CREATE INDEX "Order_phone_createdAt_idx" ON "Order"("phone", "createdAt");

-- CreateIndex
CREATE INDEX "Order_deletedAt_idx" ON "Order"("deletedAt");

-- CreateIndex
CREATE INDEX "Order_settlementId_idx" ON "Order"("settlementId");

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "CashSettlement"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryShrinkage" ADD CONSTRAINT "InventoryShrinkage_inventoryId_fkey" FOREIGN KEY ("inventoryId") REFERENCES "DailyInventory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryShrinkage" ADD CONSTRAINT "InventoryShrinkage_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryTransfer" ADD CONSTRAINT "InventoryTransfer_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "DailyInventory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryTransfer" ADD CONSTRAINT "InventoryTransfer_destinationId_fkey" FOREIGN KEY ("destinationId") REFERENCES "DailyInventory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryTransfer" ADD CONSTRAINT "InventoryTransfer_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashSettlement" ADD CONSTRAINT "CashSettlement_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashSettlement" ADD CONSTRAINT "CashSettlement_settledBy_fkey" FOREIGN KEY ("settledBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AppSetting" ADD CHECK ("lowStockThreshold" >= 0);
ALTER TABLE "DailyInventory" ADD CHECK ("transferredOut" >= 0);
ALTER TABLE "InventoryShrinkage" ADD CHECK (quantity > 0);
ALTER TABLE "InventoryTransfer" ADD CHECK (quantity > 0 AND price >= 0 AND "sourceId" <> "destinationId");
ALTER TABLE "CashSettlement" ADD CHECK (cash >= 0 AND transfer >= 0);

-- Preserve original contact details on every order.
WITH contacts AS (
  SELECT id, name, address, "createdAt",
    regexp_replace(regexp_replace(phone, '[^0-9]', '', 'g'), '^84([0-9]{9,10})$', '0\1') AS number
  FROM "Order" WHERE "deletedAt" IS NULL AND phone IS NOT NULL
)
INSERT INTO "Customer" (id, phone, name, address, "updatedAt")
SELECT DISTINCT ON (number) 'legacy_' || id, number, name, address, CURRENT_TIMESTAMP
FROM contacts WHERE number ~ '^0[0-9]{9,10}$'
ORDER BY number, "createdAt" DESC, id DESC;

UPDATE "Order" o SET "customerId" = c.id
FROM "Customer" c
WHERE o.phone IS NOT NULL AND c.phone =
  regexp_replace(regexp_replace(o.phone, '[^0-9]', '', 'g'), '^84([0-9]{9,10})$', '0\1');
COMMIT;

