TRUNCATE TABLE "Trade", "Cancellation", "Order", "SyncState" RESTART IDENTITY CASCADE;

ALTER TABLE "Order" ALTER COLUMN "status" DROP DEFAULT;

CREATE TYPE "OrderStatus_new" AS ENUM ('open', 'filled', 'cancelled', 'expired');

ALTER TABLE "Order"
ALTER COLUMN "status" TYPE "OrderStatus_new"
USING (
  CASE
    WHEN "status"::text = 'partial' THEN 'filled'::text
    ELSE "status"::text
  END
)::"OrderStatus_new";

ALTER TABLE "Order" ALTER COLUMN "status" SET DEFAULT 'open';

ALTER TABLE "Order" DROP COLUMN "filledIn";
ALTER TABLE "Order" DROP COLUMN "filledOut";

DROP TYPE "OrderStatus";
ALTER TYPE "OrderStatus_new" RENAME TO "OrderStatus";
