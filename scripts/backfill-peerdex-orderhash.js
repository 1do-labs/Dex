const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');
const { hashTypedData } = require('viem');

const prisma = new PrismaClient();
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

const ORDER_TYPES = {
  TokenForTokenOrder: [
    { name: 'tokenIn', type: 'address' },
    { name: 'tokenOut', type: 'address' },
    { name: 'amountIn', type: 'uint256' },
    { name: 'amountOut', type: 'uint256' },
    { name: 'expiry', type: 'uint256' },
    { name: 'nonce', type: 'uint256' },
  ],
  NativeForTokenOrder: [
    { name: 'erc20', type: 'address' },
    { name: 'nativeAmount', type: 'uint256' },
    { name: 'tokenAmount', type: 'uint256' },
    { name: 'expiry', type: 'uint256' },
    { name: 'nonce', type: 'uint256' },
  ],
  TokenForNativeOrder: [
    { name: 'erc20', type: 'address' },
    { name: 'nativeAmount', type: 'uint256' },
    { name: 'tokenAmount', type: 'uint256' },
    { name: 'expiry', type: 'uint256' },
    { name: 'nonce', type: 'uint256' },
  ],
};

const getOrderKind = (tokenIn, tokenOut) => {
  const inLower = String(tokenIn).toLowerCase();
  const outLower = String(tokenOut).toLowerCase();
  if (inLower === ZERO_ADDRESS && outLower === ZERO_ADDRESS) {
    throw new Error('PeerDex does not support native/native orders');
  }
  if (inLower === ZERO_ADDRESS) return 'native_for_token';
  if (outLower === ZERO_ADDRESS) return 'token_for_native';
  return 'token_for_token';
};

const buildTypedOrder = (order) => {
  const kind = getOrderKind(order.tokenIn, order.tokenOut);
  if (kind === 'token_for_token') {
    return {
      kind,
      primaryType: 'TokenForTokenOrder',
      types: { TokenForTokenOrder: ORDER_TYPES.TokenForTokenOrder },
      message: {
        tokenIn: order.tokenIn,
        tokenOut: order.tokenOut,
        amountIn: order.amountIn,
        amountOut: order.amountOut,
        expiry: order.expiry,
        nonce: BigInt(order.nonce),
      },
    };
  }
  if (kind === 'native_for_token') {
    return {
      kind,
      primaryType: 'NativeForTokenOrder',
      types: { NativeForTokenOrder: ORDER_TYPES.NativeForTokenOrder },
      message: {
        erc20: order.tokenOut,
        nativeAmount: order.amountIn,
        tokenAmount: order.amountOut,
        expiry: order.expiry,
        nonce: BigInt(order.nonce),
      },
    };
  }
  return {
    kind,
    primaryType: 'TokenForNativeOrder',
    types: { TokenForNativeOrder: ORDER_TYPES.TokenForNativeOrder },
    message: {
      erc20: order.tokenIn,
      nativeAmount: order.amountOut,
      tokenAmount: order.amountIn,
      expiry: order.expiry,
      nonce: BigInt(order.nonce),
    },
  };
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

  const existingTables = await prisma.$queryRawUnsafe(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name IN ('OpenOrder', 'Order')",
  );
  const tableNames = new Set((existingTables || []).map((row) => row.table_name));
  if (!tableNames.has('OpenOrder')) {
    throw new Error('OpenOrder table not found. Run the current Prisma migrations for the standalone PeerDex app first.');
  }

  const orders = await prisma.openOrder.findMany({
    select: {
      maker: true,
      tokenIn: true,
      tokenOut: true,
      amountIn: true,
      amountOut: true,
      expiry: true,
      nonce: true,
      chainId: true,
      orderHash: true,
    },
  });

  let updated = 0;
  for (const order of orders) {
    const typedOrder = buildTypedOrder(order);
    const eip712Hash = hashTypedData({
      domain: {
        name: 'PeerDex Order',
        version: '1',
        chainId: BigInt(order.chainId),
        verifyingContract: order.maker,
      },
      types: typedOrder.types,
      primaryType: typedOrder.primaryType,
      message: typedOrder.message,
    });
    const eip712Buffer = toBuffer(eip712Hash);
    const currentHash = normalizeBuffer(Buffer.from(order.orderHash.slice(2), 'hex'));
    const needsHashUpdate =
      !currentHash || Buffer.compare(currentHash, eip712Buffer) !== 0;
    if (!needsHashUpdate) continue;

    await prisma.openOrder.update({
      where: { orderHash: order.orderHash },
      data: {
        orderHash: eip712Hash,
      },
    });
    updated += 1;
  }

  console.log(`Backfilled ${updated} open orders with current EIP-712 orderHash`);
};

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
