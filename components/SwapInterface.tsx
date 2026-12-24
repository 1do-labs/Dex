import { pqAccounts } from '../runtimeConfig';
import React, { useEffect, useMemo, useState } from 'react';
import { useAccount, usePublicClient } from 'wagmi';
import { Address, erc20Abi, formatUnits, getAddress, parseUnits } from 'viem';
import { Market, Order, Token } from '../types';
import Button from './Button';
import TokenIcon from './TokenIcon';
import { RUNTIME_CONFIG } from '../runtimeConfig';
import { ensureDexRuntimeAccess, type Eip1193Provider } from '../runtime';
import { signOffchainOrder } from '../services/offchainOrders';
import { isNativeAsset } from '../lib/dexOrder';
import { compactUiText, normalizeUiError } from '../uiFeedback';
import { useWalletBalance } from '../hooks/useWalletBalance';

interface TradeInterfaceProps {
  payToken: Token;
  receiveToken: Token;
  market: Market;
  externalAmount: string;
  onAmountChange: (val: string) => void;
  onOrderPlaced?: () => void;
  selectedOrder?: Order | null;
}


const sameSelectedOrder = (left?: Order | null, right?: Order | null) => {
  if (left === right) return true;
  if (!left || !right) return !left && !right;
  return (
    left.id === right.id &&
    left.type === right.type &&
    left.amount === right.amount &&
    left.total === right.total &&
    left.price === right.price
  );
};

const sameToken = (left: Token, right: Token) => {
  return (
    left.symbol === right.symbol &&
    left.name === right.name &&
    left.address === right.address &&
    left.decimals === right.decimals &&
    left.color === right.color &&
    left.textColor === right.textColor &&
    left.icon === right.icon
  );
};

