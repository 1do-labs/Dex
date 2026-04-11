CREATE TYPE "CloseskyOrderStatus" AS ENUM ('open', 'filled', 'cancelled', 'expired');

CREATE TABLE "CloseskyOrder" (
    "id" TEXT NOT NULL,
    "maker" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "logic" TEXT,
    "give" JSONB NOT NULL,
    "want" JSONB NOT NULL,
    "expiry" BIGINT NOT NULL,
    "nonce" TEXT NOT NULL,
    "orderHash" BYTEA NOT NULL,
    "signature" TEXT NOT NULL,
    "status" "CloseskyOrderStatus" NOT NULL DEFAULT 'open',
    "meta" JSONB,
    "lastSeen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CloseskyOrder_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CloseskyOrder_orderHash_key" ON "CloseskyOrder"("orderHash");
CREATE INDEX "CloseskyOrder_maker_status_chainId_logic_expiry_createdAt_idx" ON "CloseskyOrder"("maker", "status", "chainId", "logic", "expiry", "createdAt");
