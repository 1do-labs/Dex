import { OrderStatus } from '@prisma/client';
import type { Prisma } from '@prisma/client';
import { bytesToHex, getAddress } from 'viem';
import { prisma as prismaClient } from '@/server/prisma';
import { hashDexSettlementOrder } from '@/lib/dexOrder';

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
  meta?: Prisma.InputJsonValue;
  createdAt?: Date;
};

type TerminalResult = 'filled' | 'cancelled' | 'missing' | 'ignored';

type SharedOrderRecord = {
  id: string;
  maker: string;
  chainId: number;
  logic: string | null;
  tokenIn: string;
  tokenOut: string;
  amountIn: bigint;
  amountOut: bigint;
  expiry: bigint;
  nonce: string;
  orderHash: Uint8Array;
  createdAt: Date;
  status?: OrderStatus;
};

type TradeRecord = {
  id: string;
  filler: string;
  fillIn: bigint;
  fillOut: bigint;
  txHash: string | null;
  createdAt: Date;
  order: SharedOrderRecord;
};

type CancellationRecord = {
  id: string;
  canceller: string;
  createdAt: Date;
  order: SharedOrderRecord;
};

type JsonSignature = Prisma.JsonValue | null;
type TerminalOrderRecord = Prisma.OrderGetPayload<{
  include: {
    trades: true;
    cancellations: true;
  };
}>;

export const normalizeHex = (value: string): `0x${string}` =>
  (value.startsWith('0x') ? value : `0x${value}`).toLowerCase() as `0x${string}`;

export const normalizeAddress = (value: string) => getAddress(value);

export const normalizePair = (tokenA: string, tokenB: string) => {
  const a = normalizeAddress(tokenA);
  const b = normalizeAddress(tokenB);
  return a < b ? [a, b] : [b, a];
};

export const orderHashToBytes = (value: string) =>
  Buffer.from(normalizeHex(value).slice(2), 'hex');

export const orderHashToHex = (value: Uint8Array) => normalizeHex(bytesToHex(value));

export const buildStoredOrder = (order: StoredOrderShape) => ({
  orderHash: normalizeHex(order.orderHash),
  maker: normalizeAddress(order.maker),
  chainId: order.chainId,
  logic: normalizeAddress(order.logic),
  tokenIn: normalizeAddress(order.tokenIn),
  tokenOut: normalizeAddress(order.tokenOut),
  amountIn: order.amountIn,
  amountOut: order.amountOut,
  expiry: order.expiry,
  nonce: order.nonce,
  ...(order.createdAt ? { createdAt: order.createdAt } : {}),
});

export const buildPairFilters = (tokenA: string, tokenB: string) => {
  const a = normalizeAddress(tokenA);
  const b = normalizeAddress(tokenB);
  return {
    OR: [
      { tokenIn: a, tokenOut: b },
      { tokenIn: b, tokenOut: a },
    ],
  };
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
};

const normalizeStoredSignature = (value: JsonSignature) => {
  if (typeof value === 'string') {
    return normalizeHex(value);
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const nested = (value as Record<string, unknown>).signature;
    if (typeof nested === 'string') {
      return normalizeHex(nested);
    }
  }
  return null;
};

