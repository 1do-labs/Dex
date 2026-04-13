import { NextRequest, NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/server/prisma';
import { getPrismaSchemaMismatchMessage } from '@/server/prisma-error';
import {
  applyDirectionalFilters,
  buildPairFilters,
  mapTradeToApi,
  normalizeAddress,
} from '@/server/peerdex-order-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const parseOptionalAddress = (value: string | null) => {
  if (!value) return null;
  try {
    return normalizeAddress(value);
  } catch {
    return null;
  }
};

export async function OPTIONS() {
  return NextResponse.json({ ok: true }, { status: 200, headers: corsHeaders });
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = req.nextUrl;
    const statusRaw = (searchParams.get('status') || 'all').toLowerCase();
    const chainIdRaw = searchParams.get('chainId');
    const makerRaw = searchParams.get('maker');
    const fillerRaw = searchParams.get('filler');
    const participantRaw = searchParams.get('participant');
    const tokenInRaw = searchParams.get('tokenIn');
    const tokenOutRaw = searchParams.get('tokenOut');
    const pairTokenARaw = searchParams.get('pairTokenA');
    const pairTokenBRaw = searchParams.get('pairTokenB');
    const logicRaw = searchParams.get('logic');
    const cursor = searchParams.get('cursor') || undefined;
    const limit = Math.min(Math.max(Number(searchParams.get('limit') || 20), 1), 50);

    const validStatuses = new Set(['all', 'any', 'filled', 'open', 'cancelled', 'expired']);
    if (!validStatuses.has(statusRaw)) {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400, headers: corsHeaders });
    }
    if (statusRaw === 'open' || statusRaw === 'cancelled' || statusRaw === 'expired') {
      return NextResponse.json({ data: [], nextCursor: null }, { headers: corsHeaders });
    }

    const chainId = chainIdRaw ? Number(chainIdRaw) : null;
    if (chainIdRaw && !Number.isInteger(chainId)) {
      return NextResponse.json({ error: 'Invalid chainId' }, { status: 400, headers: corsHeaders });
    }

    const maker = parseOptionalAddress(makerRaw);
    const filler = parseOptionalAddress(fillerRaw);
    const participant = parseOptionalAddress(participantRaw);
    const tokenIn = tokenInRaw ? parseOptionalAddress(tokenInRaw) : null;
    const tokenOut = tokenOutRaw ? parseOptionalAddress(tokenOutRaw) : null;
    const logic = parseOptionalAddress(logicRaw);
    const pairTokenA = pairTokenARaw ? parseOptionalAddress(pairTokenARaw) : null;
    const pairTokenB = pairTokenBRaw ? parseOptionalAddress(pairTokenBRaw) : null;

    if ((makerRaw && !maker) || (fillerRaw && !filler) || (participantRaw && !participant) || (tokenInRaw && !tokenIn) || (tokenOutRaw && !tokenOut) || (logicRaw && !logic) || (pairTokenARaw && !pairTokenA) || (pairTokenBRaw && !pairTokenB) || ((pairTokenARaw && !pairTokenBRaw) || (!pairTokenARaw && pairTokenBRaw))) {
      return NextResponse.json({ error: 'Invalid query parameter' }, { status: 400, headers: corsHeaders });
    }

    const orderClauses: Prisma.OrderWhereInput[] = [{ status: 'filled' }];
    if (chainId !== null) {
      orderClauses.push({ chainId });
    }
    if (maker) {
      orderClauses.push({ maker });
    }
    if (logic) {
      orderClauses.push({ logic });
    }
    if (pairTokenA && pairTokenB) {
      orderClauses.push(buildPairFilters(pairTokenA, pairTokenB) as Prisma.OrderWhereInput);
    } else {
      const directionalFilters: Record<string, unknown> = {};
      applyDirectionalFilters(directionalFilters, tokenIn, tokenOut);
      if (Object.keys(directionalFilters).length > 0) {
        orderClauses.push(directionalFilters as Prisma.OrderWhereInput);
      }
    }

    const tradeClauses: Prisma.TradeWhereInput[] = [
      {
        order: {
          is:
            orderClauses.length === 1
              ? orderClauses[0]
              : { AND: orderClauses },
        },
      },
    ];
    if (filler) {
      tradeClauses.push({ filler });
    }
    if (participant) {
      tradeClauses.push({
        OR: [
          { filler: participant },
          { order: { is: { maker: participant } } },
        ],
      });
    }

    const trades = await prisma.trade.findMany({
      where: tradeClauses.length === 1 ? tradeClauses[0] : { AND: tradeClauses },
      include: { order: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit,
      skip: cursor ? 1 : 0,
      cursor: cursor ? { id: cursor } : undefined,
    });

    return NextResponse.json(
      {
        data: trades.map(mapTradeToApi),
        nextCursor: trades.length === limit ? trades[trades.length - 1].id : null,
      },
      { headers: corsHeaders },
    );
  } catch (error: any) {
    console.error('[api/trades] GET error', error);
    const message = getPrismaSchemaMismatchMessage(error) || error?.message || 'Server error';
    return NextResponse.json(
      { error: message },
      { status: 500, headers: corsHeaders },
    );
  }
}
