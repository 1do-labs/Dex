import { prisma } from '@/server/prisma';
import { NextRequest, NextResponse } from 'next/server';
import {
  decodeAbiParameters,
  encodeAbiParameters,
  getAddress,
  hashTypedData,
  keccak256,
  recoverTypedDataAddress,
  isAddress,
  toBytes,
} from 'viem';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SIGNED_ORDER_TYPES = {
  EIP712Domain: [
    { name: 'name', type: 'string' },
    { name: 'version', type: 'string' },
    { name: 'chainId', type: 'uint256' },
    { name: 'verifyingContract', type: 'address' },
  ],
  SignedOrder: [
    { name: 'makerWallet', type: 'address' },
    { name: 'tokenIn', type: 'address' },
    { name: 'tokenOut', type: 'address' },
    { name: 'amountIn', type: 'uint256' },
    { name: 'amountOut', type: 'uint256' },
    { name: 'expiry', type: 'uint256' },
    { name: 'nonce', type: 'uint256' },
  ],
} as const;

const SIGNED_ORDER_PRIMARY_TYPE = 'SignedOrder' as const;
const SIGNED_ORDER_TYPE_STRING =
  'SignedOrder(address makerWallet,address tokenIn,address tokenOut,uint256 amountIn,uint256 amountOut,uint256 expiry,uint256 nonce)';
const SIGNED_ORDER_TYPEHASH = keccak256(toBytes(SIGNED_ORDER_TYPE_STRING));

const MOSS_WRAPPER_PARAM = [
  {
    name: 'wrapper',
    type: 'tuple',
    components: [
      { name: 'ownerIndex', type: 'uint256' },
      { name: 'signatureData', type: 'bytes' },
    ],
  },
] as const;

type OrderInput = {
  makerWallet: string;
  tokenIn: string;
  tokenOut: string;
  amountIn: string | number | bigint;
  amountOut: string | number | bigint;
  expiry: string | number | bigint;
  nonce: string | number | bigint;
};

const hashSignedOrderStruct = (message: {
  makerWallet: string;
  tokenIn: string;
  tokenOut: string;
  amountIn: bigint;
  amountOut: bigint;
  expiry: bigint;
  nonce: bigint;
}) =>
  keccak256(
    encodeAbiParameters(
      [
        { name: 'typeHash', type: 'bytes32' },
        { name: 'makerWallet', type: 'address' },
        { name: 'tokenIn', type: 'address' },
        { name: 'tokenOut', type: 'address' },
        { name: 'amountIn', type: 'uint256' },
        { name: 'amountOut', type: 'uint256' },
        { name: 'expiry', type: 'uint256' },
        { name: 'nonce', type: 'uint256' },
      ],
      [
        SIGNED_ORDER_TYPEHASH,
        message.makerWallet,
        message.tokenIn,
        message.tokenOut,
        message.amountIn,
        message.amountOut,
        message.expiry,
        message.nonce,
      ],
    ),
  );

const normalizeHex = (value: string) =>
  value.startsWith('0x') ? value : `0x${value}`;

const unwrapSignature = (signature: string) => {
  const hex = normalizeHex(signature) as `0x${string}`;
  if (hex.length === 132) {
    return { signature: hex as `0x${string}`, ownerIndex: 0n };
  }
  try {
    const [decoded] = decodeAbiParameters(MOSS_WRAPPER_PARAM, hex) as [
      { ownerIndex: bigint; signatureData: `0x${string}` },
    ];
    if (decoded.signatureData && decoded.signatureData.length >= 132) {
      return {
        signature: decoded.signatureData as `0x${string}`,
        ownerIndex: decoded.ownerIndex,
      };
    }
  } catch {
    // fall through
  }
  return { signature: hex as `0x${string}`, ownerIndex: 0n };
};

const parseBig = (value: string | number | bigint, label: string): bigint => {
  try {
    return typeof value === 'bigint' ? value : BigInt(value);
  } catch {
    throw new Error(`${label} is not a valid integer`);
  }
};

