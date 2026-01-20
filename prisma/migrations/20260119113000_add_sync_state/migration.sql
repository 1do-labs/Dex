-- CreateTable
CREATE TABLE "SyncState" (
    "id" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "logic" TEXT,
    "lastBlock" BIGINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SyncState_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SyncState_chainId_logic_idx" ON "SyncState"("chainId", "logic");
