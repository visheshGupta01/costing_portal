CREATE TYPE "Role" AS ENUM ('ADMIN', 'USER');
CREATE TYPE "CostingStatus" AS ENUM ('DRAFT', 'FINAL');
CREATE TYPE "ItemCategory" AS ENUM ('ACCESSORY', 'PROCESS', 'PACKAGING');

CREATE TABLE "User" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "role" "Role" NOT NULL DEFAULT 'USER',
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Costing" (
  "id" TEXT NOT NULL,
  "costingNumber" TEXT NOT NULL,
  "buyerName" TEXT NOT NULL,
  "styleNumber" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "widthCm" DECIMAL(12,3) NOT NULL,
  "heightCm" DECIMAL(12,3) NOT NULL,
  "quantity" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'USD',
  "exchangeRate" DECIMAL(14,5) NOT NULL,
  "fabricName" TEXT NOT NULL,
  "fabricRate" DECIMAL(14,5) NOT NULL,
  "fabricConsumption" DECIMAL(14,5) NOT NULL,
  "fabricWastagePercentage" DECIMAL(8,3) NOT NULL,
  "overheadPercentage" DECIMAL(8,3) NOT NULL,
  "markupPercentage" DECIMAL(8,3) NOT NULL,
  "status" "CostingStatus" NOT NULL DEFAULT 'DRAFT',
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Costing_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Costing_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "CostingItem" (
  "id" TEXT NOT NULL,
  "costingId" TEXT NOT NULL,
  "category" "ItemCategory" NOT NULL,
  "name" TEXT NOT NULL,
  "quantity" DECIMAL(14,5) NOT NULL,
  "rate" DECIMAL(14,5) NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CostingItem_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CostingItem_costingId_fkey" FOREIGN KEY ("costingId") REFERENCES "Costing"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "Costing_costingNumber_key" ON "Costing"("costingNumber");
CREATE INDEX "Costing_buyerName_idx" ON "Costing"("buyerName");
CREATE INDEX "Costing_styleNumber_idx" ON "Costing"("styleNumber");
CREATE INDEX "Costing_createdAt_idx" ON "Costing"("createdAt");
