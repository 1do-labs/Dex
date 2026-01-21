import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { decodeEventLog, getAddress, isAddress, parseAbiItem } from 'viem';
import { prisma } from '@/server/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SIGNED_ORDER_FILLED_EVENT = parseAbiItem(
  'event SignedOrderFilled(bytes32 indexed orderHash, address indexed buyerWallet, address indexed recipient, uint256 amountIn, uint256 amountOut, uint256 remainingIn)',
);
const SIGNED_ORDER_CANCELLED_EVENT = parseAbiItem(
  'event SignedOrderCancelled(bytes32 indexed orderHash, address indexed maker)',
);

const toBytes = (hash: `0x${string}`) => Buffer.from(hash.slice(2), 'hex');

const parseBlockNumber = (value: unknown): bigint | null => {
  if (typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return BigInt(value);
  if (typeof value === 'string') {
    try {
      if (value.startsWith('0x')) return BigInt(value);
      return BigInt(Number(value));
    } catch {
      return null;
    }
  }
  return null;
};

const normalizeLogs = (payload: any) => {
  if (Array.isArray(payload?.event?.logs)) return payload.event.logs;
  if (Array.isArray(payload?.event?.activity)) {
    return payload.event.activity.map((item: any) => item?.log ?? item);
  }
  if (Array.isArray(payload?.logs)) return payload.logs;
  if (Array.isArray(payload?.activity)) {
    return payload.activity.map((item: any) => item?.log ?? item);
  }
  if (Array.isArray(payload?.data?.block?.logs)) return payload.data.block.logs;
  if (Array.isArray(payload?.event?.data?.block?.logs)) return payload.event.data.block.logs;
  return [];
};

const normalizeLogRecord = (log: any, payload: any) => {
  const blockNumber =
    log?.blockNumber ??
    payload?.data?.block?.number ??
    payload?.event?.data?.block?.number;
  return {
    data: log?.data,
    topics: log?.topics,
    logIndex: log?.logIndex ?? log?.index,
    transactionHash: log?.transactionHash ?? log?.transaction?.hash,
    blockNumber,
    address: log?.address ?? log?.account?.address,
  };
};

const normalizeAlchemySignature = (signature: string | null) => {
  if (!signature) return '';
  const raw = signature.trim();
  if (!raw) return '';
  if (raw.includes(',')) {
    const parts = raw.split(',');
    for (const part of parts) {
      const trimmed = part.trim();
      if (trimmed.startsWith('v1=')) return trimmed.slice(3).toLowerCase();
    }
  }
  if (raw.includes('=')) {
    return raw.split('=').pop()?.trim().toLowerCase() || '';
  }
  return raw.startsWith('0x') ? raw.slice(2).toLowerCase() : raw.toLowerCase();
};

const normalizeLogIndex = (value: unknown): string | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'string') {
    if (!value) return null;
    try {
      return value.startsWith('0x') ? BigInt(value).toString() : value;
    } catch {
      return value;
    }
  }
  return null;
};

const buildLogSuffix = (log: { logIndex?: unknown; data?: string; topics?: string[] }) => {
  const index = normalizeLogIndex(log.logIndex);
  if (index !== null) return index;
  const hashSource = JSON.stringify({
    data: log.data || '',
    topics: log.topics || [],
  });
  return crypto.createHash('sha256').update(hashSource, 'utf8').digest('hex').slice(0, 16);
};

