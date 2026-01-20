const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const loadEnvFile = (filename) => {
  const filePath = path.join(process.cwd(), filename);
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  content.split('\n').forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) return;
    const key = trimmed.slice(0, eqIndex).trim();
    let value = trimmed.slice(eqIndex + 1).trim();
    if (!key || process.env[key]) return;
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  });
};

const resolveLogic = () => {
  const raw =
    process.env.PEERDEX_LOGIC || process.env.NEXT_PUBLIC_PEERDEX_LOGIC || '';
  if (!raw) return null;
  return raw.startsWith('0x') ? raw : `0x${raw}`;
};

const main = async () => {
  if (!process.env.PEERDEX_LOGIC && !process.env.NEXT_PUBLIC_PEERDEX_LOGIC) {
    loadEnvFile('.env.local');
    loadEnvFile('.env');
  }
  const logic = resolveLogic();
  if (!logic) {
    throw new Error('Missing PEERDEX_LOGIC or NEXT_PUBLIC_PEERDEX_LOGIC');
  }

  const result = await prisma.order.updateMany({
    where: { logic: null },
    data: { logic },
  });

  console.log(`Backfilled ${result.count} orders with logic=${logic}`);
};

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
