import { prisma } from '@/server/prisma';
import { getAddress } from 'viem';

type StoredOrderShape = {
  orderHash: string;
  maker: string;
  chainId: number;
  logic: string;
  tokenIn: string;
  tokenOut: string;
  amountIn: bigint;
  amountOut: bigint;
  expiry: bigint;
  nonce: string;
  signature?: string;
  createdAt?: Date;
};

type TerminalResult = 'filled' | 'cancelled' | 'missing' | 'ignored';

export const normalizeHex = (value: string): `0x${string}` =>
  (value.startsWith('0x') ? value : `0x${value}`).toLowerCase() as `0x${string}`;

export const normalizeAddress = (value: string) => getAddress(value).toLowerCase();

export const normalizePair = (tokenA: string, tokenB: string) => {
  const a = normalizeAddress(tokenA);
  const b = normalizeAddress(tokenB);
  return a < b ? [a, b] : [b, a];
};

export const buildStoredOrder = (order: StoredOrderShape) => {
  const tokenIn = normalizeAddress(order.tokenIn);
  const tokenOut = normalizeAddress(order.tokenOut);
  const [pairToken0, pairToken1] = normalizePair(tokenIn, tokenOut);

  return {
    orderHash: normalizeHex(order.orderHash),
    maker: normalizeAddress(order.maker),
    chainId: order.chainId,
    logic: normalizeAddress(order.logic),
    pairToken0,
    pairToken1,
    tokenIn,
    tokenOut,
    amountIn: order.amountIn,
    amountOut: order.amountOut,
    expiry: order.expiry,
    nonce: order.nonce,
    ...(order.createdAt ? { createdAt: order.createdAt } : {}),
  };
};

export const buildPairFilters = (tokenA: string, tokenB: string) => {
  const [pairToken0, pairToken1] = normalizePair(tokenA, tokenB);
  return { pairToken0, pairToken1 };
};

export const applyDirectionalFilters = (
  filters: Record<string, unknown>,
  tokenIn: string | null,
  tokenOut: string | null,
) => {
  if (tokenIn) {
    filters.tokenIn = normalizeAddress(tokenIn);
  }
  if (tokenOut) {
    filters.tokenOut = normalizeAddress(tokenOut);
  }
  if (tokenIn && tokenOut) {
    Object.assign(filters, buildPairFilters(tokenIn, tokenOut));
  }
};

const mapSharedOrder = (record: {
  orderHash: string;
  maker: string;
  chainId: number;
  logic: string;
  tokenIn: string;
  tokenOut: string;
  amountIn: bigint;
  amountOut: bigint;
  expiry: bigint;
  nonce: string;
  createdAt: Date;
}) => ({
  id: record.orderHash,
  orderHash: record.orderHash,
  maker: record.maker,
  chainId: record.chainId,
  logic: record.logic,
  tokenIn: record.tokenIn,
  tokenOut: record.tokenOut,
  amountIn: record.amountIn.toString(),
  amountOut: record.amountOut.toString(),
  expiry: record.expiry.toString(),
  nonce: record.nonce,
  createdAt: record.createdAt,
});

export const mapOpenOrderToApi = (
  record: {
    orderHash: string;
    maker: string;
    chainId: number;
    logic: string;
    tokenIn: string;
    tokenOut: string;
    amountIn: bigint;
    amountOut: bigint;
    expiry: bigint;
    nonce: string;
    signature: string;
    createdAt: Date;
  },
  nowSec: bigint,
) => {
  const expiry = record.expiry;
  const status = expiry > 0n && expiry <= nowSec ? 'expired' : 'open';
  return {
    ...mapSharedOrder(record),
    signature: record.signature,
    status,
  };
};

export const mapTradeToApi = (record: {
  orderHash: string;
  maker: string;
  filler: string;
  chainId: number;
  logic: string;
  tokenIn: string;
  tokenOut: string;
  amountIn: bigint;
  amountOut: bigint;
  expiry: bigint;
  nonce: string;
  txHash: string | null;
  createdAt: Date;
}) => ({
  ...mapSharedOrder(record),
  id: record.orderHash,
  filler: record.filler,
  fillIn: record.amountIn.toString(),
  fillOut: record.amountOut.toString(),
  status: 'filled',
  txHash: record.txHash,
});

export const mapCancellationToApi = (
  record: {
    orderHash: string;
    maker: string;
    chainId: number;
    logic: string;
    tokenIn: string;
    tokenOut: string;
    amountIn: bigint;
    amountOut: bigint;
    expiry: bigint;
    nonce: string;
    createdAt: Date;
  },
) => ({
  ...mapSharedOrder(record),
  status: 'cancelled',
});

