
-- AlterTable
ALTER TABLE "inv_moves" ADD COLUMN     "fishHealthId" INTEGER;

-- CreateTable
CREATE TABLE "fish_ponds" (
    "code" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'earthen',
    "areaM2" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "capacity" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fish_ponds_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "fish_batches" (
    "code" TEXT NOT NULL,
    "species" TEXT NOT NULL,
    "supplier" TEXT NOT NULL,
    "stocked" DATE NOT NULL,
    "fish" INTEGER NOT NULL,
    "startWeightG" DOUBLE PRECISION NOT NULL DEFAULT 5,
    "purchaseCost" INTEGER NOT NULL DEFAULT 0,
    "pondCode" TEXT,
    "status" "BatchStatus" NOT NULL DEFAULT 'active',
    "closedAt" DATE,
    "createdAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fish_batches_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "fish_daily" (
    "id" SERIAL NOT NULL,
    "date" DATE NOT NULL,
    "batchCode" TEXT NOT NULL,
    "feedKg" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "productId" INTEGER,
    "died" INTEGER NOT NULL DEFAULT 0,
    "by" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fish_daily_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fish_water" (
    "id" SERIAL NOT NULL,
    "date" DATE NOT NULL,
    "pondCode" TEXT NOT NULL,
    "tempC" DOUBLE PRECISION,
    "ph" DOUBLE PRECISION,
    "oxygen" DOUBLE PRECISION,
    "ammonia" DOUBLE PRECISION,
    "changedPct" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT NOT NULL DEFAULT '',
    "by" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fish_water_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fish_samplings" (
    "id" SERIAL NOT NULL,
    "date" DATE NOT NULL,
    "batchCode" TEXT NOT NULL,
    "fish" INTEGER NOT NULL,
    "kg" DOUBLE PRECISION NOT NULL,
    "by" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fish_samplings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fish_sales" (
    "id" SERIAL NOT NULL,
    "date" DATE NOT NULL,
    "batchCode" TEXT NOT NULL,
    "fish" INTEGER NOT NULL,
    "kg" DOUBLE PRECISION NOT NULL,
    "invoiceId" INTEGER NOT NULL,
    "by" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fish_sales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fish_health" (
    "id" SERIAL NOT NULL,
    "date" DATE NOT NULL,
    "batchCode" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "product" TEXT NOT NULL,
    "dosage" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "itemId" INTEGER,
    "qty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "by" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fish_health_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "fish_daily_batchCode_idx" ON "fish_daily"("batchCode");

-- CreateIndex
CREATE INDEX "fish_water_pondCode_idx" ON "fish_water"("pondCode");

-- CreateIndex
CREATE INDEX "fish_samplings_batchCode_idx" ON "fish_samplings"("batchCode");

-- CreateIndex
CREATE UNIQUE INDEX "fish_sales_invoiceId_key" ON "fish_sales"("invoiceId");

-- CreateIndex
CREATE INDEX "fish_health_batchCode_idx" ON "fish_health"("batchCode");

-- CreateIndex
CREATE UNIQUE INDEX "inv_moves_fishHealthId_key" ON "inv_moves"("fishHealthId");

-- AddForeignKey
ALTER TABLE "inv_moves" ADD CONSTRAINT "inv_moves_fishHealthId_fkey" FOREIGN KEY ("fishHealthId") REFERENCES "fish_health"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fish_batches" ADD CONSTRAINT "fish_batches_pondCode_fkey" FOREIGN KEY ("pondCode") REFERENCES "fish_ponds"("code") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fish_daily" ADD CONSTRAINT "fish_daily_batchCode_fkey" FOREIGN KEY ("batchCode") REFERENCES "fish_batches"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fish_daily" ADD CONSTRAINT "fish_daily_productId_fkey" FOREIGN KEY ("productId") REFERENCES "feed_products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fish_water" ADD CONSTRAINT "fish_water_pondCode_fkey" FOREIGN KEY ("pondCode") REFERENCES "fish_ponds"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fish_samplings" ADD CONSTRAINT "fish_samplings_batchCode_fkey" FOREIGN KEY ("batchCode") REFERENCES "fish_batches"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fish_sales" ADD CONSTRAINT "fish_sales_batchCode_fkey" FOREIGN KEY ("batchCode") REFERENCES "fish_batches"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fish_sales" ADD CONSTRAINT "fish_sales_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fish_health" ADD CONSTRAINT "fish_health_batchCode_fkey" FOREIGN KEY ("batchCode") REFERENCES "fish_batches"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fish_health" ADD CONSTRAINT "fish_health_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "inv_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