const mapSharedOrder = (record: SharedOrderRecord) => ({
  id: orderHashToHex(record.orderHash),
  orderHash: orderHashToHex(record.orderHash),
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
  record: SharedOrderRecord & { signature: JsonSignature },
  nowSec: bigint,
) => {
  const signature = normalizeStoredSignature(record.signature);
  const status =
    record.status === OrderStatus.expired || (record.expiry > 0n && record.expiry <= nowSec)
      ? 'expired'
      : 'open';

  return {
    ...mapSharedOrder(record),
    signature: signature ?? record.signature,
    status,
  };
};

export const mapTradeToApi = (record: TradeRecord) => ({
  ...mapSharedOrder(record.order),
  id: record.id,
  tradeId: record.id,
  filler: record.filler,
  fillIn: record.fillIn.toString(),
  fillOut: record.fillOut.toString(),
  status: 'filled',
  txHash: record.txHash,
  createdAt: record.createdAt,
});

export const mapCancellationToApi = (record: CancellationRecord) => ({
  ...mapSharedOrder(record.order),
  id: record.id,
  cancellationId: record.id,
  canceller: record.canceller,
  status: 'cancelled',
  createdAt: record.createdAt,
});

export async function upsertOpenOrder(order: StoredOrderShape) {
  const data = buildStoredOrder(order);
  const signature = order.signature ? normalizeHex(order.signature) : null;
  if (!signature) {
    throw new Error('signature is required for open orders');
  }

  const existing = await prismaClient.order.findUnique({
    where: { orderHash: orderHashToBytes(data.orderHash) },
    select: {
      id: true,
      status: true,
    },
  });

  if (existing?.status === OrderStatus.filled || existing?.status === OrderStatus.cancelled) {
    throw new Error('Order already closed');
  }

  const record = await prismaClient.order.upsert({
    where: { orderHash: orderHashToBytes(data.orderHash) },
    create: {
      maker: data.maker,
      chainId: data.chainId,
      logic: data.logic,
      tokenIn: data.tokenIn,
      tokenOut: data.tokenOut,
      amountIn: data.amountIn,
      amountOut: data.amountOut,
      expiry: data.expiry,
      nonce: data.nonce,
      orderHash: orderHashToBytes(data.orderHash),
      signature,
      ...(order.meta ? { meta: order.meta } : {}),
      status: OrderStatus.open,
      lastSeen: data.createdAt ?? new Date(),
      ...(data.createdAt ? { createdAt: data.createdAt } : {}),
    },
    update: {
      signature,
      ...(order.meta ? { meta: order.meta } : {}),
      lastSeen: new Date(),
    },
    select: {
      orderHash: true,
    },
  });

  return {
    orderHash: orderHashToHex(record.orderHash),
  };
}

export async function applyOrderFill(params: {
  orderHash: string;
  filler: string;
  txHash?: string | null;
  createdAt?: Date;
  logic?: string | null;
  maker?: string | null;
  chainId?: number;
}): Promise<TerminalResult> {
  const orderHash = normalizeHex(params.orderHash);
  const expectedLogic = params.logic ? normalizeAddress(params.logic) : null;
  const filler = normalizeAddress(params.filler);
  const txHash = params.txHash ? normalizeHex(params.txHash) : null;
  const createdAt = params.createdAt ?? new Date();

  return prismaClient.$transaction(async (tx) => {
    let order = await tx.order.findUnique({
      where: { orderHash: orderHashToBytes(orderHash) },
      include: {
        trades: true,
        cancellations: true,
      },
    }) as TerminalOrderRecord | null;

    if (!order && params.maker && Number.isInteger(params.chainId)) {
      const maker = normalizeAddress(params.maker);
      const candidates = await tx.order.findMany({
        where: {
          maker,
          chainId: params.chainId,
          status: OrderStatus.open,
          ...(expectedLogic ? { logic: expectedLogic } : {}),
        },
        include: {
          trades: true,
          cancellations: true,
        },
      }) as TerminalOrderRecord[];
      order = candidates.find((candidate) =>
        hashDexSettlementOrder({
          maker: getAddress(candidate.maker),
          chainId: candidate.chainId,
          tokenIn: getAddress(candidate.tokenIn),
          tokenOut: getAddress(candidate.tokenOut),
          amountIn: candidate.amountIn,
          amountOut: candidate.amountOut,
          expiry: candidate.expiry,
          nonce: BigInt(candidate.nonce),
        }).toLowerCase() === orderHash,
      ) ?? null;
    }

    if (!order) {
      return 'missing';
    }
    if (expectedLogic && order.logic !== expectedLogic) {
      return 'ignored';
    }
    if (order.status === OrderStatus.cancelled || order.cancellations.length > 0) {
      return 'cancelled';
    }

    const existingTrade = order.trades[0] ?? null;
    if (existingTrade) {
      await tx.trade.update({
        where: { id: existingTrade.id },
        data: {
          filler,
          fillIn: order.amountIn,
          fillOut: order.amountOut,
          txHash,
        },
      });
      if (order.status !== OrderStatus.filled) {
        await tx.order.update({
          where: { id: order.id },
          data: {
            status: OrderStatus.filled,
            lastSeen: createdAt,
          },
        });
      }
      return 'filled';
    }

    await tx.trade.create({
      data: {
        orderId: order.id,
        filler,
        fillIn: order.amountIn,
        fillOut: order.amountOut,
        txHash,
        createdAt,
      },
    });
    await tx.order.update({
      where: { id: order.id },
      data: {
        status: OrderStatus.filled,
        lastSeen: createdAt,
      },
    });

    return 'filled';
  });
}

export async function applyOrderCancellation(params: {
  orderHash: string;
  createdAt?: Date;
  logic?: string | null;
  maker?: string | null;
  chainId?: number;
}): Promise<TerminalResult> {
  const orderHash = normalizeHex(params.orderHash);
  const expectedLogic = params.logic ? normalizeAddress(params.logic) : null;
  const createdAt = params.createdAt ?? new Date();

  return prismaClient.$transaction(async (tx) => {
    let order = await tx.order.findUnique({
      where: { orderHash: orderHashToBytes(orderHash) },
      include: {
        trades: true,
        cancellations: true,
      },
    }) as TerminalOrderRecord | null;

    if (!order && params.maker && Number.isInteger(params.chainId)) {
      const maker = normalizeAddress(params.maker);
      const candidates = await tx.order.findMany({
        where: {
          maker,
          chainId: params.chainId,
          status: OrderStatus.open,
          ...(expectedLogic ? { logic: expectedLogic } : {}),
        },
        include: {
          trades: true,
          cancellations: true,
        },
      }) as TerminalOrderRecord[];
      order = candidates.find((candidate) =>
        hashDexSettlementOrder({
          maker: getAddress(candidate.maker),
          chainId: candidate.chainId,
          tokenIn: getAddress(candidate.tokenIn),
          tokenOut: getAddress(candidate.tokenOut),
          amountIn: candidate.amountIn,
          amountOut: candidate.amountOut,
          expiry: candidate.expiry,
          nonce: BigInt(candidate.nonce),
        }).toLowerCase() === orderHash,
      ) ?? null;
    }

    if (!order) {
      return 'missing';
    }
    if (expectedLogic && order.logic !== expectedLogic) {
      return 'ignored';
    }
    if (order.status === OrderStatus.filled || order.trades.length > 0) {
      return 'filled';
    }

    const existingCancellation = order.cancellations[0] ?? null;
    if (!existingCancellation) {
      await tx.cancellation.create({
        data: {
          orderId: order.id,
          canceller: order.maker,
          reason: 'onchain-cancelled',
          createdAt,
        },
      });
    }

    if (order.status !== OrderStatus.cancelled) {
      await tx.order.update({
        where: { id: order.id },
        data: {
          status: OrderStatus.cancelled,
          lastSeen: createdAt,
        },
      });
    }

    return 'cancelled';
  });
}
