import { NextRequest, NextResponse } from 'next/server';
import { getAddress, isAddress, parseAbiItem } from 'viem';
import { prisma } from '@/server/prisma';
import { getChainClient } from '@/server/chain';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SIGNED_ORDER_FILLED_EVENT = parseAbiItem(
  'event SignedOrderFilled(bytes32 indexed orderHash, address indexed buyerWallet, address indexed recipient, uint256 amountIn, uint256 amountOut, uint256 remainingIn)',
);
const SIGNED_ORDER_CANCELLED_EVENT = parseAbiItem(
  'event SignedOrderCancelled(bytes32 indexed orderHash, address indexed maker)',
);

const toBytes = (hash: `0x${string}`) => Buffer.from(hash.slice(2), 'hex');

const parsePositiveInt = (value: string | null, fallback: number) => {
  if (!value) return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.floor(parsed);
};

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = req.nextUrl;
    const chainIdRaw =
      searchParams.get('chainId') || process.env.NEXT_PUBLIC_CHAIN_ID || '11155111';
    const chainId = Number(chainIdRaw);
    if (!Number.isInteger(chainId)) {
      return NextResponse.json({ error: 'Invalid chainId' }, { status: 400 });
    }

    const logicRaw =
      searchParams.get('logic') ||
      process.env.PEERDEX_LOGIC ||
      process.env.NEXT_PUBLIC_PEERDEX_LOGIC ||
      '';
    const logic = logicRaw && isAddress(logicRaw) ? getAddress(logicRaw) : null;

    const client = getChainClient(chainId);
    const latestBlock = await client.getBlockNumber();

    const requestedMaxBlocks = parsePositiveInt(searchParams.get('maxBlocks'), 200);
    const maxBlocks = BigInt(requestedMaxBlocks);
    const maxLogsRange = parsePositiveInt(process.env.ALCHEMY_LOGS_MAX_BLOCKS || '', 10);
    const chunkSize = BigInt(Math.max(1, Math.min(requestedMaxBlocks, maxLogsRange)));
    const fromBlockParam = searchParams.get('fromBlock');

    let fromBlock: bigint;
    const stateId = logic
      ? `peerdex:${chainId}:${logic.toLowerCase()}`
      : `peerdex:${chainId}:any`;
    if (fromBlockParam) {
      fromBlock = BigInt(fromBlockParam);
    } else {
      const state = await prisma.syncState.findUnique({ where: { id: stateId } });
      if (state) {
        fromBlock = state.lastBlock + 1n;
      } else if (process.env.PEERDEX_SYNC_FROM_BLOCK) {
        fromBlock = BigInt(process.env.PEERDEX_SYNC_FROM_BLOCK);
      } else {
        const lookback = BigInt(
          parsePositiveInt(process.env.PEERDEX_SYNC_LOOKBACK || '', 10000),
        );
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
    if (toBlock > latestBlock) toBlock = latestBlock;

    let filledCount = 0;
    let partialCount = 0;
    let cancelledCount = 0;
    let tradeCount = 0;
    let missingCount = 0;

    for (let cursor = fromBlock; cursor <= toBlock; cursor += chunkSize) {
      const chunkTo = cursor + chunkSize - 1n > toBlock ? toBlock : cursor + chunkSize - 1n;
      const [filledLogs, cancelledLogs] = await Promise.all([
        client.getLogs({
          event: SIGNED_ORDER_FILLED_EVENT,
          fromBlock: cursor,
          toBlock: chunkTo,
        }),
        client.getLogs({
          event: SIGNED_ORDER_CANCELLED_EVENT,
          fromBlock: cursor,
          toBlock: chunkTo,
        }),
      ]);

      for (const log of filledLogs) {
        const args = log.args as {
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
        const logIndex = log.logIndex ?? 0;
        const tradeId = `${txHash}-${logIndex}`;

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

      for (const log of cancelledLogs) {
        const args = log.args as {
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
        const logIndex = log.logIndex ?? 0;
        const cancelId = `${txHash}-${logIndex}`;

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
      range: {
        fromBlock: fromBlock.toString(),
        toBlock: toBlock.toString(),
        chunkSize: chunkSize.toString(),
        latestBlock: latestBlock.toString(),
      },
      counts: {
        filled: filledCount,
        partial: partialCount,
        cancelled: cancelledCount,
        trades: tradeCount,
        missing: missingCount,
      },
    });
  } catch (error: any) {
    console.error('[api/peerdex/sync] error', error);
    return NextResponse.json(
      { error: error?.message || 'Server error' },
      { status: 500 },
    );
  }
}
