import { NextRequest, NextResponse } from 'next/server';
import { getAddress, hashTypedData, isAddress, recoverTypedDataAddress } from 'viem';
import { prisma } from '@/server/prisma';
import { MOSS_CONFIG } from '@/mossConfig';
import {
  applyDirectionalFilters,
  buildPairFilters,
  mapCancellationToApi,
  mapOpenOrderToApi,
  mapTradeToApi,
  normalizeAddress,
  normalizeHex,
  upsertOpenOrder,
} from '@/server/peerdex-order-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SIGNED_ORDER_RPC_TYPES = {
  EIP712Domain: [
    { name: 'name', type: 'string' },
    { name: 'version', type: 'string' },
    { name: 'chainId', type: 'uint256' },
    { name: 'verifyingContract', type: 'address' },
  ],
  SignedOrder: [
    { name: 'tokenIn', type: 'address' },
    { name: 'tokenOut', type: 'address' },
    { name: 'amountIn', type: 'uint256' },
    { name: 'amountOut', type: 'uint256' },
    { name: 'expiry', type: 'uint256' },
    { name: 'nonce', type: 'uint256' },
  ],
} as const;

const SIGNED_ORDER_VIEM_TYPES = {
  SignedOrder: SIGNED_ORDER_RPC_TYPES.SignedOrder,
} as const;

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
  return Number.isInteger(parsed) ? parsed : null;
};

const parseOptionalAddress = (value: string | null) => {
  if (!value) return null;
  return isAddress(value) ? normalizeAddress(value) : null;
};

const getRequiredLogic = (bodyLogic?: unknown) => {
  const logicFromBody = typeof bodyLogic === 'string' ? parseOptionalAddress(bodyLogic) : null;
  const logicFromConfig =
    MOSS_CONFIG.CONTRACTS.peerDex !== '0x0000000000000000000000000000000000000000' &&
    isAddress(MOSS_CONFIG.CONTRACTS.peerDex)
      ? normalizeAddress(MOSS_CONFIG.CONTRACTS.peerDex)
      : null;
  return logicFromBody || logicFromConfig;
};

async function fetchOpenOrders(
  filters: Record<string, unknown>,
  limit: number,
  cursor?: string,
) {
  return prisma.openOrder.findMany({
    where: filters,
    orderBy: [{ createdAt: 'desc' }, { orderHash: 'desc' }],
    take: limit,
    skip: cursor ? 1 : 0,
    cursor: cursor ? { orderHash: normalizeHex(cursor) } : undefined,
  });
}

async function fetchTrades(filters: Record<string, unknown>, limit: number, cursor?: string) {
  return prisma.trade.findMany({
    where: filters,
    orderBy: [{ createdAt: 'desc' }, { orderHash: 'desc' }],
    take: limit,
    skip: cursor ? 1 : 0,
    cursor: cursor ? { orderHash: normalizeHex(cursor) } : undefined,
  });
}

async function fetchCancellations(
  filters: Record<string, unknown>,
  limit: number,
  cursor?: string,
) {
  return prisma.cancellation.findMany({
    where: filters,
    orderBy: [{ createdAt: 'desc' }, { orderHash: 'desc' }],
    take: limit,
    skip: cursor ? 1 : 0,
    cursor: cursor ? { orderHash: normalizeHex(cursor) } : undefined,
  });
}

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

    const chainId = parseChainId(body.chainId, MOSS_CONFIG.CHAIN_ID ?? 11155111);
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

    const domain = {
      name: 'PeerDex Order',
      version: '1',
      chainId: BigInt(chainId),
      verifyingContract: getAddress(maker),
    };
    const message = {
      tokenIn: getAddress(tokenIn),
      tokenOut: getAddress(tokenOut),
      amountIn,
      amountOut,
      expiry,
      nonce,
    };

    const orderHash = normalizeHex(
      hashTypedData({
        domain,
        types: SIGNED_ORDER_VIEM_TYPES,
        primaryType: 'SignedOrder',
        message,
      }),
    );

    const signatureInput = body.signature ?? body.makerSignature ?? '';
    if (!signatureInput || typeof signatureInput !== 'string') {
      return NextResponse.json({ error: 'Missing signature' }, { status: 400, headers: corsHeaders });
    }
    const signature = normalizeHex(signatureInput);

    const recovered = await recoverTypedDataAddress({
      domain,
      types: SIGNED_ORDER_VIEM_TYPES,
      primaryType: 'SignedOrder',
      message,
      signature,
    }).catch(() => null);
    if (!recovered) {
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
    });

    return NextResponse.json(
      {
        ok: true,
        id: record.orderHash,
        orderHash,
        eip712Hash: orderHash,
        recoveredSigner: recovered,
      },
      { headers: corsHeaders },
    );
  } catch (error: any) {
    console.error('[api/orders] POST error', error);
    const message = error?.message || 'Server error';
    const status = message === 'Order already closed' ? 409 : 500;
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
    const sharedFilters: Record<string, unknown> = {};
    if (chainId !== null) {
      sharedFilters.chainId = chainId;
    }
    if (maker) {
      sharedFilters.maker = maker;
    }
    if (logic) {
      sharedFilters.logic = logic;
    }
    if (pairTokenA && pairTokenB) {
      Object.assign(sharedFilters, buildPairFilters(pairTokenA, pairTokenB));
    } else {
      applyDirectionalFilters(sharedFilters, tokenIn, tokenOut);
    }

    if (statusRaw === 'open' || statusRaw === 'expired') {
      const openFilters: Record<string, unknown> = { ...sharedFilters };
      if (statusRaw === 'expired') {
        openFilters.expiry = { gt: 0n, lte: nowSec };
      } else if (!includeExpired) {
        openFilters.OR = [{ expiry: 0n }, { expiry: { gt: nowSec } }];
      }

      const records = await fetchOpenOrders(openFilters, limit, cursor);
      return NextResponse.json(
        {
          data: records.map((record) => mapOpenOrderToApi(record, nowSec)),
          nextCursor: records.length === limit ? records[records.length - 1].orderHash : null,
        },
        { headers: corsHeaders },
      );
    }

    if (statusRaw === 'filled') {
      const records = await fetchTrades(sharedFilters, limit, cursor);
      return NextResponse.json(
        {
          data: records.map(mapTradeToApi),
          nextCursor: records.length === limit ? records[records.length - 1].orderHash : null,
        },
        { headers: corsHeaders },
      );
    }

    if (statusRaw === 'cancelled') {
      const records = await fetchCancellations(sharedFilters, limit, cursor);
      return NextResponse.json(
        {
          data: records.map(mapCancellationToApi),
          nextCursor: records.length === limit ? records[records.length - 1].orderHash : null,
        },
        { headers: corsHeaders },
      );
    }

    const openFilters: Record<string, unknown> = { ...sharedFilters };
    if (!includeExpired) {
      openFilters.OR = [{ expiry: 0n }, { expiry: { gt: nowSec } }];
    }

    const [openOrders, trades, cancellations] = await Promise.all([
      fetchOpenOrders(openFilters, limit),
      fetchTrades(sharedFilters, limit),
      fetchCancellations(sharedFilters, limit),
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
    return NextResponse.json(
      { error: error?.message || 'Server error' },
      { status: 500, headers: corsHeaders },
    );
  }
}
