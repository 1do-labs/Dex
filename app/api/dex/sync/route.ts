import { NextRequest, NextResponse } from 'next/server';
import { decodeEventLog, isAddress, parseAbiItem } from 'viem';
import { prisma } from '@/server/prisma';
import { getPrismaSchemaMismatchMessage } from '@/server/prisma-error';
import { getChainClient } from '@/server/chain';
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
const SYNC_EVENT_ABI = [
  TOKEN_FOR_TOKEN_FILLED_EVENT,
  NATIVE_FOR_TOKEN_FILLED_EVENT,
  TOKEN_FOR_NATIVE_FILLED_EVENT,
  TOKEN_FOR_TOKEN_CANCELLED_EVENT,
  NATIVE_FOR_TOKEN_CANCELLED_EVENT,
  TOKEN_FOR_NATIVE_CANCELLED_EVENT,
] as const;

type SyncCounts = {
  filled: number;
  cancelled: number;
  trades: number;
  missing: number;
};

type FilledLogArgs = {
  orderHash: `0x${string}`;
  buyer: `0x${string}`;
};

type CancelledLogArgs = {
  orderHash: `0x${string}`;
};

type DecodedSyncEvent =
  | { eventName: 'TokenForTokenOrderFilled'; args: FilledLogArgs }
  | { eventName: 'NativeForTokenOrderFilled'; args: FilledLogArgs }
  | { eventName: 'TokenForNativeOrderFilled'; args: FilledLogArgs }
  | { eventName: 'TokenForTokenOrderCancelled'; args: CancelledLogArgs }
  | { eventName: 'NativeForTokenOrderCancelled'; args: CancelledLogArgs }
  | { eventName: 'TokenForNativeOrderCancelled'; args: CancelledLogArgs };

const emptyCounts = (): SyncCounts => ({
  filled: 0,
  cancelled: 0,
  trades: 0,
  missing: 0,
});

const parsePositiveInt = (value: string | null, fallback: number) => {
  if (!value) return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.floor(parsed);
};

async function applyFilledLog(
  args: FilledLogArgs,
  txHash: `0x${string}`,
  counts: SyncCounts,
  logic: string | null,
  maker: string | null,
  chainId: number,
  createdAt?: Date,
) {
  const result = await applyOrderFill({
    orderHash: args.orderHash,
    filler: args.buyer,
    txHash,
    createdAt,
    logic,
    maker,
    chainId,
  });
  if (result === 'missing') {
    counts.missing += 1;
    return;
  }
  if (result === 'ignored' || result === 'cancelled') {
    return;
  }
  counts.filled += 1;
  counts.trades += 1;
}

async function applyCancelledLog(
  args: CancelledLogArgs,
  counts: SyncCounts,
  logic: string | null,
  maker: string | null,
  chainId: number,
  createdAt?: Date,
) {
  const result = await applyOrderCancellation({
    orderHash: args.orderHash,
    createdAt,
    logic,
    maker,
    chainId,
  });
  if (result === 'missing') {
    counts.missing += 1;
    return;
  }
  if (result === 'ignored' || result === 'filled') {
    return;
  }
  counts.cancelled += 1;
}

