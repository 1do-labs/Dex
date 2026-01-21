import { prisma } from '@/server/prisma';
import { NextRequest, NextResponse } from 'next/server';
import { getAddress, isAddress } from 'viem';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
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
    const logicRaw = searchParams.get('logic');
    const cursor = searchParams.get('cursor') || undefined;
    const limit = Math.min(
      Math.max(Number(searchParams.get('limit') || 20), 1),
      50,
    );

    const validStatuses = new Set(['open', 'partial', 'filled', 'cancelled', 'expired']);
    const useStatusFilter = statusRaw !== 'all' && statusRaw !== 'any';
    if (useStatusFilter && !validStatuses.has(statusRaw)) {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400, headers: corsHeaders });
    }

    const orderFilters: Record<string, unknown> = {};
    if (useStatusFilter) {
      orderFilters.status = statusRaw;
    }
    if (chainIdRaw) {
      const parsed = Number(chainIdRaw);
      if (!Number.isInteger(parsed)) {
        return NextResponse.json({ error: 'Invalid chainId' }, { status: 400, headers: corsHeaders });
      }
      orderFilters.chainId = parsed;
    }
    if (makerRaw) {
      if (!isAddress(makerRaw)) {
        return NextResponse.json({ error: 'Invalid maker' }, { status: 400, headers: corsHeaders });
      }
      orderFilters.maker = getAddress(makerRaw);
    }
    if (tokenInRaw) {
      if (!isAddress(tokenInRaw)) {
        return NextResponse.json({ error: 'Invalid tokenIn' }, { status: 400, headers: corsHeaders });
      }
      orderFilters.tokenIn = getAddress(tokenInRaw);
    }
    if (tokenOutRaw) {
      if (!isAddress(tokenOutRaw)) {
        return NextResponse.json({ error: 'Invalid tokenOut' }, { status: 400, headers: corsHeaders });
      }
      orderFilters.tokenOut = getAddress(tokenOutRaw);
    }
    if (logicRaw) {
      if (!isAddress(logicRaw)) {
        return NextResponse.json({ error: 'Invalid logic' }, { status: 400, headers: corsHeaders });
      }
      orderFilters.logic = getAddress(logicRaw);
    }

    const tradeFilters: Record<string, unknown> = {};
    if (fillerRaw) {
      if (!isAddress(fillerRaw)) {
        return NextResponse.json({ error: 'Invalid filler' }, { status: 400, headers: corsHeaders });
      }
      tradeFilters.filler = getAddress(fillerRaw);
    }
    if (participantRaw) {
      if (!isAddress(participantRaw)) {
        return NextResponse.json({ error: 'Invalid participant' }, { status: 400, headers: corsHeaders });
      }
      const participant = getAddress(participantRaw);
      tradeFilters.OR = [
        { filler: participant },
        { order: { maker: participant } },
      ];
    }
    if (Object.keys(orderFilters).length > 0) {
      tradeFilters.order = orderFilters;
    }

    const trades = await prisma.trade.findMany({
      where: tradeFilters,
      include: { order: true },
      orderBy: [
        { createdAt: 'desc' },
        { id: 'desc' },
      ],
      take: limit,
      skip: cursor ? 1 : 0,
      cursor: cursor ? { id: cursor } : undefined,
    });

    const nextCursor = trades.length === limit ? trades[trades.length - 1].id : null;

    return NextResponse.json(
      {
        data: trades.map((t) => ({
          id: t.id,
          orderId: t.orderId,
          orderHash: `0x${Buffer.from(t.order.orderHash).toString('hex')}`,
          maker: t.order.maker,
          filler: t.filler,
          chainId: t.order.chainId,
          logic: t.order.logic,
          tokenIn: t.order.tokenIn,
          tokenOut: t.order.tokenOut,
          amountIn: t.order.amountIn.toString(),
          amountOut: t.order.amountOut.toString(),
          expiry: t.order.expiry.toString(),
          nonce: t.order.nonce,
          status: t.order.status,
          fillIn: t.fillIn.toString(),
          fillOut: t.fillOut.toString(),
          txHash: t.txHash,
          createdAt: t.createdAt,
        })),
        nextCursor,
      },
      { headers: corsHeaders },
    );
  } catch (error: any) {
    console.error('[api/trades] GET error', error);
    return NextResponse.json(
      { error: error?.message || 'Server error' },
      { status: 500, headers: corsHeaders },
    );
  }
}
