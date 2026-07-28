import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { decodeEventLog, isAddress, parseAbiItem } from 'viem';
import { prisma } from '@/server/prisma';
import { getPrismaSchemaMismatchMessage } from '@/server/prisma-error';
import { RUNTIME_CONFIG } from '@/runtimeConfig';
import {
  applyOrderCancellation,
  applyOrderFill,
  normalizeAddress,
} from '@/server/dex-order-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TOKEN_FOR_TOKEN_FILLED_EVENT = parseAbiItem(
  'event TokenForTokenOrderFilled(bytes32 indexed orderHash, address indexed buyer)',
);
const NATIVE_FOR_TOKEN_FILLED_EVENT = parseAbiItem(
  'event NativeForTokenOrderFilled(bytes32 indexed orderHash, address indexed buyer)',
);
const TOKEN_FOR_NATIVE_FILLED_EVENT = parseAbiItem(
  'event TokenForNativeOrderFilled(bytes32 indexed orderHash, address indexed buyer)',
);
const TOKEN_FOR_TOKEN_CANCELLED_EVENT = parseAbiItem(
  'event TokenForTokenOrderCancelled(bytes32 indexed orderHash)',
);
const NATIVE_FOR_TOKEN_CANCELLED_EVENT = parseAbiItem(
  'event NativeForTokenOrderCancelled(bytes32 indexed orderHash)',
);
const TOKEN_FOR_NATIVE_CANCELLED_EVENT = parseAbiItem(
  'event TokenForNativeOrderCancelled(bytes32 indexed orderHash)',
);

type DecodedWebhookEvent =
  | { eventName: 'TokenForTokenOrderFilled'; args: { orderHash: `0x${string}`; buyer: `0x${string}` } }
  | { eventName: 'NativeForTokenOrderFilled'; args: { orderHash: `0x${string}`; buyer: `0x${string}` } }
  | { eventName: 'TokenForNativeOrderFilled'; args: { orderHash: `0x${string}`; buyer: `0x${string}` } }
  | { eventName: 'TokenForTokenOrderCancelled'; args: { orderHash: `0x${string}` } }
  | { eventName: 'NativeForTokenOrderCancelled'; args: { orderHash: `0x${string}` } }
  | { eventName: 'TokenForNativeOrderCancelled'; args: { orderHash: `0x${string}` } };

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

const normalizeLogRecord = (log: any, payload: any) => ({
  address: log?.address ?? log?.account?.address,
  data: log?.data,
  topics: log?.topics,
  logIndex: log?.logIndex ?? log?.index,
  transactionHash: log?.transactionHash ?? log?.transaction?.hash,
  blockNumber: log?.blockNumber ?? payload?.data?.block?.number ?? payload?.event?.data?.block?.number,
});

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

const verifyAlchemySignature = (rawBody: string, signature: string | null, authToken: string) => {
  const normalized = normalizeAlchemySignature(signature);
  if (!normalized) return false;
  const digest = crypto.createHmac('sha256', authToken).update(rawBody, 'utf8').digest('hex');
  if (normalized.length !== digest.length) return false;
  return crypto.timingSafeEqual(Buffer.from(normalized), Buffer.from(digest));
};

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signingKeysRaw =
      process.env.ALCHEMY_WEBHOOK_SIGNING_KEYS || process.env.ALCHEMY_WEBHOOK_SIGNING_KEY || '';
    const signingKeys = signingKeysRaw
      .split(',')
      .map((key) => key.trim())
      .filter(Boolean);
    if (signingKeys.length > 0) {
      const signature = req.headers.get('x-alchemy-signature');
      const isValid = signingKeys.some((key) => verifyAlchemySignature(rawBody, signature, key));
      if (!isValid) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
    }

    const payload = rawBody ? JSON.parse(rawBody) : {};
    const logs = normalizeLogs(payload);
    if (!Array.isArray(logs) || logs.length === 0) {
      return NextResponse.json({ ok: true, processed: 0 });
    }

    const chainId = Number(req.nextUrl.searchParams.get('chainId') || RUNTIME_CONFIG.CHAIN_ID || 11155111);
    const logicRaw = req.nextUrl.searchParams.get('logic') || RUNTIME_CONFIG.CONTRACTS.dex || '';
    const logic = logicRaw && isAddress(logicRaw) ? normalizeAddress(logicRaw) : null;

    let filledCount = 0;
    let cancelledCount = 0;
    let tradeCount = 0;
    let missingCount = 0;
    let latestBlock: bigint | null = null;

    for (const raw of logs) {
      const log = normalizeLogRecord(raw?.log ?? raw, payload);
      if (!log?.data || !log?.topics) continue;

      const decoded = (() => {
        try {
          const topics =
            Array.isArray(log.topics) && log.topics.length > 0
              ? (log.topics as [`0x${string}`, ...`0x${string}`[]])
              : null;
          if (!topics) {
            return null;
          }
          return decodeEventLog({
            abi: [
              TOKEN_FOR_TOKEN_FILLED_EVENT,
              NATIVE_FOR_TOKEN_FILLED_EVENT,
              TOKEN_FOR_NATIVE_FILLED_EVENT,
              TOKEN_FOR_TOKEN_CANCELLED_EVENT,
              NATIVE_FOR_TOKEN_CANCELLED_EVENT,
              TOKEN_FOR_NATIVE_CANCELLED_EVENT,
            ],
            data: log.data as `0x${string}`,
            topics,
          }) as DecodedWebhookEvent;
        } catch {
          return null;
        }
      })();

      if (!decoded) continue;

      if (
        typeof log.blockNumber === 'string' ||
        typeof log.blockNumber === 'number' ||
        typeof log.blockNumber === 'bigint'
      ) {
        const blockNumber = BigInt(log.blockNumber);
        if (latestBlock === null || blockNumber > latestBlock) {
          latestBlock = blockNumber;
        }
      }

      const createdAt = new Date();
      const maker = typeof log.address === 'string' && isAddress(log.address)
        ? normalizeAddress(log.address)
        : null;

      if (decoded.eventName.endsWith('Filled')) {
        const args = decoded.args as { orderHash: `0x${string}`; buyer: `0x${string}` };
        const result = await applyOrderFill({
          orderHash: args.orderHash,
          filler: args.buyer,
          txHash: log.transactionHash || undefined,
          createdAt,
          logic,
          maker,
          chainId,
        });
        if (result === 'missing') {
          missingCount += 1;
        } else if (result === 'filled') {
          filledCount += 1;
          tradeCount += 1;
        }
      }

      if (decoded.eventName.endsWith('Cancelled')) {
        const args = decoded.args as { orderHash: `0x${string}` };
        const result = await applyOrderCancellation({
          orderHash: args.orderHash,
          createdAt,
          logic,
          maker,
          chainId,
        });
        if (result === 'missing') {
          missingCount += 1;
        } else if (result === 'cancelled') {
          cancelledCount += 1;
        }
      }
    }

    if (latestBlock !== null) {
      const stateId = logic ? `dex:${chainId}:${logic}` : `dex:${chainId}:any`;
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
        cancelled: cancelledCount,
        trades: tradeCount,
        missing: missingCount,
      },
    });
  } catch (error: any) {
    console.error('[api/dex/webhook] error', error);
    const message = getPrismaSchemaMismatchMessage(error) || error?.message || 'Server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