const toBuffer = (hash: `0x${string}`) =>
  Buffer.from(hash.slice(2), 'hex');

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export async function OPTIONS() {
  return NextResponse.json({ ok: true }, { status: 200, headers: corsHeaders });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const order: OrderInput = body.order ?? body;
    if (!order) {
      return NextResponse.json({ error: 'Missing order' }, { status: 400 });
    }
    const chainId =
      typeof body.chainId === 'number'
        ? body.chainId
        : Number(body.chainId ?? process.env.NEXT_PUBLIC_CHAIN_ID ?? 11155111);
    if (!Number.isInteger(chainId)) {
      return NextResponse.json({ error: 'Invalid chainId' }, { status: 400 });
    }

    const maker = isAddress(order.makerWallet)
      ? getAddress(order.makerWallet)
      : null;
    const tokenIn = isAddress(order.tokenIn)
      ? getAddress(order.tokenIn)
      : null;
    const tokenOut = isAddress(order.tokenOut)
      ? getAddress(order.tokenOut)
      : null;
    if (!maker || !tokenIn || !tokenOut) {
      return NextResponse.json(
        { error: 'maker/tokenIn/tokenOut must be valid addresses' },
        { status: 400 },
      );
    }

    const amountIn = parseBig(order.amountIn, 'amountIn');
    const amountOut = parseBig(order.amountOut, 'amountOut');
    const expiry = parseBig(order.expiry ?? 0, 'expiry');
    const nonce = parseBig(order.nonce ?? 0, 'nonce');
    if (amountIn <= 0n || amountOut <= 0n) {
      return NextResponse.json(
        { error: 'amountIn/amountOut must be greater than 0' },
        { status: 400 },
      );
    }

    const domain = {
      name: 'PeerDex Order',
      version: '1',
      chainId: BigInt(chainId),
      verifyingContract: maker,
    };
    const message = {
      makerWallet: maker,
      tokenIn,
      tokenOut,
      amountIn,
      amountOut,
      expiry,
      nonce,
    };

    const eip712Hash = hashTypedData({
      domain,
      types: SIGNED_ORDER_TYPES,
      primaryType: SIGNED_ORDER_PRIMARY_TYPE,
      message,
    });
    const orderHash = hashSignedOrderStruct(message);

    const signatureInput = body.signature ?? body.makerSignature ?? '';
    if (!signatureInput || typeof signatureInput !== 'string') {
      return NextResponse.json(
        { error: 'Missing signature' },
        { status: 400 },
      );
    }
    const unwrapped = unwrapSignature(signatureInput);
    const recovered = await recoverTypedDataAddress({
      domain,
      types: SIGNED_ORDER_TYPES,
      primaryType: SIGNED_ORDER_PRIMARY_TYPE,
      message,
      signature: unwrapped.signature,
    }).catch(() => null);
    if (!recovered) {
      return NextResponse.json(
        { error: 'Signature verification failed' },
        { status: 400 },
      );
    }

    const logicFromBody =
      body.logic && isAddress(body.logic) ? getAddress(body.logic) : null;
    const envLogicRaw =
      process.env.PEERDEX_LOGIC || process.env.NEXT_PUBLIC_PEERDEX_LOGIC || '';
    const logicFromEnv =
      envLogicRaw && isAddress(envLogicRaw) ? getAddress(envLogicRaw) : null;
    const logic = logicFromBody || logicFromEnv;
    const now = new Date();

    const record = await prisma.order.upsert({
      where: { orderHash: toBuffer(orderHash) },
      create: {
        maker,
        chainId,
        logic,
        tokenIn,
        tokenOut,
        amountIn,
        amountOut,
        expiry,
        nonce: nonce.toString(),
        orderHash: toBuffer(orderHash),
        signature: {
          signature: normalizeHex(signatureInput),
          unwrappedSignature: unwrapped.signature,
          ownerIndex: unwrapped.ownerIndex?.toString?.() ?? '0',
        },
        ...(logic ? { logic } : {}),
        publisher: body.publisher,
        publisherSig: body.publisherSig ?? null,
        status: 'open',
        filledIn: 0n,
        filledOut: 0n,
        meta: {
          ...(body.meta ?? {}),
          recoveredSigner: recovered,
          eip712Hash,
        },
        lastSeen: now,
      },
      update: {
        signature: {
          signature: normalizeHex(signatureInput),
          unwrappedSignature: unwrapped.signature,
          ownerIndex: unwrapped.ownerIndex?.toString?.() ?? '0',
        },
        publisher: body.publisher,
        publisherSig: body.publisherSig ?? null,
        meta: {
          ...(body.meta ?? {}),
          recoveredSigner: recovered,
          eip712Hash,
        },
        lastSeen: now,
        ...(logic ? { logic } : {}),
      },
      select: { id: true, orderHash: true },
    });

    return NextResponse.json(
      {
        ok: true,
        id: record.id,
        orderHash,
        eip712Hash,
        recoveredSigner: recovered,
      },
      { headers: corsHeaders },
    );
  } catch (error: any) {
    console.error('[api/orders] POST error', error);
    return NextResponse.json(
      { error: error?.message || 'Server error' },
      { status: 500, headers: corsHeaders },
    );
  }
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = req.nextUrl;
    const statusRaw = (searchParams.get('status') || 'open').toLowerCase();
    const includeExpired =
      searchParams.get('includeExpired') === '1' ||
      searchParams.get('includeExpired') === 'true';
    const chainIdRaw = searchParams.get('chainId');
    const makerRaw = searchParams.get('maker');
    const tokenInRaw = searchParams.get('tokenIn');
    const tokenOutRaw = searchParams.get('tokenOut');
    const logicRaw = searchParams.get('logic');
    const cursor = searchParams.get('cursor') || undefined;
    const limit = Math.min(
      Math.max(Number(searchParams.get('limit') || 20), 1),
      50,
    );

    const filters: Record<string, unknown> = {};
    const validStatuses = new Set(['open', 'partial', 'filled', 'cancelled', 'expired']);
    const useStatusFilter = statusRaw !== 'all' && statusRaw !== 'any';
    if (useStatusFilter) {
      if (!validStatuses.has(statusRaw)) {
        return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
      }
      if (statusRaw === 'open') {
        filters.status = { in: ['open', 'partial'] };
      } else {
        filters.status = statusRaw;
      }
    }
    if (chainIdRaw) {
      const parsed = Number(chainIdRaw);
      if (!Number.isInteger(parsed)) {
        return NextResponse.json({ error: 'Invalid chainId' }, { status: 400 });
      }
      filters.chainId = parsed;
    }
    if (makerRaw) {
      if (!isAddress(makerRaw)) {
        return NextResponse.json({ error: 'Invalid maker' }, { status: 400 });
      }
      filters.maker = getAddress(makerRaw);
    }
    if (tokenInRaw) {
      if (!isAddress(tokenInRaw)) {
        return NextResponse.json({ error: 'Invalid tokenIn' }, { status: 400 });
      }
      filters.tokenIn = getAddress(tokenInRaw);
    }
    if (tokenOutRaw) {
      if (!isAddress(tokenOutRaw)) {
        return NextResponse.json({ error: 'Invalid tokenOut' }, { status: 400 });
      }
      filters.tokenOut = getAddress(tokenOutRaw);
    }
    if (logicRaw) {
      if (!isAddress(logicRaw)) {
        return NextResponse.json({ error: 'Invalid logic' }, { status: 400 });
      }
      filters.logic = getAddress(logicRaw);
    }

    if (statusRaw === 'open' && !includeExpired) {
      const nowSec = BigInt(Math.floor(Date.now() / 1000));
      filters.OR = [{ expiry: 0n }, { expiry: { gt: nowSec } }];
    }

    const orders = await prisma.order.findMany({
      where: filters,
      orderBy: [
        { createdAt: 'desc' },
        { id: 'desc' },
      ],
      take: limit,
      skip: cursor ? 1 : 0,
      cursor: cursor ? { id: cursor } : undefined,
    });

    const nextCursor = orders.length === limit ? orders[orders.length - 1].id : null;

    return NextResponse.json(
      {
        data: orders.map((o) => ({
          id: o.id,
          maker: o.maker,
          chainId: o.chainId,
          logic: o.logic,
          tokenIn: o.tokenIn,
          tokenOut: o.tokenOut,
          amountIn: o.amountIn.toString(),
          amountOut: o.amountOut.toString(),
          expiry: o.expiry.toString(),
          nonce: o.nonce,
          orderHash: `0x${Buffer.from(o.orderHash).toString('hex')}`,
          signature: o.signature,
          publisher: o.publisher,
          publisherSig: o.publisherSig,
          status: o.status,
          filledIn: o.filledIn.toString(),
          filledOut: o.filledOut.toString(),
          meta: o.meta,
          lastSeen: o.lastSeen,
          createdAt: o.createdAt,
          updatedAt: o.updatedAt,
        })),
        nextCursor,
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