async function syncReceipt(chainId: number, txHash: `0x${string}`, logic: string | null) {
  const client = getChainClient(chainId);
  const receipt = await client.getTransactionReceipt({ hash: txHash });
  const block = await client.getBlock({ blockHash: receipt.blockHash });
  const counts = emptyCounts();
  const createdAt = new Date(Number(block.timestamp) * 1000);

  for (const log of receipt.logs) {
    const topics = (log as typeof log & {
      topics?: [signature: `0x${string}`, ...args: `0x${string}`[]];
    }).topics;
    if (!topics?.length) {
      continue;
    }

    let decoded: DecodedSyncEvent;
    try {
      decoded = decodeEventLog({
        abi: SYNC_EVENT_ABI,
        data: log.data,
        topics,
      }) as DecodedSyncEvent;
    } catch {
      continue;
    }

    switch (decoded.eventName) {
      case 'TokenForTokenOrderFilled':
      case 'NativeForTokenOrderFilled':
      case 'TokenForNativeOrderFilled':
        await applyFilledLog(
          decoded.args,
          receipt.transactionHash,
          counts,
          logic,
          isAddress(log.address) ? normalizeAddress(log.address) : null,
          chainId,
          createdAt,
        );
        break;
      case 'TokenForTokenOrderCancelled':
      case 'NativeForTokenOrderCancelled':
      case 'TokenForNativeOrderCancelled':
        await applyCancelledLog(
          decoded.args,
          counts,
          logic,
          isAddress(log.address) ? normalizeAddress(log.address) : null,
          chainId,
          createdAt,
        );
        break;
    }
  }

  return { counts, receipt };
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const chainId = Number(body.chainId ?? RUNTIME_CONFIG.CHAIN_ID ?? 11155111);
    if (!Number.isInteger(chainId)) {
      return NextResponse.json({ error: 'Invalid chainId' }, { status: 400 });
    }

    const txHashRaw = body.txHash;
    if (typeof txHashRaw !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(txHashRaw)) {
      return NextResponse.json({ error: 'Invalid txHash' }, { status: 400 });
    }

    const logicRaw = body.logic ?? RUNTIME_CONFIG.CONTRACTS.dex ?? '';
    const logic = logicRaw && isAddress(logicRaw) ? normalizeAddress(logicRaw) : null;
    const { counts, receipt } = await syncReceipt(chainId, txHashRaw as `0x${string}`, logic);

    return NextResponse.json({
      ok: true,
      chainId,
      logic,
      txHash: receipt.transactionHash,
      blockNumber: receipt.blockNumber.toString(),
      counts,
    });
  } catch (error: any) {
    console.error('[api/dex/sync] POST error', error);
    const message = getPrismaSchemaMismatchMessage(error) || error?.message || 'Server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = req.nextUrl;
    const chainId = Number(searchParams.get('chainId') || RUNTIME_CONFIG.CHAIN_ID || 11155111);
    if (!Number.isInteger(chainId)) {
      return NextResponse.json({ error: 'Invalid chainId' }, { status: 400 });
    }

    const logicRaw = searchParams.get('logic') || RUNTIME_CONFIG.CONTRACTS.dex || '';
    const logic = logicRaw && isAddress(logicRaw) ? normalizeAddress(logicRaw) : null;

    const client = getChainClient(chainId);
    const latestBlock = await client.getBlockNumber();
    const requestedMaxBlocks = parsePositiveInt(searchParams.get('maxBlocks'), 200);
    const maxBlocks = BigInt(requestedMaxBlocks);
    const maxLogsRange = parsePositiveInt(process.env.ALCHEMY_LOGS_MAX_BLOCKS || '', 10);
    const chunkSize = BigInt(Math.max(1, Math.min(requestedMaxBlocks, maxLogsRange)));
    const fromBlockParam = searchParams.get('fromBlock');

    let fromBlock: bigint;
    const stateId = logic ? `dex:${chainId}:${logic}` : `dex:${chainId}:any`;
    if (fromBlockParam) {
      fromBlock = BigInt(fromBlockParam);
    } else {
      const state = await prisma.syncState.findUnique({ where: { id: stateId } });
      if (state) {
        fromBlock = state.lastBlock + 1n;
      } else if (process.env.DEX_SYNC_FROM_BLOCK) {
        fromBlock = BigInt(process.env.DEX_SYNC_FROM_BLOCK);
      } else {
        const lookback = BigInt(parsePositiveInt(process.env.DEX_SYNC_LOOKBACK || '', 10000));
        fromBlock = latestBlock > lookback ? latestBlock - lookback + 1n : 0n;
      }
    }

    if (fromBlock > latestBlock) {
      return NextResponse.json({
        ok: true,
        message: 'No new blocks to sync',
        latestBlock: latestBlock.toString(),
      });
    }

    let toBlock = fromBlock + maxBlocks - 1n;
    if (toBlock > latestBlock) {
      toBlock = latestBlock;
    }

    const counts = emptyCounts();
    const addressFilter = (logic ?? undefined) as `0x${string}` | undefined;
    for (let cursor = fromBlock; cursor <= toBlock; cursor += chunkSize) {
      const chunkTo = cursor + chunkSize - 1n > toBlock ? toBlock : cursor + chunkSize - 1n;
      const [filledLogs, cancelledLogs] = await Promise.all([
        client.getLogs({
          address: addressFilter,
          event: TOKEN_FOR_TOKEN_FILLED_EVENT,
          fromBlock: cursor,
          toBlock: chunkTo,
        }),
        client.getLogs({
          address: addressFilter,
          event: TOKEN_FOR_TOKEN_CANCELLED_EVENT,
          fromBlock: cursor,
          toBlock: chunkTo,
        }),
      ]);
      const [nativeForTokenFilledLogs, tokenForNativeFilledLogs, nativeForTokenCancelledLogs, tokenForNativeCancelledLogs] = await Promise.all([
        client.getLogs({
          address: addressFilter,
          event: NATIVE_FOR_TOKEN_FILLED_EVENT,
          fromBlock: cursor,
          toBlock: chunkTo,
        }),
        client.getLogs({
          address: addressFilter,
          event: TOKEN_FOR_NATIVE_FILLED_EVENT,
          fromBlock: cursor,
          toBlock: chunkTo,
        }),
        client.getLogs({
          address: addressFilter,
          event: NATIVE_FOR_TOKEN_CANCELLED_EVENT,
          fromBlock: cursor,
          toBlock: chunkTo,
        }),
        client.getLogs({
          address: addressFilter,
          event: TOKEN_FOR_NATIVE_CANCELLED_EVENT,
          fromBlock: cursor,
          toBlock: chunkTo,
        }),
      ]);

      const blocks = new Map<string, Date>();
      const getBlockDate = async (blockNumber: bigint) => {
        const key = blockNumber.toString();
        const cached = blocks.get(key);
        if (cached) return cached;
        const block = await client.getBlock({ blockNumber });
        const date = new Date(Number(block.timestamp) * 1000);
        blocks.set(key, date);
        return date;
      };

      for (const log of [...filledLogs, ...nativeForTokenFilledLogs, ...tokenForNativeFilledLogs]) {
        const args = log.args as FilledLogArgs;
        if (!args?.orderHash || !args?.buyer || !log.transactionHash) {
          continue;
        }
        const createdAt = await getBlockDate(log.blockNumber);
        await applyFilledLog(
          args,
          log.transactionHash,
          counts,
          logic,
          isAddress(log.address) ? normalizeAddress(log.address) : null,
          chainId,
          createdAt,
        );
      }

      for (const log of [...cancelledLogs, ...nativeForTokenCancelledLogs, ...tokenForNativeCancelledLogs]) {
        const args = log.args as CancelledLogArgs;
        if (!args?.orderHash || !log.transactionHash) {
          continue;
        }
        const createdAt = await getBlockDate(log.blockNumber);
        await applyCancelledLog(
          args,
          counts,
          logic,
          isAddress(log.address) ? normalizeAddress(log.address) : null,
          chainId,
          createdAt,
        );
      }
    }

    await prisma.syncState.upsert({
      where: { id: stateId },
      create: {
        id: stateId,
        chainId,
        logic: logic ?? undefined,
        lastBlock: toBlock,
      },
      update: {
        lastBlock: toBlock,
      },
    });

    return NextResponse.json({
      ok: true,
      chainId,
      logic,
      fromBlock: fromBlock.toString(),
      toBlock: toBlock.toString(),
      latestBlock: latestBlock.toString(),
      counts,
    });
  } catch (error: any) {
    console.error('[api/dex/sync] GET error', error);
    const message = getPrismaSchemaMismatchMessage(error) || error?.message || 'Server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
