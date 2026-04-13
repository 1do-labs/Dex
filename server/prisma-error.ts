import { Prisma } from '@prisma/client';

const schemaMismatchMessage =
  'Database schema is out of sync with this deployment. Run `npx prisma migrate deploy` against the target database, then redeploy so `prisma generate` rebuilds the Prisma client.';

export const getPrismaSchemaMismatchMessage = (error: unknown) => {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2022') {
    return schemaMismatchMessage;
  }

  const message = error instanceof Error ? error.message : '';
  if (message.includes('does not exist in the current database')) {
    return schemaMismatchMessage;
  }

  return null;
};
