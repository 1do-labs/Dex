-- CreateEnum
CREATE TYPE "CryptoWillStatus" AS ENUM ('draft', 'active', 'triggered', 'executing', 'executed', 'cancelled', 'expired');

-- CreateEnum
CREATE TYPE "CryptoWillTriggerType" AS ENUM ('inactivity', 'time_unlock', 'expires_at', 'trustee');

-- CreateEnum
CREATE TYPE "CryptoWillTriggerStatus" AS ENUM ('active', 'satisfied', 'failed', 'disabled');

-- CreateEnum
CREATE TYPE "CryptoWillExecutionStatus" AS ENUM ('pending', 'mined', 'failed', 'reverted');

-- CreateEnum
CREATE TYPE "CryptoWillEventType" AS ENUM ('created', 'updated', 'activated', 'triggered', 'executed', 'cancelled');

-- CreateTable
CREATE TABLE "CryptoWill" (
    "id" TEXT NOT NULL,
    "wallet" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "planId" BYTEA NOT NULL,
    "planHash" BYTEA,
    "docHash" BYTEA NOT NULL,
    "plan" JSONB NOT NULL,
    "ownerSig" BYTEA NOT NULL,
    "trustee" TEXT,
    "trusteeSig" BYTEA,
    "timeUnlock" BIGINT NOT NULL,
    "expiresAt" BIGINT NOT NULL,
    "executorFeeBps" INTEGER NOT NULL,
    "requiresTrustee" BOOLEAN NOT NULL,
    "status" "CryptoWillStatus" NOT NULL DEFAULT 'active',
    "nextCheckAt" TIMESTAMP(3),
    "lastCheckedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CryptoWill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CryptoWillTrigger" (
    "id" TEXT NOT NULL,
    "willId" TEXT NOT NULL,
    "type" "CryptoWillTriggerType" NOT NULL,
    "config" JSONB,
    "status" "CryptoWillTriggerStatus" NOT NULL DEFAULT 'active',
    "nextCheckAt" TIMESTAMP(3),
    "lastCheckedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CryptoWillTrigger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CryptoWillExecution" (
    "id" TEXT NOT NULL,
    "willId" TEXT NOT NULL,
    "txHash" TEXT NOT NULL,
    "executor" TEXT NOT NULL,
    "status" "CryptoWillExecutionStatus" NOT NULL DEFAULT 'pending',
    "error" TEXT,
    "executedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CryptoWillExecution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CryptoWillEvent" (
    "id" TEXT NOT NULL,
    "willId" TEXT NOT NULL,
    "type" "CryptoWillEventType" NOT NULL,
    "actor" TEXT,
    "data" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CryptoWillEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CryptoWill_wallet_planId_key" ON "CryptoWill"("wallet", "planId");

-- CreateIndex
CREATE INDEX "CryptoWill_owner_status_idx" ON "CryptoWill"("owner", "status");

-- CreateIndex
CREATE INDEX "CryptoWill_chainId_status_nextCheckAt_idx" ON "CryptoWill"("chainId", "status", "nextCheckAt");

-- CreateIndex
CREATE INDEX "CryptoWillTrigger_type_status_nextCheckAt_idx" ON "CryptoWillTrigger"("type", "status", "nextCheckAt");

-- CreateIndex
CREATE UNIQUE INDEX "CryptoWillExecution_willId_txHash_key" ON "CryptoWillExecution"("willId", "txHash");

-- CreateIndex
CREATE INDEX "CryptoWillExecution_status_executedAt_idx" ON "CryptoWillExecution"("status", "executedAt");

-- CreateIndex
CREATE INDEX "CryptoWillEvent_type_createdAt_idx" ON "CryptoWillEvent"("type", "createdAt");

-- AddForeignKey
ALTER TABLE "CryptoWillTrigger" ADD CONSTRAINT "CryptoWillTrigger_willId_fkey" FOREIGN KEY ("willId") REFERENCES "CryptoWill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CryptoWillExecution" ADD CONSTRAINT "CryptoWillExecution_willId_fkey" FOREIGN KEY ("willId") REFERENCES "CryptoWill"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CryptoWillEvent" ADD CONSTRAINT "CryptoWillEvent_willId_fkey" FOREIGN KEY ("willId") REFERENCES "CryptoWill"("id") ON DELETE CASCADE ON UPDATE CASCADE;
