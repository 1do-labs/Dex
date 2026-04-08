DROP TABLE IF EXISTS "Trade" CASCADE;
DROP TABLE IF EXISTS "Cancellation" CASCADE;
DROP TABLE IF EXISTS "Order" CASCADE;
DROP TYPE IF EXISTS "OrderStatus";

CREATE TABLE "OpenOrder" (
    "orderHash" VARCHAR(66) NOT NULL,
    "maker" VARCHAR(42) NOT NULL,
    "chainId" INTEGER NOT NULL,
    "logic" VARCHAR(42) NOT NULL,
    "pairToken0" VARCHAR(42) NOT NULL,
    "pairToken1" VARCHAR(42) NOT NULL,
    "tokenIn" VARCHAR(42) NOT NULL,
    "tokenOut" VARCHAR(42) NOT NULL,
    "amountIn" BIGINT NOT NULL,
    "amountOut" BIGINT NOT NULL,
    "expiry" BIGINT NOT NULL,
    "nonce" VARCHAR(78) NOT NULL,
    "signature" VARCHAR(132) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OpenOrder_pkey" PRIMARY KEY ("orderHash")
);

CREATE TABLE "Trade" (
    "orderHash" VARCHAR(66) NOT NULL,
    "maker" VARCHAR(42) NOT NULL,
    "filler" VARCHAR(42) NOT NULL,
    "chainId" INTEGER NOT NULL,
    "logic" VARCHAR(42) NOT NULL,
    "pairToken0" VARCHAR(42) NOT NULL,
    "pairToken1" VARCHAR(42) NOT NULL,
    "tokenIn" VARCHAR(42) NOT NULL,
    "tokenOut" VARCHAR(42) NOT NULL,
    "amountIn" BIGINT NOT NULL,
    "amountOut" BIGINT NOT NULL,
    "expiry" BIGINT NOT NULL,
    "nonce" VARCHAR(78) NOT NULL,
    "txHash" VARCHAR(66),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Trade_pkey" PRIMARY KEY ("orderHash")
);

CREATE TABLE "Cancellation" (
    "orderHash" VARCHAR(66) NOT NULL,
    "maker" VARCHAR(42) NOT NULL,
    "chainId" INTEGER NOT NULL,
    "logic" VARCHAR(42) NOT NULL,
    "pairToken0" VARCHAR(42) NOT NULL,
    "pairToken1" VARCHAR(42) NOT NULL,
    "tokenIn" VARCHAR(42) NOT NULL,
    "tokenOut" VARCHAR(42) NOT NULL,
    "amountIn" BIGINT NOT NULL,
    "amountOut" BIGINT NOT NULL,
    "expiry" BIGINT NOT NULL,
    "nonce" VARCHAR(78) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Cancellation_pkey" PRIMARY KEY ("orderHash")
);

CREATE INDEX "OpenOrder_chainId_logic_pairToken0_pairToken1_createdAt_idx"
ON "OpenOrder"("chainId", "logic", "pairToken0", "pairToken1", "createdAt");

CREATE INDEX "OpenOrder_maker_chainId_logic_createdAt_idx"
ON "OpenOrder"("maker", "chainId", "logic", "createdAt");

CREATE INDEX "OpenOrder_expiry_idx"
ON "OpenOrder"("expiry");

CREATE INDEX "Trade_chainId_logic_pairToken0_pairToken1_createdAt_idx"
ON "Trade"("chainId", "logic", "pairToken0", "pairToken1", "createdAt");

CREATE INDEX "Trade_maker_chainId_logic_createdAt_idx"
ON "Trade"("maker", "chainId", "logic", "createdAt");

CREATE INDEX "Trade_filler_chainId_logic_createdAt_idx"
ON "Trade"("filler", "chainId", "logic", "createdAt");

CREATE INDEX "Cancellation_chainId_logic_pairToken0_pairToken1_createdAt_idx"
ON "Cancellation"("chainId", "logic", "pairToken0", "pairToken1", "createdAt");

CREATE INDEX "Cancellation_maker_chainId_logic_createdAt_idx"
ON "Cancellation"("maker", "chainId", "logic", "createdAt");
