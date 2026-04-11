import React, { useEffect, useMemo, useState } from 'react';
import { useAccount, usePublicClient, useWriteContract } from 'wagmi';
import { encodeFunctionData, formatUnits, getAddress } from 'viem';
import { Market, Token } from '../types';
import { MOSS_CONFIG } from '../mossConfig';
import {
  APP_RUNTIME_ABI,
  ensurePeerDexRuntimeAccess,
  type Eip1193Provider,
} from '../runtime';
import {
  buildPeerDexContractOrder,
  getPeerDexCancelFunctionName,
} from '../lib/peerdexOrder';
import { compactUiText } from '../uiFeedback';
import { enqueuePeerDexReceiptSync, syncPeerDexReceipt } from '../receiptSync';

const EXPLORER_BASE =
  MOSS_CONFIG.CHAIN_ID === 11155111
    ? 'https://sepolia.etherscan.io'
    : MOSS_CONFIG.CHAIN_ID === 1
      ? 'https://etherscan.io'
      : null;

type HistoryItem = {
  id: string;
  maker?: string;
  txHash?: string;
  side: 'buy' | 'sell';
  role?: 'maker' | 'taker';
  price: number;
  amount: number;
  total: number;
  filledAmount?: number;
  originalAmount?: number;
  filledTotal?: number;
  originalTotal?: number;
  status: string;
  createdAt?: string;
  expiry?: string;
  isExpired?: boolean;
  raw?: {
    tokenIn: string;
    tokenOut: string;
    amountIn: string;
    amountOut: string;
    expiry: string;
    nonce: string;
  };
};

interface TradeHistoryProps {
  market: Market;
  baseToken: Token;
  quoteToken: Token;
  refreshTrigger?: number;
  status?: string;
  includeExpired?: boolean;
  emptyText?: string;
  showCancel?: boolean;
  onAction?: () => void;
  mode?: 'orders' | 'trades';
}

