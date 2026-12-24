import { NextRequest, NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { getAddress, isAddress, parseAbi } from 'viem';
import { ensureDexRuntimeAccess } from '@/runtime';
import { getChainClient } from '@/server/chain';
import { isDeployedChainId } from '@/deployedChains';
import { prisma } from '@/server/prisma';
import { getPrismaSchemaMismatchMessage } from '@/server/prisma-error';
import { RUNTIME_CONFIG } from '@/runtimeConfig';
import {
  buildDexTypedData,
  getDexOrderKind,
  hashDexOrder,
  hashDexSettlementOrder,
} from '@/lib/dexOrder';
import {
  applyDirectionalFilters,
  buildPairFilters,
  mapCancellationToApi,
  mapOpenOrderToApi,
  mapTradeToApi,
  normalizeAddress,
  normalizeHex,
  orderHashToHex,
  orderHashToBytes,
  upsertOpenOrder,
} from '@/server/dex-order-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

type OrderInput = {
  tokenIn: string;
  tokenOut: string;
  amountIn: string | number | bigint;
  amountOut: string | number | bigint;
  expiry: string | number | bigint;
  nonce: string | number | bigint;
};

const parseBig = (value: string | number | bigint, label: string): bigint => {
  try {
    return typeof value === 'bigint' ? value : BigInt(value);
  } catch {
    throw new Error(`${label} cannot be parsed as an integer`);
  }
};

const parseChainId = (value: string | number | null | undefined, fallback: number) => {
  const parsed = typeof value === 'number' ? value : Number(value ?? fallback);
  return isDeployedChainId(parsed) ? parsed : null;
};

const parseOptionalAddress = (value: string | null) => {
  if (!value) return null;
  return isAddress(value) ? normalizeAddress(value) : null;
};

const getRequiredLogic = (bodyLogic?: unknown) => {
  const logicFromBody = typeof bodyLogic === 'string' ? parseOptionalAddress(bodyLogic) : null;
  const logicFromConfig =
    RUNTIME_CONFIG.CONTRACTS.dex !== '0x0000000000000000000000000000000000000000' &&
    isAddress(RUNTIME_CONFIG.CONTRACTS.dex)
      ? normalizeAddress(RUNTIME_CONFIG.CONTRACTS.dex)
      : null;
  return bodyLogic != null && logicFromBody !== logicFromConfig ? null : logicFromConfig;
};

async function fetchOpenOrders(
  filters: Prisma.OrderWhereInput | undefined,
  limit: number,
  cursor?: string,
) {
  return prisma.order.findMany({
    where: filters,
    orderBy: [{ createdAt: 'desc' }, { orderHash: 'desc' }],
    take: limit,
    skip: cursor ? 1 : 0,
    cursor: cursor ? { orderHash: orderHashToBytes(cursor) } : undefined,
  });
}

async function fetchTrades(
  orderFilters: Prisma.OrderWhereInput | undefined,
  limit: number,
  cursor?: string,
) {
  const where: Prisma.TradeWhereInput | undefined = orderFilters
    ? { order: { is: orderFilters } }
    : undefined;

  return prisma.trade.findMany({
    where,
    include: { order: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit,
    skip: cursor ? 1 : 0,
    cursor: cursor ? { id: cursor } : undefined,
  });
}

async function fetchCancellations(
  orderFilters: Prisma.OrderWhereInput | undefined,
  limit: number,
  cursor?: string,
) {
  const where: Prisma.CancellationWhereInput | undefined = orderFilters
    ? { order: { is: orderFilters } }
    : undefined;

  return prisma.cancellation.findMany({
    where,
    include: { order: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit,
    skip: cursor ? 1 : 0,
    cursor: cursor ? { id: cursor } : undefined,
  });
}

const buildWhere = <T,>(clauses: T[]): T | undefined => {
  if (!clauses.length) {
    return undefined;
  }
  if (clauses.length === 1) {
    return clauses[0];
  }
  return { AND: clauses } as T;
};

export async function OPTIONS() {
  return NextResponse.json({ ok: true }, { status: 200, headers: corsHeaders });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const order: OrderInput = body.order ?? body;
    if (!order) {
      return NextResponse.json({ error: 'Missing order' }, { status: 400, headers: corsHeaders });
    }

    const chainId = parseChainId(body.chainId, RUNTIME_CONFIG.CHAIN_ID ?? 11155111);
    if (chainId === null) {
      return NextResponse.json({ error: 'Invalid chainId' }, { status: 400, headers: corsHeaders });
    }

    const maker = typeof body.maker === 'string' && isAddress(body.maker) ? normalizeAddress(body.maker) : null;
    const tokenIn = isAddress(order.tokenIn) ? normalizeAddress(order.tokenIn) : null;
    const tokenOut = isAddress(order.tokenOut) ? normalizeAddress(order.tokenOut) : null;
    const logic = getRequiredLogic(body.logic);

    if (!maker || !tokenIn || !tokenOut || !logic) {
      return NextResponse.json(
        { error: 'maker/tokenIn/tokenOut/logic must be valid addresses' },
        { status: 400, headers: corsHeaders },
      );
    }

    const amountIn = parseBig(order.amountIn, 'amountIn');
    const amountOut = parseBig(order.amountOut, 'amountOut');
    const expiry = parseBig(order.expiry ?? 0, 'expiry');
    const nonce = parseBig(order.nonce ?? 0, 'nonce');
    if (amountIn <= 0n || amountOut <= 0n) {
      return NextResponse.json(
        { error: 'amountIn/amountOut must be greater than 0' },
        { status: 400, headers: corsHeaders },
      );
    }

    const nowSec = BigInt(Math.floor(Date.now() / 1000));
    if (expiry > 0n && expiry <= nowSec) {
      return NextResponse.json(
        { error: 'Expired orders are not accepted' },
        { status: 400, headers: corsHeaders },
      );
    }
    try {
      getDexOrderKind(tokenIn, tokenOut);
    } catch (error: any) {
      return NextResponse.json({ error: error?.message || 'Invalid order kind' }, { status: 400, headers: corsHeaders });
    }

    const normalizedOrder = {
      tokenIn: getAddress(tokenIn),
      tokenOut: getAddress(tokenOut),
      amountIn,
      amountOut,
      expiry,
      nonce,
    };
    const typedData = buildDexTypedData({
      maker: getAddress(maker),
      chainId,
      ...normalizedOrder,
    });

    const orderHash = normalizeHex(hashDexOrder({
      maker: getAddress(maker),
      chainId,
      ...normalizedOrder,
    }));
    const settlementHash = normalizeHex(hashDexSettlementOrder({
      maker: getAddress(maker),
      chainId,
      ...normalizedOrder,
    }));

    const signatureInput = body.signature ?? body.makerSignature ?? '';
    if (!signatureInput || typeof signatureInput !== 'string') {
      return NextResponse.json({ error: 'Missing signature' }, { status: 400, headers: corsHeaders });
    }
    const signature = normalizeHex(signatureInput);

    const client = getChainClient(chainId);
    const wallet = getAddress(maker);
    if (!/^0x(?:[0-9a-f]{2}){1,32768}$/i.test(signature) || await client.getChainId() !== chainId ||
        !(await ensureDexRuntimeAccess({ wallet, publicClient: client })).ok ||
        await client.readContract({
          authorizationList: undefined,
          address: wallet,
          abi: parseAbi(['function isValidSignature(bytes32 digest,bytes signature) view returns (bytes4)']),
          functionName: 'isValidSignature',
          args: [orderHash, signature],
        }).catch(() => null) !== '0x1626ba7e') {
      return NextResponse.json(
        { error: 'Signature verification failed' },
        { status: 400, headers: corsHeaders },
      );
    }

    const record = await upsertOpenOrder({
      orderHash,
      maker,
      chainId,
      logic,
      tokenIn,
      tokenOut,
      amountIn,
      amountOut,
      expiry,
      nonce: nonce.toString(),
      signature,
      meta: {
        ...(body.meta && typeof body.meta === 'object' ? body.meta : {}),
        kind: typedData.kind,
        authorization: { method: 'erc1271', wallet },
        settlementHash,
      },
    });

    return NextResponse.json(
      {
        ok: true,
        id: record.orderHash,
        orderHash,
        eip712Hash: orderHash,
        settlementHash,
        authorization: { method: 'erc1271', wallet },
      },
      { headers: corsHeaders },
    );
  } catch (error: any) {
    const message = error?.message === 'Order already closed' ? 'Order already closed' :
      error?.code === 'P2002' ? 'Conflicting nonce' : 'Could not store order';
    const status = error?.code === 'P2002' ? 409 : message === 'Order already closed' ? 409 : 500;
    return NextResponse.json({ error: message }, { status, headers: corsHeaders });
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = req.nextUrl;
    const statusRaw = (searchParams.get('status') || 'open').toLowerCase();
    const includeExpired =
      searchParams.get('includeExpired') === '1' || searchParams.get('includeExpired') === 'true';
    const chainIdRaw = searchParams.get('chainId');
    const makerRaw = searchParams.get('maker');
    const tokenInRaw = searchParams.get('tokenIn');
    const tokenOutRaw = searchParams.get('tokenOut');
    const pairTokenARaw = searchParams.get('pairTokenA');
    const pairTokenBRaw = searchParams.get('pairTokenB');
    const logicRaw = searchParams.get('logic');
    const cursor = searchParams.get('cursor') || undefined;
    const limit = Math.min(Math.max(Number(searchParams.get('limit') || 20), 1), 50);

    const validStatuses = new Set(['open', 'filled', 'cancelled', 'expired', 'all', 'any']);
    if (!validStatuses.has(statusRaw)) {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400, headers: corsHeaders });
    }

    const chainId = chainIdRaw ? parseChainId(chainIdRaw, NaN) : null;
    if (chainIdRaw && chainId === null) {
      return NextResponse.json({ error: 'Invalid chainId' }, { status: 400, headers: corsHeaders });
    }

    if ((pairTokenARaw && !pairTokenBRaw) || (!pairTokenARaw && pairTokenBRaw)) {
      return NextResponse.json({ error: 'Invalid pair tokens' }, { status: 400, headers: corsHeaders });
    }

    const maker = parseOptionalAddress(makerRaw);
    const logic = parseOptionalAddress(logicRaw);
    const tokenIn = tokenInRaw ? parseOptionalAddress(tokenInRaw) : null;
    const tokenOut = tokenOutRaw ? parseOptionalAddress(tokenOutRaw) : null;
    const pairTokenA = pairTokenARaw ? parseOptionalAddress(pairTokenARaw) : null;
    const pairTokenB = pairTokenBRaw ? parseOptionalAddress(pairTokenBRaw) : null;

    if ((makerRaw && !maker) || (logicRaw && !logic) || (tokenInRaw && !tokenIn) || (tokenOutRaw && !tokenOut) || (pairTokenARaw && !pairTokenA) || (pairTokenBRaw && !pairTokenB)) {
      return NextResponse.json({ error: 'Invalid query parameter' }, { status: 400, headers: corsHeaders });
    }

    const nowSec = BigInt(Math.floor(Date.now() / 1000));
    const sharedClauses: Prisma.OrderWhereInput[] = [];
    if (chainId !== null) {
      sharedClauses.push({ chainId });
    }
    if (maker) {
      sharedClauses.push({ maker });
    }
    if (logic) {
      sharedClauses.push({ logic });
    }
    if (pairTokenA && pairTokenB) {
      sharedClauses.push(buildPairFilters(pairTokenA, pairTokenB) as Prisma.OrderWhereInput);
    } else {
      const directionalFilters: Record<string, unknown> = {};
      applyDirectionalFilters(directionalFilters, tokenIn, tokenOut);
      if (Object.keys(directionalFilters).length > 0) {
        sharedClauses.push(directionalFilters as Prisma.OrderWhereInput);
      }
    }

    if (statusRaw === 'open' || statusRaw === 'expired') {
      const openClauses = [...sharedClauses];
      if (statusRaw === 'expired') {
        openClauses.push({
          status: { in: ['open', 'expired'] },
        } as Prisma.OrderWhereInput);
        openClauses.push({ expiry: { gt: 0n, lte: nowSec } });
      } else {
        openClauses.push({
          status: includeExpired ? { in: ['open', 'expired'] } : 'open',
        } as Prisma.OrderWhereInput);
        if (!includeExpired) {
          openClauses.push({
            OR: [{ expiry: 0n }, { expiry: { gt: nowSec } }],
          });
        }
      }

      const records = await fetchOpenOrders(buildWhere<Prisma.OrderWhereInput>(openClauses), limit, cursor);
      return NextResponse.json(
        {
          data: records.map((record) => mapOpenOrderToApi(record, nowSec)),
          nextCursor: records.length === limit ? orderHashToHex(records[records.length - 1].orderHash) : null,
        },
        { headers: corsHeaders },
      );
    }

    if (statusRaw === 'filled') {
      const records = await fetchTrades(
        buildWhere<Prisma.OrderWhereInput>([
          ...sharedClauses,
          { status: 'filled' },
        ]),
        limit,
        cursor,
      );
      return NextResponse.json(
        {
          data: records.map(mapTradeToApi),
          nextCursor: records.length === limit ? records[records.length - 1].id : null,
        },
        { headers: corsHeaders },
      );
    }

    if (statusRaw === 'cancelled') {
      const records = await fetchCancellations(
        buildWhere<Prisma.OrderWhereInput>([
          ...sharedClauses,
          { status: 'cancelled' },
        ]),
        limit,
        cursor,
      );
      return NextResponse.json(
        {
          data: records.map(mapCancellationToApi),
          nextCursor: records.length === limit ? records[records.length - 1].id : null,
        },
        { headers: corsHeaders },
      );
    }

    const openClauses = [
      ...sharedClauses,
      {
        status: includeExpired ? { in: ['open', 'expired'] } : 'open',
      } as Prisma.OrderWhereInput,
    ];
    if (!includeExpired) {
      openClauses.push({
        OR: [{ expiry: 0n }, { expiry: { gt: nowSec } }],
      });
    }

    const [openOrders, trades, cancellations] = await Promise.all([
      fetchOpenOrders(buildWhere<Prisma.OrderWhereInput>(openClauses), limit),
      fetchTrades(buildWhere<Prisma.OrderWhereInput>([...sharedClauses, { status: 'filled' }]), limit),
      fetchCancellations(
        buildWhere<Prisma.OrderWhereInput>([...sharedClauses, { status: 'cancelled' }]),
        limit,
      ),
    ]);

    const merged = [
      ...openOrders.map((record) => mapOpenOrderToApi(record, nowSec)),
      ...trades.map(mapTradeToApi),
      ...cancellations.map(mapCancellationToApi),
    ]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, limit);

    return NextResponse.json(
      {
        data: merged,
        nextCursor: null,
      },
      { headers: corsHeaders },
    );
  } catch (error: any) {
    console.error('[api/orders] GET error', error);
    const message = getPrismaSchemaMismatchMessage(error) || error?.message || 'Server error';
    return NextResponse.json(
      { error: message },
      { status: 500, headers: corsHeaders },
    );
  }
}
