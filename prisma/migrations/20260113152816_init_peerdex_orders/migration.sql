-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('open', 'partial', 'filled', 'cancelled', 'expired');

-- CreateTable
CREATE TABLE "Order" (
    "id" TEXT NOT NULL,
    "maker" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "logic" TEXT,
    "tokenIn" TEXT NOT NULL,
    "tokenOut" TEXT NOT NULL,
    "amountIn" BIGINT NOT NULL,
    "amountOut" BIGINT NOT NULL,
    "expiry" BIGINT NOT NULL,
    "nonce" TEXT NOT NULL,
    "orderHash" BYTEA NOT NULL,
    "signature" JSONB NOT NULL,
    "publisher" TEXT,
    "publisherSig" JSONB,
    "status" "OrderStatus" NOT NULL DEFAULT 'open',
    "filledIn" BIGINT NOT NULL DEFAULT 0,
    "filledOut" BIGINT NOT NULL DEFAULT 0,
    "meta" JSONB,
    "lastSeen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Trade" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "filler" TEXT NOT NULL,
    "fillIn" BIGINT NOT NULL,
    "fillOut" BIGINT NOT NULL,
    "txHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Trade_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cancellation" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "canceller" TEXT NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Cancellation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Order_orderHash_key" ON "Order"("orderHash");

-- CreateIndex
CREATE INDEX "Order_status_chainId_logic_tokenIn_tokenOut_expiry_createdA_idx" ON "Order"("status", "chainId", "logic", "tokenIn", "tokenOut", "expiry", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Order_maker_nonce_key" ON "Order"("maker", "nonce");

-- AddForeignKey
ALTER TABLE "Trade" ADD CONSTRAINT "Trade_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cancellation" ADD CONSTRAINT "Cancellation_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