const PEER_DEX_ABI = [
  {
    type: 'function',
    name: 'cancelSignedTokenForTokenOrder',
    inputs: [
      {
        name: 'order',
        type: 'tuple',
        components: [
          { name: 'tokenIn', type: 'address' },
          { name: 'tokenOut', type: 'address' },
          { name: 'amountIn', type: 'uint256' },
          { name: 'amountOut', type: 'uint256' },
          { name: 'expiry', type: 'uint256' },
          { name: 'nonce', type: 'uint256' },
        ],
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'cancelSignedNativeForTokenOrder',
    inputs: [
      {
        name: 'order',
        type: 'tuple',
        components: [
          { name: 'erc20', type: 'address' },
          { name: 'nativeAmount', type: 'uint256' },
          { name: 'tokenAmount', type: 'uint256' },
          { name: 'expiry', type: 'uint256' },
          { name: 'nonce', type: 'uint256' },
        ],
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'cancelSignedTokenForNativeOrder',
    inputs: [
      {
        name: 'order',
        type: 'tuple',
        components: [
          { name: 'erc20', type: 'address' },
          { name: 'nativeAmount', type: 'uint256' },
          { name: 'tokenAmount', type: 'uint256' },
          { name: 'expiry', type: 'uint256' },
          { name: 'nonce', type: 'uint256' },
        ],
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
] as const;

const areTradeHistoryPropsEqual = (prev: TradeHistoryProps, next: TradeHistoryProps) => {
  return (
    prev.market.base.symbol === next.market.base.symbol &&
    prev.market.quote.symbol === next.market.quote.symbol &&
    prev.baseToken.address === next.baseToken.address &&
    prev.quoteToken.address === next.quoteToken.address &&
    prev.refreshTrigger === next.refreshTrigger &&
    prev.status === next.status &&
    prev.includeExpired === next.includeExpired &&
    prev.emptyText === next.emptyText &&
    prev.showCancel === next.showCancel &&
    prev.mode === next.mode
  );
};

const TradeHistory: React.FC<TradeHistoryProps> = ({
  market,
  baseToken,
  quoteToken,
  refreshTrigger = 0,
  status = 'all',
  includeExpired = true,
  emptyText = 'No history',
  showCancel = false,
  onAction,
  mode = 'orders',
}) => {
  const { address: account, connector } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const [isMounted, setIsMounted] = useState(false);
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionTxHash, setActionTxHash] = useState<`0x${string}` | null>(null);
  const [cancelingId, setCancelingId] = useState<string | null>(null);

  const baseAddr = baseToken.address?.toLowerCase();
  const quoteAddr = quoteToken.address?.toLowerCase();
  const baseDecimals = baseToken.decimals ?? 18;
  const quoteDecimals = quoteToken.decimals ?? 18;

  const formatTime = (value?: string) => {
    if (!value) return '--';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '--';
    const pad = (val: number) => String(val).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  };

  const formatTimeShort = (value?: string) => {
    if (!value) return '--';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '--';
    const pad = (val: number) => String(val).padStart(2, '0');
    return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  };

  const getStatusClass = (status: string) => {
    const normalized = status.toLowerCase();
    if (normalized === 'open') return 'text-peer-lime';
    if (normalized === 'filled') return 'text-peer-cyan';
    if (normalized === 'expired') return 'text-peer-pink';
    if (normalized === 'cancelled') return 'text-indigo-400';
    return 'text-indigo-300';
  };

  const getRoleBadgeClass = (role?: HistoryItem['role']) => {
    if (role === 'maker') return 'border-cyan-600 bg-cyan-950 text-cyan-200';
    if (role === 'taker') return 'border-peer-pink bg-peer-pink/10 text-peer-pink';
    return 'border-indigo-700 bg-indigo-900 text-indigo-300';
  };

  const refreshItems = () => {
    setItems((prev) => [...prev]);
  };

  const handleCancel = async (row: HistoryItem) => {
    if (!account) return;
    if (!row.raw || !row.maker) {
      setActionTxHash(null);
      setActionError('Missing order details');
      return;
    }
    if (!MOSS_CONFIG.CONTRACTS.peerDex || MOSS_CONFIG.CONTRACTS.peerDex === '0x0000000000000000000000000000000000000000') {
      setActionTxHash(null);
      setActionError('PeerDex configuration missing');
      return;
    }
    if (!publicClient) {
      setActionTxHash(null);
      setActionError('RPC not initialized');
      return;
    }
    const provider = (await connector?.getProvider?.().catch(() => undefined)) as
      | Eip1193Provider
      | undefined;
    if (row.maker.toLowerCase() !== account.toLowerCase()) {
      setActionTxHash(null);
      setActionError('Not the order owner');
      return;
    }
    const makerAccess = await ensurePeerDexRuntimeAccess({
      wallet: getAddress(account),
      provider,
      publicClient: publicClient ?? undefined,
    });
    if (!makerAccess.ok) {
      setActionTxHash(null);
      setActionError(makerAccess.reason || 'PeerDex not available on this wallet');
      return;
    }

    setActionError(null);
    setActionTxHash(null);
    setCancelingId(row.id);
    try {
      const contractOrder = buildPeerDexContractOrder({
        tokenIn: getAddress(row.raw.tokenIn),
        tokenOut: getAddress(row.raw.tokenOut),
        amountIn: BigInt(row.raw.amountIn),
        amountOut: BigInt(row.raw.amountOut),
        expiry: BigInt(row.raw.expiry),
        nonce: BigInt(row.raw.nonce),
      });

      const cancelData = encodeFunctionData({
        abi: PEER_DEX_ABI,
        functionName: getPeerDexCancelFunctionName(contractOrder.kind),
        args: [contractOrder.order],
      });

      const txHash = await writeContractAsync({
        address: getAddress(account),
        abi: APP_RUNTIME_ABI,
        functionName: 'executeApp',
        args: [MOSS_CONFIG.CONTRACTS.peerDex, cancelData],
      });
      enqueuePeerDexReceiptSync(txHash as `0x${string}`);

      const receipt = await publicClient.waitForTransactionReceipt({
        hash: txHash as `0x${string}`,
      });
      setActionTxHash(txHash as `0x${string}`);

      try {
        await syncPeerDexReceipt({ txHash: receipt.transactionHash });
      } catch (syncError) {
        console.error(syncError);
      }

      setItems((prev) => prev.filter((item) => item.id !== row.id));
      onAction?.();
      refreshItems();
    } catch (err: any) {
      setActionTxHash(null);
      setActionError(compactUiText(err?.shortMessage || err?.message || 'Cancel failed', 120));
    } finally {
      setCancelingId(null);
    }
  };

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    const fetchHistory = async () => {
      if (!isMounted || !account || !baseAddr || !quoteAddr) {
        setItems([]);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const maker = getAddress(account);
        const baseOrigin =
          typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
        const ordersBaseUrl = new URL(MOSS_CONFIG.OFFCHAIN_API, baseOrigin);
        const tradesBaseUrl = new URL('/api/peerdex/trades', baseOrigin);

        const buildUrl = (baseUrl: URL) => {
          const url = new URL(baseUrl.toString());
          if (status) {
            url.searchParams.set('status', status);
          }
          if (includeExpired && mode === 'orders') {
            url.searchParams.set('includeExpired', '1');
          }
          url.searchParams.set('chainId', String(MOSS_CONFIG.CHAIN_ID));
          if (mode === 'trades') {
            url.searchParams.set('participant', maker);
          } else {
            url.searchParams.set('maker', maker);
          }
          if (MOSS_CONFIG.CONTRACTS.peerDex && MOSS_CONFIG.CONTRACTS.peerDex !== '0x0000000000000000000000000000000000000000') {
            url.searchParams.set('logic', MOSS_CONFIG.CONTRACTS.peerDex);
          }
          url.searchParams.set('pairTokenA', getAddress(baseToken.address!));
          url.searchParams.set('pairTokenB', getAddress(quoteToken.address!));
          url.searchParams.set('limit', '50');
          return url.toString();
        };

        const baseUrl = mode === 'trades' ? tradesBaseUrl : ordersBaseUrl;
        const response = await fetch(buildUrl(baseUrl), {
          cache: 'no-store',
          signal: controller.signal,
        });
        const json = await response.json();
        if (!response.ok) {
          throw new Error(json?.error || `HTTP ${response.status}`);
        }
        const data = Array.isArray(json?.data) ? json.data : [];
        const deduped = new Map<string, any>();
        if (mode === 'orders') {
          data.forEach((item: any) => {
            const id = item.orderHash || item.id;
            if (id) deduped.set(id, item);
          });
        }

        const nowSec = BigInt(Math.floor(Date.now() / 1000));
        const parsed: HistoryItem[] = [];
        const source = mode === 'orders' ? Array.from(deduped.values()) : data;
        source.forEach((item: any) => {
          if (mode === 'trades') {
            const tokenIn = String(item.tokenIn || '').toLowerCase();
            const tokenOut = String(item.tokenOut || '').toLowerCase();
            const makerWallet = item.maker;
            const fillerWallet = item.filler;
            const fillIn = BigInt(item.fillIn ?? 0);
            const fillOut = BigInt(item.fillOut ?? 0);
            const id = item.id || item.tradeId;
            const statusRaw = String(item.status || 'filled').toLowerCase();
            const makerLower = makerWallet ? makerWallet.toLowerCase() : '';
            const fillerLower = fillerWallet ? String(fillerWallet).toLowerCase() : '';
            const accountLower = maker.toLowerCase();
            const isMaker = makerLower && makerLower === accountLower;
            const isTaker = fillerLower && fillerLower === accountLower;
            const role = isMaker ? 'maker' : isTaker ? 'taker' : undefined;
            if (!id) return;

            if (tokenIn === baseAddr && tokenOut === quoteAddr) {
              const baseAmt = Number(formatUnits(fillIn, baseDecimals));
              const quoteAmt = Number(formatUnits(fillOut, quoteDecimals));
              if (!baseAmt || !quoteAmt) return;
              const orderSide: HistoryItem['side'] = 'sell';
              const mySide: HistoryItem['side'] = role === 'taker' ? 'buy' : orderSide;
              parsed.push({
                id,
                maker: makerWallet,
                txHash: item.txHash,
                side: mySide,
                role,
                price: quoteAmt / baseAmt,
                amount: baseAmt,
                total: quoteAmt,
                status: statusRaw,
                createdAt: item.createdAt,
                expiry: item.expiry?.toString?.() ?? item.expiry,
                isExpired: false,
                raw: {
                  tokenIn: item.tokenIn,
                  tokenOut: item.tokenOut,
                  amountIn: item.amountIn?.toString?.() ?? item.amountIn ?? '0',
                  amountOut: item.amountOut?.toString?.() ?? item.amountOut ?? '0',
                  expiry: item.expiry?.toString?.() ?? item.expiry ?? '0',
                  nonce: item.nonce?.toString?.() ?? item.nonce ?? '0',
                },
              });
            }
            if (tokenIn === quoteAddr && tokenOut === baseAddr) {
              const baseAmt = Number(formatUnits(fillOut, baseDecimals));
              const quoteAmt = Number(formatUnits(fillIn, quoteDecimals));
              if (!baseAmt || !quoteAmt) return;
              const orderSide: HistoryItem['side'] = 'buy';
              const mySide: HistoryItem['side'] = role === 'taker' ? 'sell' : orderSide;
              parsed.push({
                id,
                maker: makerWallet,
                txHash: item.txHash,
                side: mySide,
                role,
                price: quoteAmt / baseAmt,
                amount: baseAmt,
                total: quoteAmt,
                status: statusRaw,
                createdAt: item.createdAt,
                expiry: item.expiry?.toString?.() ?? item.expiry,
                isExpired: false,
                raw: {
                  tokenIn: item.tokenIn,
                  tokenOut: item.tokenOut,
                  amountIn: item.amountIn?.toString?.() ?? item.amountIn ?? '0',
                  amountOut: item.amountOut?.toString?.() ?? item.amountOut ?? '0',
                  expiry: item.expiry?.toString?.() ?? item.expiry ?? '0',
                  nonce: item.nonce?.toString?.() ?? item.nonce ?? '0',
                },
              });
            }
            return;
          }

          const amountIn = BigInt(item.amountIn ?? 0);
          const amountOut = BigInt(item.amountOut ?? 0);
          const tokenIn = String(item.tokenIn || '').toLowerCase();
          const tokenOut = String(item.tokenOut || '').toLowerCase();
          const makerWallet = item.maker;
          const raw = {
            tokenIn: item.tokenIn,
            tokenOut: item.tokenOut,
            amountIn: amountIn.toString(),
            amountOut: amountOut.toString(),
            expiry: item.expiry?.toString?.() ?? item.expiry ?? '0',
            nonce: item.nonce?.toString?.() ?? item.nonce ?? '0',
          };
          const id = item.orderHash || item.id;
          const expiryValue = BigInt(item.expiry ?? 0);
          const statusRaw = String(item.status || 'open').toLowerCase();
          const isExpired = expiryValue > 0n && expiryValue <= nowSec && statusRaw === 'open';
          const displayStatus = isExpired ? 'expired' : statusRaw;

          if (!id) return;
          if (mode === 'orders' && displayStatus !== 'open') return;
          if (tokenIn === baseAddr && tokenOut === quoteAddr) {
            const baseOriginal = Number(formatUnits(amountIn, baseDecimals));
            const quoteOriginal = Number(formatUnits(amountOut, quoteDecimals));
            const baseAmt = baseOriginal;
            const quoteAmt = quoteOriginal;
            if (!baseAmt || !quoteAmt) return;
            parsed.push({
              id,
              maker: makerWallet,
              side: 'sell',
              price: quoteAmt / baseAmt,
              amount: baseAmt,
              total: quoteAmt,
              filledAmount: displayStatus === 'filled' ? baseOriginal : 0,
              originalAmount: baseOriginal,
              filledTotal: displayStatus === 'filled' ? quoteOriginal : 0,
              originalTotal: quoteOriginal,
              status: displayStatus,
              createdAt: item.createdAt || item.updatedAt || item.lastSeen,
              expiry: item.expiry?.toString?.() ?? item.expiry,
              isExpired,
              raw,
            });
          }
          if (tokenIn === quoteAddr && tokenOut === baseAddr) {
            const baseOriginal = Number(formatUnits(amountOut, baseDecimals));
            const quoteOriginal = Number(formatUnits(amountIn, quoteDecimals));
            const baseAmt = baseOriginal;
            const quoteAmt = quoteOriginal;
            if (!baseAmt || !quoteAmt) return;
            parsed.push({
              id,
              maker: makerWallet,
              side: 'buy',
              price: quoteAmt / baseAmt,
              amount: baseAmt,
              total: quoteAmt,
              filledAmount: displayStatus === 'filled' ? baseOriginal : 0,
              originalAmount: baseOriginal,
              filledTotal: displayStatus === 'filled' ? quoteOriginal : 0,
              originalTotal: quoteOriginal,
              status: displayStatus,
              createdAt: item.createdAt || item.updatedAt || item.lastSeen,
              expiry: item.expiry?.toString?.() ?? item.expiry,
              isExpired,
              raw,
            });
          }
        });

        parsed.sort((a, b) => {
          const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return tb - ta;
        });

        setItems(parsed);
      } catch (err: any) {
        if (controller.signal.aborted) {
          return;
        }
        setError(compactUiText(err?.message || 'Failed to load history', 140));
        setItems([]);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    void fetchHistory();
    return () => {
      controller.abort();
    };
  }, [account, baseAddr, quoteAddr, baseDecimals, quoteDecimals, refreshTrigger, status, includeExpired, isMounted, mode]);

  const rows = useMemo(() => items.slice(0, 20), [items]);

  if (!isMounted || !account) {
    return (
      <div className="p-4 flex flex-col items-center justify-center h-full gap-2 opacity-60">
        <span className="text-indigo-400 font-bold text-sm">Connect wallet to view history</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      <div className="flex justify-between items-center px-3 py-2 text-[10px] uppercase font-black text-indigo-400 tracking-widest border-b border-indigo-800">
        <span className="w-[12%] text-left">Side</span>
        <span className="w-[18%] text-left">Price</span>
        <span className="w-[18%] text-right">Amt</span>
        <span className="w-[18%] text-right">Total</span>
        <span className="w-[20%] text-right">Status</span>
        <span className="w-[14%] text-right">Time</span>
      </div>
      <div className="flex-1 overflow-y-auto custom-scrollbar">
        {loading ? (
          <div className="text-center text-indigo-500 text-xs py-4">Loading...</div>
        ) : error ? (
          <div className="mx-auto max-w-[240px] break-words text-center text-peer-pink text-xs py-4">{compactUiText(error, 140)}</div>
        ) : rows.length === 0 ? (
          <div className="text-center text-indigo-500 text-xs py-4">{emptyText}</div>
        ) : (
          <div>
            {actionError && (
              <div className="mx-auto max-w-[240px] break-words text-center text-peer-pink text-[10px] py-2">{compactUiText(actionError, 120)}</div>
            )}
            {!actionError && actionTxHash && EXPLORER_BASE ? (
              <div className="mx-auto flex max-w-[240px] justify-center py-2">
                <button
                  type="button"
                  onClick={() => window.open(`${EXPLORER_BASE}/tx/${actionTxHash}`, '_blank', 'noopener,noreferrer')}
                  className="rounded-full bg-white px-3 py-1 text-[10px] font-black uppercase tracking-widest text-indigo-900 hover:bg-indigo-100"
                >
                  View
                </button>
              </div>
            ) : null}
            {rows.map((row) => {
              const canCancel =
                showCancel &&
                !row.isExpired &&
                row.status === 'open';
              const timeText = formatTimeShort(row.createdAt);
              const timeTitle = formatTime(row.createdAt);
              return (
                <div
                  key={row.id}
                  className={`flex items-center px-3 py-2 border-b border-indigo-800/60 text-xs ${row.isExpired ? 'opacity-50 pointer-events-none select-none' : ''}`}
                >
                  <span className={`w-[12%] text-left font-black ${row.side === 'buy' ? 'text-peer-lime' : 'text-peer-pink'}`}>
                    {row.side.toUpperCase()}
                  </span>
                  <span className="w-[18%] text-left font-mono text-indigo-100">
                    {row.price.toFixed(4)}
                  </span>
                  <span className="w-[18%] text-right font-mono text-indigo-200">
                    {row.amount.toFixed(4)}
                  </span>
                  <span className="w-[18%] text-right font-mono text-indigo-300">
                    {row.total.toFixed(4)}
                  </span>
                  <span className="w-[20%] text-right text-indigo-400 flex flex-col items-end gap-1">
                    <div className="flex items-center justify-end gap-1">
                      <span className={`font-bold ${getStatusClass(row.status)}`}>{row.status}</span>
                      {mode === 'trades' && row.role && (
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[9px] font-black uppercase tracking-widest ${getRoleBadgeClass(row.role)}`}
                        >
                          {row.role}
                        </span>
                      )}
                      {mode === 'trades' && row.txHash && EXPLORER_BASE ? (
                        <button
                          type="button"
                          onClick={() => window.open(`${EXPLORER_BASE}/tx/${row.txHash}`, '_blank', 'noopener,noreferrer')}
                          className="px-1.5 py-0.5 rounded border border-indigo-600 text-[9px] font-black uppercase tracking-wider text-indigo-200 hover:bg-indigo-800/60"
                        >
                          View
                        </button>
                      ) : null}
                      {canCancel && (
                        <button
                          onClick={() => handleCancel(row)}
                          className="px-1.5 py-0.5 rounded border border-indigo-600 text-[9px] font-black uppercase tracking-wider text-indigo-200 hover:bg-indigo-800/60 disabled:opacity-50 disabled:cursor-not-allowed"
                          disabled={cancelingId === row.id}
                        >
                          {cancelingId === row.id ? 'Canceling' : 'Cancel'}
                        </button>
                      )}
                    </div>
                    {mode === 'orders' && row.originalAmount !== undefined && row.filledAmount !== undefined && (
                      <span className="text-[10px] text-indigo-500">
                        Filled {row.filledAmount.toFixed(4)} / {row.originalAmount.toFixed(4)}
                      </span>
                    )}
                  </span>
                  <span className="w-[14%] text-right text-[10px] text-indigo-500 truncate" title={timeTitle}>
                    {timeText}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <div className="px-4 py-2 text-[10px] text-indigo-500 border-t border-indigo-800/60">
        Pair: {market.base.symbol}/{market.quote.symbol}
      </div>
    </div>
  );
};

export default React.memo(TradeHistory, areTradeHistoryPropsEqual);
