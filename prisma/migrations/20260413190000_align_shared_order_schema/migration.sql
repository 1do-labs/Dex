CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'OpenOrder'
  ) AND NOT EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'Order'
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_type
      WHERE typname = 'OrderStatus'
    ) THEN
      CREATE TYPE "OrderStatus" AS ENUM ('open', 'filled', 'cancelled', 'expired');
    END IF;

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
      "meta" JSONB,
      "lastSeen" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

      CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
    );

    INSERT INTO "Order" (
      "id",
      "maker",
      "chainId",
      "logic",
      "tokenIn",
      "tokenOut",
      "amountIn",
      "amountOut",
      "expiry",
      "nonce",
      "orderHash",
      "signature",
      "status",
      "lastSeen",
      "createdAt",
      "updatedAt"
    )
    SELECT
      gen_random_uuid()::text,
      o."maker",
      o."chainId",
      o."logic",
      o."tokenIn",
      o."tokenOut",
      o."amountIn",
      o."amountOut",
      o."expiry",
      o."nonce",
      decode(replace(o."orderHash", '0x', ''), 'hex'),
      to_jsonb(o."signature"),
      CASE
        WHEN EXISTS (
          SELECT 1 FROM "Cancellation" c
          WHERE c."orderHash" = o."orderHash"
        ) THEN 'cancelled'::"OrderStatus"
        WHEN EXISTS (
          SELECT 1 FROM "Trade" t
          WHERE t."orderHash" = o."orderHash"
        ) THEN 'filled'::"OrderStatus"
        WHEN o."expiry" > 0 AND o."expiry" <= EXTRACT(EPOCH FROM CURRENT_TIMESTAMP)::BIGINT
          THEN 'expired'::"OrderStatus"
        ELSE 'open'::"OrderStatus"
      END,
      COALESCE(o."createdAt", CURRENT_TIMESTAMP),
      COALESCE(o."createdAt", CURRENT_TIMESTAMP),
      CURRENT_TIMESTAMP
    FROM "OpenOrder" o;

    CREATE UNIQUE INDEX "Order_orderHash_key" ON "Order"("orderHash");
    CREATE UNIQUE INDEX "Order_maker_nonce_key" ON "Order"("maker", "nonce");
    CREATE INDEX "Order_status_chainId_logic_tokenIn_tokenOut_expiry_createdAt_idx"
      ON "Order"("status", "chainId", "logic", "tokenIn", "tokenOut", "expiry", "createdAt");

    DROP TABLE IF EXISTS "Trade_legacy";
    ALTER INDEX IF EXISTS "Trade_pkey" RENAME TO "Trade_legacy_pkey";
    ALTER TABLE "Trade" RENAME TO "Trade_legacy";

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

    INSERT INTO "Trade" (
      "id",
      "orderId",
      "filler",
      "fillIn",
      "fillOut",
      "txHash",
      "createdAt"
    )
    SELECT
      gen_random_uuid()::text,
      o."id",
      t."filler",
      t."amountIn",
      t."amountOut",
      t."txHash",
      COALESCE(t."createdAt", CURRENT_TIMESTAMP)
    FROM "Trade_legacy" t
    JOIN "Order" o
      ON o."orderHash" = decode(replace(t."orderHash", '0x', ''), 'hex');

    ALTER TABLE "Trade"
      ADD CONSTRAINT "Trade_orderId_fkey"
      FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

    DROP TABLE IF EXISTS "Cancellation_legacy";
    ALTER INDEX IF EXISTS "Cancellation_pkey" RENAME TO "Cancellation_legacy_pkey";
    ALTER TABLE "Cancellation" RENAME TO "Cancellation_legacy";

    CREATE TABLE "Cancellation" (
      "id" TEXT NOT NULL,
      "orderId" TEXT NOT NULL,
      "canceller" TEXT NOT NULL,
      "reason" TEXT,
      "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

      CONSTRAINT "Cancellation_pkey" PRIMARY KEY ("id")
    );

    INSERT INTO "Cancellation" (
      "id",
      "orderId",
      "canceller",
      "reason",
      "createdAt"
    )
    SELECT
      gen_random_uuid()::text,
      o."id",
      COALESCE(c."maker", o."maker"),
      'legacy-migrated',
      COALESCE(c."createdAt", CURRENT_TIMESTAMP)
    FROM "Cancellation_legacy" c
    JOIN "Order" o
      ON o."orderHash" = decode(replace(c."orderHash", '0x', ''), 'hex');

    ALTER TABLE "Cancellation"
      ADD CONSTRAINT "Cancellation_orderId_fkey"
      FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

    DROP TABLE IF EXISTS "Trade_legacy";
    DROP TABLE IF EXISTS "Cancellation_legacy";
    DROP TABLE IF EXISTS "OpenOrder";
  END IF;
END $$;
