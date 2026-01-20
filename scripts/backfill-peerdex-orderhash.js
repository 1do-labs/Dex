const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');
const { encodeAbiParameters, hashTypedData, keccak256, toBytes } = require('viem');

const prisma = new PrismaClient();

const SIGNED_ORDER_TYPE_STRING =
  'SignedOrder(address makerWallet,address tokenIn,address tokenOut,uint256 amountIn,uint256 amountOut,uint256 expiry,uint256 nonce)';
const SIGNED_ORDER_TYPEHASH = keccak256(toBytes(SIGNED_ORDER_TYPE_STRING));

const SIGNED_ORDER_TYPES = {
  EIP712Domain: [
    { name: 'name', type: 'string' },
    { name: 'version', type: 'string' },
    { name: 'chainId', type: 'uint256' },
    { name: 'verifyingContract', type: 'address' },
  ],
  SignedOrder: [
    { name: 'makerWallet', type: 'address' },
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

const hashSignedOrderStruct = (message) =>
  keccak256(
    encodeAbiParameters(
      [
        { name: 'typeHash', type: 'bytes32' },
        { name: 'makerWallet', type: 'address' },
        { name: 'tokenIn', type: 'address' },
        { name: 'tokenOut', type: 'address' },
        { name: 'amountIn', type: 'uint256' },
        { name: 'amountOut', type: 'uint256' },
        { name: 'expiry', type: 'uint256' },
        { name: 'nonce', type: 'uint256' },
      ],
      [
        SIGNED_ORDER_TYPEHASH,
        message.makerWallet,
        message.tokenIn,
        message.tokenOut,
        message.amountIn,
        message.amountOut,
        message.expiry,
        message.nonce,
      ],
    ),
  );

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
      makerWallet: order.maker,
      tokenIn: order.tokenIn,
      tokenOut: order.tokenOut,
      amountIn: order.amountIn,
      amountOut: order.amountOut,
      expiry: order.expiry,
      nonce: BigInt(order.nonce),
    };
    const structHash = hashSignedOrderStruct(message);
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
    const structBuffer = toBuffer(structHash);
    const currentHash = normalizeBuffer(order.orderHash);
    const needsHashUpdate =
      !currentHash || Buffer.compare(currentHash, structBuffer) !== 0;
    const meta = order.meta && typeof order.meta === 'object' ? order.meta : {};
    const needsMetaUpdate = meta.eip712Hash !== eip712Hash;
    if (!needsHashUpdate && !needsMetaUpdate) continue;

    await prisma.order.update({
      where: { id: order.id },
      data: {
        orderHash: structBuffer,
        meta: {
          ...meta,
          eip712Hash,
        },
      },
    });
    updated += 1;
  }

  console.log(`Backfilled ${updated} orders with structHash + eip712Hash`);
};

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