export async function upsertOpenOrder(order: StoredOrderShape) {
  const data = buildStoredOrder(order);
  const signature = order.signature ? normalizeHex(order.signature) : null;
  if (!signature) {
    throw new Error('signature is required for open orders');
  }

  const [existingTrade, existingCancellation] = await Promise.all([
    prisma.trade.findUnique({
      where: { orderHash: data.orderHash },
      select: { orderHash: true },
    }),
    prisma.cancellation.findUnique({
      where: { orderHash: data.orderHash },
      select: { orderHash: true },
    }),
  ]);

  if (existingTrade || existingCancellation) {
    throw new Error('Order already closed');
  }

  return prisma.openOrder.upsert({
    where: { orderHash: data.orderHash },
    create: {
      ...data,
      signature,
    },
    update: {
      signature,
    },
    select: {
      orderHash: true,
    },
  });
}

export async function applyOrderFill(params: {
  orderHash: string;
  filler: string;
  txHash?: string | null;
  createdAt?: Date;
  logic?: string | null;
}): Promise<TerminalResult> {
  const orderHash = normalizeHex(params.orderHash);
  const expectedLogic = params.logic ? normalizeAddress(params.logic) : null;
  const openOrder = await prisma.openOrder.findUnique({
    where: { orderHash },
  });

  if (!openOrder) {
    const [existingTrade, existingCancellation] = await Promise.all([
      prisma.trade.findUnique({ where: { orderHash }, select: { orderHash: true } }),
      prisma.cancellation.findUnique({ where: { orderHash }, select: { orderHash: true } }),
    ]);
    if (existingTrade) return 'filled';
    if (existingCancellation) return 'cancelled';
    return 'missing';
  }

  if (expectedLogic && openOrder.logic !== expectedLogic) {
    return 'ignored';
  }

  await prisma.$transaction([
    prisma.trade.upsert({
      where: { orderHash },
      create: {
        orderHash,
        maker: openOrder.maker,
        filler: normalizeAddress(params.filler),
        chainId: openOrder.chainId,
        logic: openOrder.logic,
        pairToken0: openOrder.pairToken0,
        pairToken1: openOrder.pairToken1,
        tokenIn: openOrder.tokenIn,
        tokenOut: openOrder.tokenOut,
        amountIn: openOrder.amountIn,
        amountOut: openOrder.amountOut,
        expiry: openOrder.expiry,
        nonce: openOrder.nonce,
        txHash: params.txHash ? normalizeHex(params.txHash) : null,
        createdAt: params.createdAt ?? new Date(),
      },
      update: {
        filler: normalizeAddress(params.filler),
        txHash: params.txHash ? normalizeHex(params.txHash) : null,
      },
    }),
    prisma.openOrder.deleteMany({
      where: { orderHash },
    }),
  ]);

  return 'filled';
}

export async function applyOrderCancellation(params: {
  orderHash: string;
  createdAt?: Date;
  logic?: string | null;
}): Promise<TerminalResult> {
  const orderHash = normalizeHex(params.orderHash);
  const expectedLogic = params.logic ? normalizeAddress(params.logic) : null;
  const openOrder = await prisma.openOrder.findUnique({
    where: { orderHash },
  });

  if (!openOrder) {
    const [existingTrade, existingCancellation] = await Promise.all([
      prisma.trade.findUnique({ where: { orderHash }, select: { orderHash: true } }),
      prisma.cancellation.findUnique({ where: { orderHash }, select: { orderHash: true } }),
    ]);
    if (existingTrade) return 'filled';
    if (existingCancellation) return 'cancelled';
    return 'missing';
  }

  if (expectedLogic && openOrder.logic !== expectedLogic) {
    return 'ignored';
  }

  await prisma.$transaction([
    prisma.cancellation.upsert({
      where: { orderHash },
      create: {
        orderHash,
        maker: openOrder.maker,
        chainId: openOrder.chainId,
        logic: openOrder.logic,
        pairToken0: openOrder.pairToken0,
        pairToken1: openOrder.pairToken1,
        tokenIn: openOrder.tokenIn,
        tokenOut: openOrder.tokenOut,
        amountIn: openOrder.amountIn,
        amountOut: openOrder.amountOut,
        expiry: openOrder.expiry,
        nonce: openOrder.nonce,
        createdAt: params.createdAt ?? new Date(),
      },
      update: {},
    }),
    prisma.openOrder.deleteMany({
      where: { orderHash },
    }),
  ]);

  return 'cancelled';
}