const verifyAlchemySignature = (
  rawBody: string,
  signature: string | null,
  authToken: string,
) => {
  const normalized = normalizeAlchemySignature(signature);
  if (!normalized) return false;
  const digest = crypto
    .createHmac('sha256', authToken)
    .update(rawBody, 'utf8')
    .digest('hex');
  if (normalized.length !== digest.length) return false;
  return crypto.timingSafeEqual(Buffer.from(normalized), Buffer.from(digest));
};

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signingKeysRaw =
      process.env.ALCHEMY_WEBHOOK_SIGNING_KEYS ||
      process.env.ALCHEMY_WEBHOOK_SIGNING_KEY ||
      '';
    const signingKeys = signingKeysRaw
      .split(',')
      .map((key) => key.trim())
      .filter(Boolean);
    if (signingKeys.length > 0) {
      const signature = req.headers.get('x-alchemy-signature');
      const isValid = signingKeys.some((key) =>
        verifyAlchemySignature(rawBody, signature, key),
      );
      if (!isValid) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
    } else {
      const secret = process.env.PEERDEX_WEBHOOK_SECRET || '';
      if (secret) {
        const provided =
          req.headers.get('x-webhook-secret') ||
          req.headers.get('x-peerdex-webhook') ||
          '';
        if (provided !== secret) {
          return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
      }
    }

    const payload = rawBody ? JSON.parse(rawBody) : {};
    const logs = normalizeLogs(payload);
    if (!Array.isArray(logs) || logs.length === 0) {
      return NextResponse.json({ ok: true, processed: 0 });
    }

    const chainIdRaw =
      req.nextUrl.searchParams.get('chainId') ||
      process.env.NEXT_PUBLIC_CHAIN_ID ||
      '11155111';
    const chainId = Number(chainIdRaw);
    const logicRaw =
      req.nextUrl.searchParams.get('logic') ||
      process.env.PEERDEX_LOGIC ||
      process.env.NEXT_PUBLIC_PEERDEX_LOGIC ||
      '';
    const logic = logicRaw && isAddress(logicRaw) ? getAddress(logicRaw) : null;

    let filledCount = 0;
    let partialCount = 0;
    let cancelledCount = 0;
    let tradeCount = 0;
    let missingCount = 0;
    let latestBlock: bigint | null = null;

    for (const raw of logs) {
      const log = normalizeLogRecord(raw?.log ?? raw, payload);
      if (!log?.data || !log?.topics) continue;

      const decoded = (() => {
        try {
          return decodeEventLog({
            abi: [SIGNED_ORDER_FILLED_EVENT, SIGNED_ORDER_CANCELLED_EVENT],
            data: log.data as `0x${string}`,
            topics: log.topics as `0x${string}`[],
          });
        } catch {
          return null;
        }
      })();

      if (!decoded) continue;

      const blockNumber = parseBlockNumber(log.blockNumber);
      if (blockNumber !== null) {
        if (latestBlock === null || blockNumber > latestBlock) {
          latestBlock = blockNumber;
        }
      }

      if (decoded.eventName === 'SignedOrderFilled') {
        const args = decoded.args as {
          orderHash: `0x${string}`;
          buyerWallet: `0x${string}`;
          amountIn: bigint;
          amountOut: bigint;
          remainingIn: bigint;
        };
        if (!args?.orderHash) continue;

        const order = await prisma.order.findUnique({
          where: { orderHash: toBytes(args.orderHash) },
        });
        if (!order) {
          missingCount += 1;
          continue;
        }

        const remainingIn = BigInt(args.remainingIn ?? 0n);
        const filledIn = order.amountIn - remainingIn;
        const filledOut =
          order.amountIn > 0n ? (order.amountOut * filledIn) / order.amountIn : 0n;
        const status = remainingIn === 0n ? 'filled' : 'partial';

        const txHash = log.transactionHash || args.orderHash;
        const tradeId = `${txHash}-${buildLogSuffix(log)}`;

        await prisma.$transaction([
          prisma.order.update({
            where: { id: order.id },
            data: {
              status,
              filledIn,
              filledOut,
              lastSeen: new Date(),
            },
          }),
          prisma.trade.upsert({
            where: { id: tradeId },
            create: {
              id: tradeId,
              orderId: order.id,
              filler: getAddress(args.buyerWallet),
              fillIn: BigInt(args.amountIn ?? 0n),
              fillOut: BigInt(args.amountOut ?? 0n),
              txHash: log.transactionHash || undefined,
              createdAt: new Date(),
            },
            update: {},
          }),
        ]);

        tradeCount += 1;
        if (status === 'filled') filledCount += 1;
        else partialCount += 1;
      }

      if (decoded.eventName === 'SignedOrderCancelled') {
        const args = decoded.args as {
          orderHash: `0x${string}`;
          maker: `0x${string}`;
        };
        if (!args?.orderHash) continue;

        const order = await prisma.order.findUnique({
          where: { orderHash: toBytes(args.orderHash) },
        });
        if (!order) {
          missingCount += 1;
          continue;
        }

        const nextStatus = order.status === 'filled' ? order.status : 'cancelled';
        const txHash = log.transactionHash || args.orderHash;
        const cancelId = `${txHash}-${buildLogSuffix(log)}`;

        await prisma.$transaction([
          prisma.order.update({
            where: { id: order.id },
            data: {
              status: nextStatus,
              lastSeen: new Date(),
            },
          }),
          prisma.cancellation.upsert({
            where: { id: cancelId },
            create: {
              id: cancelId,
              orderId: order.id,
              canceller: getAddress(args.maker),
              reason: 'SignedOrderCancelled',
              createdAt: new Date(),
            },
            update: {},
          }),
        ]);

        if (nextStatus === 'cancelled') cancelledCount += 1;
      }
    }

    if (latestBlock !== null) {
      const stateId = logic
        ? `peerdex:${chainId}:${logic.toLowerCase()}`
        : `peerdex:${chainId}:any`;
      await prisma.syncState.upsert({
        where: { id: stateId },
        create: {
          id: stateId,
          chainId,
          logic: logic ?? undefined,
          lastBlock: latestBlock,
        },
        update: {
          lastBlock: latestBlock,
        },
      });
    }

    return NextResponse.json({
      ok: true,
      processed: logs.length,
      counts: {
        filled: filledCount,
        partial: partialCount,
        cancelled: cancelledCount,
        trades: tradeCount,
        missing: missingCount,
      },
    });
  } catch (error: any) {
    console.error('[api/peerdex/webhook] error', error);
    return NextResponse.json(
      { error: error?.message || 'Server error' },
      { status: 500 },
    );
  }
}
