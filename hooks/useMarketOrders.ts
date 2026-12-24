import { useEffect, useMemo, useState } from 'react';
import { formatUnits, getAddress } from 'viem';
import { useAccount } from 'wagmi';
import { RUNTIME_CONFIG } from '../runtimeConfig';
import { normalizeUiError } from '../uiFeedback';
import type { Order, Token } from '../types';

type UseMarketOrdersParams = {
  baseToken: Token;
  quoteToken: Token;
  refreshTrigger?: number;
};

type UseMarketOrdersResult = {
  asks: Order[];
  bids: Order[];
  bestAsk: number | null;
  bestBid: number | null;
  loading: boolean;
  error: string | null;
};

const ORDERBOOK_FETCH_LIMIT = 50;

const sameOrderList = (left: Order[], right: Order[]) => {
  if (left === right) return true;
  if (left.length != right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    if (
      left[i].id !== right[i].id ||
      left[i].signature !== right[i].signature ||
      left[i].price !== right[i].price ||
      left[i].amount !== right[i].amount ||
      left[i].total !== right[i].total ||
      left[i].type !== right[i].type
    ) {
      return false;
    }
  }
  return true;
};

export function useMarketOrders({
  baseToken,
  quoteToken,
  refreshTrigger = 0,
}: UseMarketOrdersParams): UseMarketOrdersResult {
  const [asks, setAsks] = useState<Order[]>([]);
  const [bids, setBids] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { chainId } = useAccount();
  const activeChainId = chainId ?? RUNTIME_CONFIG.CHAIN_ID;

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    const fetchOrders = async (initial = false) => {
      const baseAddr = baseToken.address?.toLowerCase();
      const quoteAddr = quoteToken.address?.toLowerCase();
      const baseDecimals = baseToken.decimals ?? 18;
      const quoteDecimals = quoteToken.decimals ?? 18;

      if (!baseAddr || !quoteAddr) {
        if (!cancelled) {
          setAsks([]);
          setBids([]);
          setError(null);
          setLoading(false);
        }
        return;
      }

      if (initial) setLoading(true);
      setError(null);

      try {
        const baseUrl = new URL(
          RUNTIME_CONFIG.OFFCHAIN_API,
          typeof window !== 'undefined' ? window.location.origin : 'http://localhost',
        );

        const url = new URL(baseUrl.toString());
        url.searchParams.set('status', 'open');
        url.searchParams.set('chainId', String(activeChainId));
        if (
          RUNTIME_CONFIG.CONTRACTS.dex &&
          RUNTIME_CONFIG.CONTRACTS.dex !== '0x0000000000000000000000000000000000000000'
        ) {
          url.searchParams.set('logic', RUNTIME_CONFIG.CONTRACTS.dex);
        }
        url.searchParams.set('pairTokenA', getAddress(baseToken.address));
        url.searchParams.set('pairTokenB', getAddress(quoteToken.address));
        url.searchParams.set('limit', String(ORDERBOOK_FETCH_LIMIT));

        const res = await fetch(url.toString(), {
          cache: 'no-store',
          signal: controller.signal,
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json?.error || `HTTP ${res.status}`);
        }
        const data = Array.isArray(json?.data) ? json.data : [];

        const nextAsks: Order[] = [];
        const nextBids: Order[] = [];
        for (const item of data) {
          const amountIn = BigInt(item.amountIn ?? 0);
          const amountOut = BigInt(item.amountOut ?? 0);
          const tokenIn = String(item.tokenIn || '').toLowerCase();
          const tokenOut = String(item.tokenOut || '').toLowerCase();
          const signature =
            typeof item.signature === 'string' ? item.signature : item.signature?.signature;
          const raw = {
            tokenIn: item.tokenIn,
            tokenOut: item.tokenOut,
            amountIn: amountIn.toString(),
            amountOut: amountOut.toString(),
            expiry: item.expiry ?? '0',
            nonce: item.nonce ?? '0',
          };

          if (tokenIn === baseAddr && tokenOut === quoteAddr) {
            const baseAmt = Number(formatUnits(amountIn, baseDecimals));
            const quoteAmt = Number(formatUnits(amountOut, quoteDecimals));
            if (!baseAmt || !quoteAmt) {
              continue;
            }
            nextAsks.push({
              id: item.orderHash || item.id,
              maker: item.maker,
              orderHash: item.orderHash,
              price: quoteAmt / baseAmt,
              amount: baseAmt,
              total: quoteAmt,
              type: 'ask',
              signature,
              raw,
            });
            continue;
          }

          if (tokenIn === quoteAddr && tokenOut === baseAddr) {
            const baseAmt = Number(formatUnits(amountOut, baseDecimals));
            const quoteAmt = Number(formatUnits(amountIn, quoteDecimals));
            if (!baseAmt || !quoteAmt) {
              continue;
            }
            nextBids.push({
              id: item.orderHash || item.id,
              maker: item.maker,
              orderHash: item.orderHash,
              price: quoteAmt / baseAmt,
              amount: baseAmt,
              total: quoteAmt,
              type: 'bid',
              signature,
              raw,
            });
          }
        }

        nextAsks.sort((a, b) => a.price - b.price);
        nextBids.sort((a, b) => b.price - a.price);

        if (!cancelled) {
          setAsks((current) => (sameOrderList(current, nextAsks) ? current : nextAsks));
          setBids((current) => (sameOrderList(current, nextBids) ? current : nextBids));
        }
      } catch (err: any) {
        if (controller.signal.aborted) {
          return;
        }
        if (!cancelled) {
          setError(normalizeUiError(err?.message, 'Failed to load orders', 140));
          setAsks([]);
          setBids([]);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    let busy = false;
    const refresh = async (initial = false) => {
      if (busy || cancelled || (!initial && document.hidden)) return;
      busy = true;
      try { await fetchOrders(initial); } finally { busy = false; }
    };
    const resume = () => void refresh();
    void refresh(true);
    const timer = window.setInterval(resume, 10000);
    document.addEventListener('visibilitychange', resume);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', resume);
      cancelled = true;
      controller.abort();
    };
  }, [
    baseToken.address,
    baseToken.decimals,
    quoteToken.address,
    quoteToken.decimals,
    refreshTrigger,
    activeChainId,
  ]);

  const bestAsk = useMemo(() => (asks.length ? asks[0].price : null), [asks]);
  const bestBid = useMemo(() => (bids.length ? bids[0].price : null), [bids]);

  return {
    asks,
    bids,
    bestAsk,
    bestBid,
    loading,
    error,
  };
}