const TradeInterface: React.FC<TradeInterfaceProps> = ({ 
  payToken, 
  receiveToken, 
  market,
  externalAmount,
  onAmountChange,
  onOrderPlaced,
  selectedOrder
}) => {
  
  const [isProcessing, setIsProcessing] = useState(false);
  const [isReverseProcessing, setIsReverseProcessing] = useState(false);
  const [status, setStatus] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [reverseStatus, setReverseStatus] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [needsInstall, setNeedsInstall] = useState(false);
  const [reverseNeedsInstall, setReverseNeedsInstall] = useState(false);
  const [accessHint, setAccessHint] = useState<'install' | 'enable' | null>(null);
  const [reverseAccessHint, setReverseAccessHint] = useState<'install' | 'enable' | null>(null);
  const [receiveAmountInput, setReceiveAmountInput] = useState('');
  const [reversePayAmountInput, setReversePayAmountInput] = useState('');
  const [reverseReceiveAmountInput, setReverseReceiveAmountInput] = useState('');
  const [showExpirySettings, setShowExpirySettings] = useState(false);
  const [expirySeconds, setExpirySeconds] = useState<number>(604800);
  const [expiryMode, setExpiryMode] = useState<'relative' | 'absolute' | 'never'>('relative');
  const [expiryTimestamp, setExpiryTimestamp] = useState<number | null>(null);
  const [expiryDeadlineInput, setExpiryDeadlineInput] = useState<string>('');
  const [expiryError, setExpiryError] = useState<string | null>(null);
  const [showReverseExpirySettings, setShowReverseExpirySettings] = useState(false);
  const [reverseExpirySeconds, setReverseExpirySeconds] = useState<number>(604800);
  const [reverseExpiryMode, setReverseExpiryMode] = useState<'relative' | 'absolute' | 'never'>('relative');
  const [reverseExpiryTimestamp, setReverseExpiryTimestamp] = useState<number | null>(null);
  const [reverseExpiryDeadlineInput, setReverseExpiryDeadlineInput] = useState<string>('');
  const [reverseExpiryError, setReverseExpiryError] = useState<string | null>(null);
  const { address: connected, chainId, connector } = useAccount();
  const [selected, setSelected] = useState('');
  const account = connected && (pqAccounts.find((a) => a === selected) ?? connected);
  const publicClient = usePublicClient();
  const activeChainId = chainId ?? publicClient?.chain?.id ?? RUNTIME_CONFIG.CHAIN_ID;
  const payBalanceQuery = useWalletBalance({
    account,
    tokenAddress: payToken.address,
    decimals: payToken.decimals,
    connector,
    publicClient: publicClient ?? undefined,
    enabled: Boolean(account && payToken.address),
  });
  const receiveBalanceQuery = useWalletBalance({
    account,
    tokenAddress: receiveToken.address,
    decimals: receiveToken.decimals,
    connector,
    publicClient: publicClient ?? undefined,
    enabled: Boolean(account && receiveToken.address),
  });

  const formattedPayBalance = useMemo(() => {
    if (!payBalanceQuery.data) return null;
    return Number.parseFloat(formatUnits(payBalanceQuery.data.value, payBalanceQuery.data.decimals)).toFixed(5);
  }, [payBalanceQuery.data]);
  const formattedReceiveBalance = useMemo(() => {
    if (!receiveBalanceQuery.data) return null;
    return Number.parseFloat(formatUnits(receiveBalanceQuery.data.value, receiveBalanceQuery.data.decimals)).toFixed(5);
  }, [receiveBalanceQuery.data]);

  const computeQuotePerBase = (amountIn: number, amountOut: number, tokenIn: Token, tokenOut: Token) => {
    if (!amountIn || !amountOut) return 0;
    const isInBase = tokenIn.symbol === market.base.symbol;
    const isOutBase = tokenOut.symbol === market.base.symbol;
    if (isInBase) return amountOut / amountIn;
    if (isOutBase) return amountIn / amountOut;
    return amountOut / amountIn;
  };

  const computedPrice = useMemo(() => {
    const amount = parseFloat(externalAmount) || 0;
    const receive = parseFloat(receiveAmountInput) || 0;
    const price = computeQuotePerBase(amount, receive, payToken, receiveToken);
    if (!Number.isFinite(price) || price <= 0) return '0.00';
    return price.toFixed(5);
  }, [externalAmount, receiveAmountInput, payToken, receiveToken, market.base.symbol, market.quote.symbol]);

  const computedReversePrice = useMemo(() => {
    const amount = parseFloat(reversePayAmountInput) || 0;
    const receive = parseFloat(reverseReceiveAmountInput) || 0;
    const price = computeQuotePerBase(amount, receive, receiveToken, payToken);
    if (!Number.isFinite(price) || price <= 0) return '0.00';
    return price.toFixed(5);
  }, [reversePayAmountInput, reverseReceiveAmountInput, payToken, receiveToken, market.base.symbol, market.quote.symbol]);

  useEffect(() => {
    if (!selectedOrder) return;
    const amount = selectedOrder.amount.toFixed(5);
    const total = selectedOrder.total.toFixed(5);
    if (selectedOrder.type === 'bid') {
      onAmountChange(amount);
      setReceiveAmountInput(total);
    } else {
      setReversePayAmountInput(total);
      setReverseReceiveAmountInput(amount);
    }
  }, [selectedOrder, onAmountChange]);

  const formatDatetimeLocal = (date: Date) => {
    const pad = (val: number) => String(val).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  };

  const expiryLabel = useMemo(() => {
    if (expiryMode === 'never') return 'Never';
    if (expiryMode === 'absolute' && expiryTimestamp) {
      const date = new Date(expiryTimestamp * 1000);
      const pad = (val: number) => String(val).padStart(2, '0');
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
    }
    if (expirySeconds % 86400 === 0) return `${expirySeconds / 86400}d`;
    if (expirySeconds % 3600 === 0) return `${expirySeconds / 3600}h`;
    if (expirySeconds % 60 === 0) return `${expirySeconds / 60}m`;
    return `${expirySeconds}s`;
  }, [expiryMode, expirySeconds, expiryTimestamp]);

  const reverseExpiryLabel = useMemo(() => {
    if (reverseExpiryMode === 'never') return 'Never';
    if (reverseExpiryMode === 'absolute' && reverseExpiryTimestamp) {
      const date = new Date(reverseExpiryTimestamp * 1000);
      const pad = (val: number) => String(val).padStart(2, '0');
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
    }
    if (reverseExpirySeconds % 86400 === 0) return `${reverseExpirySeconds / 86400}d`;
    if (reverseExpirySeconds % 3600 === 0) return `${reverseExpirySeconds / 3600}h`;
    if (reverseExpirySeconds % 60 === 0) return `${reverseExpirySeconds / 60}m`;
    return `${reverseExpirySeconds}s`;
  }, [reverseExpiryMode, reverseExpirySeconds, reverseExpiryTimestamp]);

  const ensureWalletSupportsDex = async (wallet: Address) => {
    const provider = (await connector?.getProvider?.().catch(() => undefined)) as
      | Eip1193Provider
      | undefined;
    return ensureDexRuntimeAccess({
      wallet,
      provider,
      publicClient: publicClient ?? undefined,
    });
  };

  const openExpirySettings = () => {
    const now = Date.now();
    const targetMs =
      expiryMode === 'absolute' && expiryTimestamp
        ? expiryTimestamp * 1000
        : now + expirySeconds * 1000;
    setExpiryDeadlineInput(formatDatetimeLocal(new Date(targetMs)));
    setExpiryError(null);
    setShowExpirySettings(true);
  };

  const applyDeadline = () => {
    if (!expiryDeadlineInput) {
      setExpiryError('Please select a deadline');
      return;
    }
    const date = new Date(expiryDeadlineInput);
    if (Number.isNaN(date.getTime())) {
      setExpiryError('Invalid deadline');
      return;
    }
    const ts = Math.floor(date.getTime() / 1000);
    const nowSec = Math.floor(Date.now() / 1000);
    if (ts <= nowSec) {
      setExpiryError('Deadline must be in the future');
      return;
    }
    setExpiryMode('absolute');
    setExpiryTimestamp(ts);
    setExpiryError(null);
  };

  const openReverseExpirySettings = () => {
    const now = Date.now();
    const targetMs =
      reverseExpiryMode === 'absolute' && reverseExpiryTimestamp
        ? reverseExpiryTimestamp * 1000
        : now + reverseExpirySeconds * 1000;
    setReverseExpiryDeadlineInput(formatDatetimeLocal(new Date(targetMs)));
    setReverseExpiryError(null);
    setShowReverseExpirySettings(true);
  };

  const applyReverseDeadline = () => {
    if (!reverseExpiryDeadlineInput) {
      setReverseExpiryError('Please select a deadline');
      return;
    }
    const date = new Date(reverseExpiryDeadlineInput);
    if (Number.isNaN(date.getTime())) {
      setReverseExpiryError('Invalid deadline');
      return;
    }
    const ts = Math.floor(date.getTime() / 1000);
    const nowSec = Math.floor(Date.now() / 1000);
    if (ts <= nowSec) {
      setReverseExpiryError('Deadline must be in the future');
      return;
    }
    setReverseExpiryMode('absolute');
    setReverseExpiryTimestamp(ts);
    setReverseExpiryError(null);
  };

  const getDecimals = async (token: Token) => {
    if (token.address && isNativeAsset(token.address)) return 18;
    if (token.decimals !== undefined) return token.decimals;
    if (!publicClient || !token.address) return 18;
    try {
      const client = publicClient as any;
      return (await client.readContract({
        address: getAddress(token.address),
        abi: erc20Abi,
        functionName: 'decimals',
      })) as number;
    } catch {
      return 18;
    }
  };

  const submitOrder = async ({
    payToken,
    receiveToken,
    amountInStr,
    amountOutStr,
    payBalanceOverride,
    expiryMode,
    expirySeconds,
    expiryTimestamp,
    setProcessing,
    setStatus,
    setNeedsInstall,
    setAccessHint,
    onClear,
  }: {
    payToken: Token;
    receiveToken: Token;
    amountInStr: string;
    amountOutStr: string;
    payBalanceOverride?: { value: bigint; decimals: number } | null;
    expiryMode: 'relative' | 'absolute' | 'never';
    expirySeconds: number;
    expiryTimestamp: number | null;
    setProcessing: (val: boolean) => void;
    setStatus: (val: { type: 'success' | 'error' | 'info'; text: string } | null) => void;
    setNeedsInstall: (val: boolean) => void;
    setAccessHint: (val: 'install' | 'enable' | null) => void;
    onClear: () => void;
  }) => {
    setProcessing(true);
    setStatus(null);
    setNeedsInstall(false);
    setAccessHint(null);
    try {
      if (!account) throw new Error('Connect wallet first');
      if (chainId !== RUNTIME_CONFIG.CHAIN_ID) throw new Error('Switch to ' + RUNTIME_CONFIG.CHAIN_NAME);
      if (!payToken.address || !receiveToken.address) throw new Error('Select tokens');

      const trimmedAmountIn = amountInStr?.trim() || '';
      const trimmedAmountOut = amountOutStr?.trim() || '';
      if (!trimmedAmountIn || Number(trimmedAmountIn) <= 0) throw new Error('Invalid amount');
      if (!trimmedAmountOut || Number(trimmedAmountOut) <= 0) throw new Error('Invalid amount');

      const walletAccess = await ensureWalletSupportsDex(getAddress(account) as Address);
      if (!walletAccess.ok) {
        const hint = walletAccess.code === 'not-installed' ? 'install' : walletAccess.code === 'not-enabled' ? 'enable' : null;
        setNeedsInstall(Boolean(hint));
        setAccessHint(hint);
        setStatus({
          type: 'error',
          text:
            walletAccess.code === 'not-installed'
              ? 'Dex is not available'
              : walletAccess.code === 'not-enabled'
                ? 'Dex not enabled'
                : normalizeUiError(walletAccess.reason, 'Unable to place order'),
        });
        if (walletAccess.code !== 'not-installed' && walletAccess.code !== 'not-enabled') {
          console.warn(walletAccess.reason || 'Dex access check failed');
        }
        return;
      }

      const decimalsIn = await getDecimals(payToken);
      const decimalsOut = await getDecimals(receiveToken);
      const amountIn = parseUnits(trimmedAmountIn, decimalsIn);
      if (payBalanceOverride?.value !== undefined && payBalanceOverride?.value !== null) {
        const balanceValue = BigInt(payBalanceOverride.value ?? 0n);
        if (amountIn > balanceValue) {
          setStatus({ type: 'error', text: `Insufficient ${payToken.symbol} balance` });
          return;
        }
      }
      const amountOut = parseUnits(trimmedAmountOut, decimalsOut);
      const nowSec = Math.floor(Date.now() / 1000);
      const expiry =
        expiryMode === 'never'
          ? 0n
          : expiryMode === 'absolute'
            ? BigInt(expiryTimestamp || nowSec + expirySeconds)
            : BigInt(nowSec + expirySeconds);
      if (expiryMode === 'absolute' && expiryTimestamp && expiryTimestamp <= nowSec) {
        throw new Error('Deadline must be in the future');
      }
      const nonce = BigInt(Date.now());

      const ownerProvider = (await connector?.getProvider()) as Eip1193Provider;
      if (!ownerProvider) throw new Error('No wallet found');

      const { signature } = await signOffchainOrder({
        maker: getAddress(account) as Address,
        tokenIn: getAddress(payToken.address),
        tokenOut: getAddress(receiveToken.address),
        amountIn,
        amountOut,
        expiry,
        nonce,
        chainId: BigInt(activeChainId),
        ownerProvider,
      });

      const payload = {
        maker: getAddress(account),
        order: {
          tokenIn: getAddress(payToken.address),
          tokenOut: getAddress(receiveToken.address),
          amountIn: amountIn.toString(),
          amountOut: amountOut.toString(),
          expiry: expiry.toString(),
          nonce: nonce.toString(),
        },
        signature,
        chainId: activeChainId,
        logic: RUNTIME_CONFIG.CONTRACTS.dex,
      };

      setNeedsInstall(false);

      if (RUNTIME_CONFIG.OFFCHAIN_API) {
         try {
             const apiUrl = new URL(RUNTIME_CONFIG.OFFCHAIN_API, window.location.origin);
             const res = await fetch(apiUrl.toString(), {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(payload),
             });
             const data = await res.json();
             if (res.ok && data.ok) {
                 onOrderPlaced?.();
                 setStatus({ type: 'success', text: 'Order placed' });
             } else {
                 console.warn(`Order failed: ${data.error || 'Unknown error'}`);
                 setStatus({ type: 'error', text: normalizeUiError(data?.error, 'Order failed') });
             }
         } catch (e: any) {
             console.error(e);
             setStatus({ type: 'error', text: normalizeUiError(e?.shortMessage || e?.message, 'Order failed') });
         }
      } else {
        setStatus({ type: 'success', text: 'Order signed locally' });
      }

      onClear();
    } catch (err: any) {
      console.error(err);
      setNeedsInstall(false);
      setAccessHint(null);
      setStatus({ type: 'error', text: normalizeUiError(err?.shortMessage || err?.message, 'Action failed') });
    } finally {
      setProcessing(false);
    }
  };

  const handleTrade = async () => {
    await submitOrder({
      payToken,
      receiveToken,
      amountInStr: externalAmount,
      amountOutStr: receiveAmountInput,
      payBalanceOverride: payBalanceQuery.data ?? undefined,
      expiryMode,
      expirySeconds,
      expiryTimestamp,
      setProcessing: setIsProcessing,
      setStatus,
      setNeedsInstall,
      setAccessHint,
      onClear: () => {
        onAmountChange('');
        setReceiveAmountInput('');
      },
    });
  };

  const handleReverseTrade = async () => {
    await submitOrder({
      payToken: receiveToken,
      receiveToken: payToken,
      amountInStr: reversePayAmountInput,
      amountOutStr: reverseReceiveAmountInput,
      payBalanceOverride: receiveBalanceQuery.data ?? undefined,
      expiryMode: reverseExpiryMode,
      expirySeconds: reverseExpirySeconds,
      expiryTimestamp: reverseExpiryTimestamp,
      setProcessing: setIsReverseProcessing,
      setStatus: setReverseStatus,
      setNeedsInstall: setReverseNeedsInstall,
      setAccessHint: setReverseAccessHint,
      onClear: () => {
        setReversePayAmountInput('');
        setReverseReceiveAmountInput('');
      },
    });
  };

  return (
    <div className="flex flex-col gap-4 relative h-full">
      {connected && <label className="block text-xs font-bold text-indigo-200">
        Order maker
        <select aria-label="Order maker" className="mt-1 w-full rounded-lg border border-indigo-700 bg-indigo-950 p-2 font-mono"
          value={selected} onChange={(e) => setSelected(e.target.value)}>
          <option value="">Connected · {connected.slice(0, 8)}…{connected.slice(-4)}</option>
          {pqAccounts.map((a) => <option value={a} key={a}>leanSPHINCS · {a.slice(0, 8)}…{a.slice(-4)}</option>)}
        </select>
        {selected && <span className="break-all font-mono">{selected}</span>}
      </label>}
      <div className="flex justify-end items-center text-[10px] text-indigo-300 font-black uppercase tracking-widest">
        <button
          type="button"
          onClick={openExpirySettings}
          className="px-2 py-1 rounded-lg border border-indigo-800 bg-indigo-900/50 text-indigo-300 hover:text-white transition-colors"
        >
          Expiry: {expiryLabel}
        </button>
      </div>

      {(status || needsInstall) && (
        <div className="p-3 bg-indigo-900/80 rounded-xl text-xs font-bold border-2 border-indigo-700 shadow-lg animate-fade-in break-words">
          {status && (
            <div
              className={
                status.type === 'success'
                  ? 'text-peer-lime'
                  : status.type === 'error'
                    ? 'text-peer-pink'
                    : 'text-indigo-200'
              }
            >
              {compactUiText(status.text, 140)}
            </div>
          )}
          {needsInstall && (
            <>
              <div className="text-indigo-200 mt-2">
                {accessHint === 'enable'
                  ? 'Enable Dex in 1Do Settings first.'
                  : 'Dex is not available in the current runtime registry.'}
              </div>
              <a
                href="https://app.1do.io"
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-flex items-center justify-center px-3 py-1 rounded-lg bg-peer-cyan text-indigo-900 text-[10px] font-black uppercase tracking-widest border-b-4 border-cyan-700 hover:opacity-90 transition-colors"
              >
                {accessHint === 'enable' ? 'Open 1Do Settings' : 'Open 1Do App'}
              </a>
            </>
          )}
        </div>
      )}

      {showExpirySettings && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-indigo-950/90 backdrop-blur-md"
            onClick={() => setShowExpirySettings(false)}
          ></div>
          <div className="relative w-full max-w-md bg-peer-card rounded-2xl border-4 border-indigo-800 shadow-2xl p-4 md:p-6 flex flex-col gap-4">
            <div className="flex justify-between items-center text-xs font-black uppercase tracking-widest text-indigo-300">
              <span>Order Expiry</span>
              <button
                type="button"
                onClick={() => setShowExpirySettings(false)}
                className="text-indigo-400 hover:text-white"
              >
                Close
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {[900, 1800, 3600, 14400, 86400, 0].map((seconds) => {
                const label =
                  seconds === 0
                    ? 'Never'
                    : seconds === 900
                      ? '15m'
                      : seconds === 1800
                        ? '30m'
                        : seconds === 3600
                          ? '1h'
                          : seconds === 14400
                            ? '4h'
                            : '1d';
                const isActive = expiryMode === 'relative' && expirySeconds === seconds;
                const isNever = expiryMode === 'never' && seconds === 0;
                return (
                  <button
                    key={seconds}
                    type="button"
                    onClick={() => {
                      if (seconds === 0) {
                        setExpiryMode('never');
                      } else {
                        setExpiryMode('relative');
                        setExpirySeconds(seconds);
                      }
                      setExpiryTimestamp(null);
                      setExpiryError(null);
                    }}
                    className={`px-3 py-1 rounded-lg text-[10px] font-black border-b-2 transition-colors ${isActive || isNever ? 'bg-peer-cyan text-indigo-900 border-cyan-700' : 'bg-indigo-900/60 text-indigo-300 border-indigo-800 hover:text-white'}`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-[10px] text-indigo-300 font-black uppercase tracking-widest">
                Deadline (Local Time)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="datetime-local"
                  value={expiryDeadlineInput}
                  onChange={(e) => {
                    setExpiryDeadlineInput(e.target.value);
                    setExpiryError(null);
                  }}
                  className="w-full bg-transparent text-white font-mono text-sm font-bold focus:outline-none placeholder-indigo-700 border-b border-indigo-700 pb-1"
                />
                <button
                  type="button"
                  onClick={applyDeadline}
                  className="px-3 py-1 rounded-lg text-[10px] font-black bg-indigo-800 border-b-2 border-indigo-950 text-indigo-200 hover:text-white"
                >
                  Apply
                </button>
              </div>
            </div>

            {expiryError && (
              <div className="text-[10px] text-peer-pink font-bold">
                {expiryError}
              </div>
            )}
          </div>
        </div>
      )}

      {showReverseExpirySettings && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-indigo-950/90 backdrop-blur-md"
            onClick={() => setShowReverseExpirySettings(false)}
          ></div>
          <div className="relative w-full max-w-md bg-peer-card rounded-2xl border-4 border-indigo-800 shadow-2xl p-4 md:p-6 flex flex-col gap-4">
            <div className="flex justify-between items-center text-xs font-black uppercase tracking-widest text-indigo-300">
              <span>Order Expiry</span>
              <button
                type="button"
                onClick={() => setShowReverseExpirySettings(false)}
                className="text-indigo-400 hover:text-white"
              >
                Close
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {[900, 1800, 3600, 14400, 86400, 0].map((seconds) => {
                const label =
                  seconds === 0
                    ? 'Never'
                    : seconds === 900
                      ? '15m'
                      : seconds === 1800
                        ? '30m'
                        : seconds === 3600
                          ? '1h'
                          : seconds === 14400
                            ? '4h'
                            : '1d';
                const isActive = reverseExpiryMode === 'relative' && reverseExpirySeconds === seconds;
                const isNever = reverseExpiryMode === 'never' && seconds === 0;
                return (
                  <button
                    key={seconds}
                    type="button"
                    onClick={() => {
                      if (seconds === 0) {
                        setReverseExpiryMode('never');
                      } else {
                        setReverseExpiryMode('relative');
                        setReverseExpirySeconds(seconds);
                      }
                      setReverseExpiryTimestamp(null);
                      setReverseExpiryError(null);
                    }}
                    className={`px-3 py-1 rounded-lg text-[10px] font-black border-b-2 transition-colors ${isActive || isNever ? 'bg-peer-cyan text-indigo-900 border-cyan-700' : 'bg-indigo-900/60 text-indigo-300 border-indigo-800 hover:text-white'}`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-[10px] text-indigo-300 font-black uppercase tracking-widest">
                Deadline (Local Time)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="datetime-local"
                  value={reverseExpiryDeadlineInput}
                  onChange={(e) => {
                    setReverseExpiryDeadlineInput(e.target.value);
                    setReverseExpiryError(null);
                  }}
                  className="w-full bg-transparent text-white font-mono text-sm font-bold focus:outline-none placeholder-indigo-700 border-b border-indigo-700 pb-1"
                />
                <button
                  type="button"
                  onClick={applyReverseDeadline}
                  className="px-3 py-1 rounded-lg text-[10px] font-black bg-indigo-800 border-b-2 border-indigo-950 text-indigo-200 hover:text-white"
                >
                  Apply
                </button>
              </div>
            </div>

            {reverseExpiryError && (
              <div className="text-[10px] text-peer-pink font-bold">
                {reverseExpiryError}
              </div>
            )}
          </div>
        </div>
      )}

      {/* AMOUNT INPUT BLOCK */}
      <div className="bg-indigo-900/40 p-3 rounded-2xl border-4 border-indigo-800 hover:border-indigo-600 transition-colors group relative">
          <div className="flex justify-between text-[10px] text-indigo-300 font-black uppercase tracking-widest mb-1">
              <span>SELL</span>
              <div className="flex gap-2">
                  <span className="text-indigo-400 cursor-pointer hover:text-peer-cyan underline decoration-dotted" onClick={() => {
                    onAmountChange(formattedPayBalance || '');
                  }}>
                      Bal: {formattedPayBalance || '--'}
                  </span>
              </div>
          </div>
          <div className="flex gap-2 items-center">
             <input 
                type="number" 
                value={externalAmount}
                onChange={(e) => {
                  onAmountChange(e.target.value);
                }}
                className="w-full bg-transparent text-white font-mono text-2xl font-black focus:outline-none placeholder-indigo-800/50"
                placeholder="0.00"
             />
             <div 
                className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-black text-white shadow-lg flex items-center gap-2 border-b-4 ${payToken.color} border-black/20`}
             >
                 <TokenIcon
                   logo={payToken.icon}
                   label={payToken.symbol}
                   address={payToken.address}
                   className="w-4 h-4"
                 />
                 {payToken.symbol}
             </div>
          </div>
      </div>

      {/* RECEIVE AMOUNT BLOCK */}
      <div className="bg-indigo-900/40 p-3 rounded-2xl border-4 border-indigo-800 hover:border-indigo-600 transition-colors group relative">
          <div className="flex justify-between text-[10px] text-indigo-300 font-black uppercase tracking-widest mb-1">
              <span>BUY</span>
              <div className="flex gap-2">
                  <span className="text-indigo-400 cursor-pointer hover:text-peer-cyan underline decoration-dotted" onClick={() => {
                    setReceiveAmountInput(formattedReceiveBalance || '');
                  }}>
                      Bal: {formattedReceiveBalance || '--'}
                  </span>
              </div>
          </div>
          <div className="flex gap-2 items-center">
             <input 
                type="number" 
                value={receiveAmountInput}
                onChange={(e) => { setReceiveAmountInput(e.target.value); }}
                className="w-full bg-transparent text-white font-mono text-2xl font-black focus:outline-none placeholder-indigo-800/50"
                placeholder="0.00"
             />
             <div 
                className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-black text-white shadow-lg flex items-center gap-2 border-b-4 ${receiveToken.color} border-black/20`}
             >
                 <TokenIcon
                   logo={receiveToken.icon}
                   label={receiveToken.symbol}
                   address={receiveToken.address}
                   className="w-4 h-4"
                 />
                 {receiveToken.symbol}
             </div>
          </div>
      </div>

      {/* PRICE ESTIMATE BLOCK */}
      <div className="bg-indigo-950/30 p-4 rounded-2xl border-2 border-dashed border-indigo-800/50 flex flex-col gap-1">
          <div className="flex justify-between text-[10px] text-indigo-400 uppercase font-black tracking-widest">
             <span>{`Price(${market.base.symbol}/${market.quote.symbol})`}</span>
          </div>
          <div className="text-right font-mono text-3xl font-black text-peer-lime drop-shadow-md">
             {computedPrice}
          </div>
      </div>

      <Button 
        fullWidth 
        size="md" 
        variant="primary"
        onClick={handleTrade}
        disabled={isProcessing}
        title={`Sell ${payToken.symbol} for ${receiveToken.symbol}`}
        aria-label={`Sell ${payToken.symbol} for ${receiveToken.symbol}`}
        className="py-2 shadow-xl uppercase tracking-widest font-black text-sm border-b-4 active:border-b-0 active:translate-y-2 rounded-2xl"
      >
        {isProcessing ? 'Signing...' : 'Confirm'}
      </Button>

      <div className="my-2 h-px w-full bg-indigo-800"></div>

      <div className="pt-2 flex justify-end items-center text-[10px] text-indigo-300 font-black uppercase tracking-widest">
        <button
          type="button"
          onClick={openReverseExpirySettings}
          className="px-2 py-1 rounded-lg border border-indigo-800 bg-indigo-900/50 text-indigo-300 hover:text-white transition-colors"
        >
          Expiry: {reverseExpiryLabel}
        </button>
      </div>

      {(reverseStatus || reverseNeedsInstall) && (
        <div className="p-3 bg-indigo-900/80 rounded-xl text-xs font-bold border-2 border-indigo-700 shadow-lg animate-fade-in break-words">
          {reverseStatus && (
            <div
              className={
                reverseStatus.type === 'success'
                  ? 'text-peer-lime'
                  : reverseStatus.type === 'error'
                    ? 'text-peer-pink'
                    : 'text-indigo-200'
              }
            >
              {compactUiText(reverseStatus.text, 140)}
            </div>
          )}
          {reverseNeedsInstall && (
            <>
              <div className="text-indigo-200 mt-2">
                {reverseAccessHint === 'enable'
                  ? 'Enable Dex in 1Do Settings first.'
                  : 'Dex is not available in the current runtime registry.'}
              </div>
              <a
                href="https://app.1do.io"
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-flex items-center justify-center px-3 py-1 rounded-lg bg-peer-cyan text-indigo-900 text-[10px] font-black uppercase tracking-widest border-b-4 border-cyan-700 hover:opacity-90 transition-colors"
              >
                {reverseAccessHint === 'enable' ? 'Open 1Do Settings' : 'Open 1Do App'}
              </a>
            </>
          )}
        </div>
      )}

      {/* REVERSE AMOUNT INPUT BLOCK */}
      <div className="bg-indigo-900/40 p-3 rounded-2xl border-4 border-indigo-800 hover:border-indigo-600 transition-colors group relative">
          <div className="flex justify-between text-[10px] text-indigo-300 font-black uppercase tracking-widest mb-1">
              <span>SELL</span>
              <div className="flex gap-2">
                  <span className="text-indigo-400 cursor-pointer hover:text-peer-cyan underline decoration-dotted" onClick={() => {
                    setReversePayAmountInput(formattedReceiveBalance || '');
                  }}>
                      Bal: {formattedReceiveBalance || '--'}
                  </span>
              </div>
          </div>
          <div className="flex gap-2 items-center">
             <input 
                type="number" 
                value={reversePayAmountInput}
                onChange={(e) => {
                  setReversePayAmountInput(e.target.value);
                }}
                className="w-full bg-transparent text-white font-mono text-2xl font-black focus:outline-none placeholder-indigo-800/50"
                placeholder="0.00"
             />
             <div 
                className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-black text-white shadow-lg flex items-center gap-2 border-b-4 ${receiveToken.color} border-black/20`}
             >
                 <TokenIcon
                   logo={receiveToken.icon}
                   label={receiveToken.symbol}
                   address={receiveToken.address}
                   className="w-4 h-4"
                 />
                 {receiveToken.symbol}
             </div>
          </div>
      </div>

      {/* REVERSE RECEIVE AMOUNT BLOCK */}
      <div className="bg-indigo-900/40 p-3 rounded-2xl border-4 border-indigo-800 hover:border-indigo-600 transition-colors group relative">
          <div className="flex justify-between text-[10px] text-indigo-300 font-black uppercase tracking-widest mb-1">
              <span>BUY</span>
              <div className="flex gap-2">
                  <span className="text-indigo-400 cursor-pointer hover:text-peer-cyan underline decoration-dotted" onClick={() => {
                    setReverseReceiveAmountInput(formattedPayBalance || '');
                  }}>
                      Bal: {formattedPayBalance || '--'}
                  </span>
              </div>
          </div>
          <div className="flex gap-2 items-center">
             <input 
                type="number" 
                value={reverseReceiveAmountInput}
                onChange={(e) => { setReverseReceiveAmountInput(e.target.value); }}
                className="w-full bg-transparent text-white font-mono text-2xl font-black focus:outline-none placeholder-indigo-800/50"
                placeholder="0.00"
             />
             <div 
                className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-black text-white shadow-lg flex items-center gap-2 border-b-4 ${payToken.color} border-black/20`}
             >
                 <TokenIcon
                   logo={payToken.icon}
                   label={payToken.symbol}
                   address={payToken.address}
                   className="w-4 h-4"
                 />
                 {payToken.symbol}
             </div>
          </div>
      </div>

      {/* REVERSE PRICE ESTIMATE BLOCK */}
      <div className="bg-indigo-950/30 p-4 rounded-2xl border-2 border-dashed border-indigo-800/50 flex flex-col gap-1">
          <div className="flex justify-between text-[10px] text-indigo-400 uppercase font-black tracking-widest">
             <span>{`Price(${market.base.symbol}/${market.quote.symbol})`}</span>
          </div>
          <div className="text-right font-mono text-3xl font-black text-peer-lime drop-shadow-md">
             {computedReversePrice}
          </div>
      </div>

      <Button 
        fullWidth 
        size="md" 
        variant="success"
        onClick={handleReverseTrade}
        disabled={isReverseProcessing}
        title={`Sell ${receiveToken.symbol} for ${payToken.symbol}`}
        aria-label={`Sell ${receiveToken.symbol} for ${payToken.symbol}`}
        className="py-2 shadow-xl uppercase tracking-widest font-black text-sm border-b-4 active:border-b-0 active:translate-y-2 rounded-2xl"
      >
        {isReverseProcessing ? 'Signing...' : 'Confirm'}
      </Button>
    </div>
  );
};

export default React.memo(TradeInterface, (prev, next) => {
  return (
    sameToken(prev.payToken, next.payToken) &&
    sameToken(prev.receiveToken, next.receiveToken) &&
    prev.market.base.symbol === next.market.base.symbol &&
    prev.market.quote.symbol === next.market.quote.symbol &&
    prev.externalAmount === next.externalAmount &&
    sameSelectedOrder(prev.selectedOrder, next.selectedOrder)
  );
});
