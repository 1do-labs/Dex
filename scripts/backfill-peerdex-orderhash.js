const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');
const { hashTypedData } = require('viem');

const prisma = new PrismaClient();

const SIGNED_ORDER_TYPES = {
  SignedOrder: [
    { name: 'tokenIn', type: 'address' },
    { name: 'tokenOut', type: 'address' },
    { name: 'amountIn', type: 'uint256' },
    { name: 'amountOut', type: 'uint256' },
    { name: 'expiry', type: 'uint256' },
    { name: 'nonce', type: 'uint256' },
  ],
};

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

const toBuffer = (hash) => Buffer.from(hash.slice(2), 'hex');
const normalizeBuffer = (value) => {
  if (!value) return null;
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) return Buffer.from(value);
  if (Array.isArray(value)) return Buffer.from(value);
  return null;
};

const main = async () => {
  if (!process.env.DATABASE_URL) {
    loadEnvFile('.env.local');
    loadEnvFile('.env');
  }

  const orders = await prisma.order.findMany({
    select: {
      id: true,
      maker: true,
      tokenIn: true,
      tokenOut: true,
      amountIn: true,
      amountOut: true,
      expiry: true,
      nonce: true,
      chainId: true,
      orderHash: true,
      meta: true,
    },
  });

  let updated = 0;
  for (const order of orders) {
    const message = {
      tokenIn: order.tokenIn,
      tokenOut: order.tokenOut,
      amountIn: order.amountIn,
      amountOut: order.amountOut,
      expiry: order.expiry,
      nonce: BigInt(order.nonce),
    };
    const eip712Hash = hashTypedData({
      domain: {
        name: 'PeerDex Order',
        version: '1',
        chainId: BigInt(order.chainId),
        verifyingContract: order.maker,
      },
      types: SIGNED_ORDER_TYPES,
      primaryType: 'SignedOrder',
      message,
    });
    const eip712Buffer = toBuffer(eip712Hash);
    const currentHash = normalizeBuffer(order.orderHash);
    const needsHashUpdate =
      !currentHash || Buffer.compare(currentHash, eip712Buffer) !== 0;
    const meta = order.meta && typeof order.meta === 'object' ? order.meta : {};
    const needsMetaUpdate = meta.eip712Hash !== eip712Hash;
    if (!needsHashUpdate && !needsMetaUpdate) continue;

    await prisma.order.update({
      where: { id: order.id },
      data: {
        orderHash: eip712Buffer,
        meta: {
          ...meta,
          eip712Hash,
        },
      },
    });
    updated += 1;
  }

  console.log(`Backfilled ${updated} orders with current EIP-712 orderHash`);
};

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
