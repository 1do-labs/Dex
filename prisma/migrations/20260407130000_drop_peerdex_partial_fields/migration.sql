-- PeerDex is now full-fill-only. Legacy partial-fill bookkeeping must not survive
-- in the offchain order model, otherwise old records can be misread as fillable.

UPDATE "Order"
SET "status" = 'cancelled'
WHERE "status" = 'partial';

ALTER TABLE "Order"
DROP COLUMN "filledIn",
DROP COLUMN "filledOut";

ALTER TABLE "Order"
ALTER COLUMN "status" DROP DEFAULT;

CREATE TYPE "OrderStatus_new" AS ENUM ('open', 'filled', 'cancelled', 'expired');

ALTER TABLE "Order"
ALTER COLUMN "status" TYPE "OrderStatus_new"
USING ("status"::text::"OrderStatus_new");

DROP TYPE "OrderStatus";

ALTER TYPE "OrderStatus_new" RENAME TO "OrderStatus";

ALTER TABLE "Order"
ALTER COLUMN "status" SET DEFAULT 'open';
