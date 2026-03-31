import React, { useEffect, useMemo, useState } from 'react';
import { useAccount, useBalance, usePublicClient } from 'wagmi';
import { Address, erc20Abi, formatUnits, getAddress, parseUnits } from 'viem';
import { Market, Order, Token } from '../types';
import Button from './Button';
import TokenIcon from './TokenIcon';
import { MOSS_CONFIG } from '../mossConfig';
import { signOffchainOrder } from '../services/offchainOrders';
import { compactUiText, normalizeUiError } from '../uiFeedback';

interface TradeInterfaceProps {
  payToken: Token;
  receiveToken: Token;
  market: Market;
  externalAmount: string;
  onAmountChange: (val: string) => void;
  onOrderPlaced?: () => void;
  selectedOrder?: Order | null;
}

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
  const { address: account } = useAccount();
  const publicClient = usePublicClient();
  const payTokenAddress = payToken.address ? getAddress(payToken.address) : undefined;
  const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

  const ACCOUNT_VIEW_ABI = [
    {
      type: 'function',
      name: 'registry',
      stateMutability: 'view',
      inputs: [],
      outputs: [{ name: '', type: 'address' }],
    },
    {
      type: 'function',
      name: 'isAppEnabled',
      stateMutability: 'view',
      inputs: [{ name: 'app', type: 'address' }],
      outputs: [{ name: '', type: 'bool' }],
    },
    {
      type: 'function',
      name: 'canExecuteApp',
      stateMutability: 'view',
      inputs: [{ name: 'app', type: 'address' }],
      outputs: [{ name: '', type: 'bool' }],
    },
  ] as const;

  const LOGIC_REGISTRY_ABI = [
    {
      type: 'function',
      name: 'isEntitled',
      stateMutability: 'view',
      inputs: [
        { name: 'wallet', type: 'address' },
        { name: 'app', type: 'address' },
      ],
      outputs: [{ name: '', type: 'bool' }],
    },
  ] as const;

  const { data: payBalance } = useBalance({
    address: account,
    token: payTokenAddress,
    chainId: MOSS_CONFIG.CHAIN_ID,
    query: { enabled: Boolean(account && payTokenAddress) },
  });
  const receiveTokenAddress = receiveToken.address ? getAddress(receiveToken.address) : undefined;
  const { data: receiveBalance } = useBalance({
    address: account,
    token: receiveTokenAddress,
    chainId: MOSS_CONFIG.CHAIN_ID,
    query: { enabled: Boolean(account && receiveTokenAddress) },
  });

  const formattedPayBalance = useMemo(() => {
    if (!payBalance) return null;
    const decimals = payBalance.decimals ?? payToken.decimals ?? 18;
    return Number.parseFloat(formatUnits(payBalance.value ?? 0n, decimals)).toFixed(5);
  }, [payBalance, payToken.decimals]);
  const formattedReceiveBalance = useMemo(() => {
    if (!receiveBalance) return null;
    const decimals = receiveBalance.decimals ?? receiveToken.decimals ?? 18;
    return Number.parseFloat(formatUnits(receiveBalance.value ?? 0n, decimals)).toFixed(5);
  }, [receiveBalance, receiveToken.decimals]);

  const computeQuotePerBase = (amountIn: number, amountOut: number, tokenIn: Token, tokenOut: Token) => {
    if (!amountIn || !amountOut) return 0;
    const isInBase = tokenIn.symbol === market.base.symbol;
    const isInQuote = tokenIn.symbol === market.quote.symbol;
    const isOutBase = tokenOut.symbol === market.base.symbol;
    const isOutQuote = tokenOut.symbol === market.quote.symbol;
    if (isInBase && isOutQuote) return amountOut / amountIn;
    if (isInQuote && isOutBase) return amountIn / amountOut;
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

  const ensureWalletSupportsPeerDex = async (wallet: Address) => {
    if (!publicClient) {
      return { ok: false, reason: 'RPC not initialized', code: 'rpc' };
    }
    const peerDexLogic = MOSS_CONFIG.CONTRACTS.peerDex;
    if (!peerDexLogic || peerDexLogic === ZERO_ADDRESS) {
      return { ok: false, reason: 'PeerDex configuration missing', code: 'config' };
    }
    try {
      const code = await publicClient.getBytecode({ address: wallet });
      if (!code || code === '0x') {
        return { ok: false, reason: 'Moss wallet not deployed. Create wallet first.', code: 'deploy' };
      }
      const registry = (await publicClient.readContract({
        address: wallet,
        abi: ACCOUNT_VIEW_ABI,
        functionName: 'registry',
      })) as Address;
      if (!registry || registry === ZERO_ADDRESS) {
        return { ok: false, reason: 'Registry not configured.', code: 'registry' };
      }

      const entitled = (await publicClient.readContract({
        address: registry,
        abi: LOGIC_REGISTRY_ABI,
        functionName: 'isEntitled',
        args: [wallet, peerDexLogic],
      })) as boolean;
      if (!entitled) {
        return { ok: false, reason: 'PeerDex not installed. Install in Moss Store first.', code: 'not-installed' };
      }

      const enabled = (await publicClient.readContract({
        address: wallet,
        abi: ACCOUNT_VIEW_ABI,
        functionName: 'isAppEnabled',
        args: [peerDexLogic],
      })) as boolean;
      if (!enabled) {
        return { ok: false, reason: 'PeerDex installed but not enabled. Enable it in Settings first.', code: 'not-enabled' };
      }

      const executable = (await publicClient.readContract({
        address: wallet,
        abi: ACCOUNT_VIEW_ABI,
        functionName: 'canExecuteApp',
        args: [peerDexLogic],
      })) as boolean;
      if (!executable) {
        return { ok: false, reason: 'PeerDex enabled but currently blocked by wallet policy.', code: 'policy' };
      }
      return { ok: true };
    } catch {
      return { ok: false, reason: 'Failed to read PeerDex permissions. Try again later.', code: 'read' };
    }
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
    onClear,
  }: {
    payToken: Token;
    receiveToken: Token;
    amountInStr: string;
    amountOutStr: string;
    payBalanceOverride?: typeof payBalance;
    expiryMode: 'relative' | 'absolute' | 'never';
    expirySeconds: number;
    expiryTimestamp: number | null;
    setProcessing: (val: boolean) => void;
    setStatus: (val: { type: 'success' | 'error' | 'info'; text: string } | null) => void;
    setNeedsInstall: (val: boolean) => void;
    onClear: () => void;
  }) => {
    setProcessing(true);
    setStatus(null);
    setNeedsInstall(false);
    try {
      if (!account) throw new Error('Connect wallet first');
      if (!payToken.address || !receiveToken.address) throw new Error('Select tokens');

      const trimmedAmountIn = amountInStr?.trim() || '';
      const trimmedAmountOut = amountOutStr?.trim() || '';
      if (!trimmedAmountIn || Number(trimmedAmountIn) <= 0) throw new Error('Invalid amount');
      if (!trimmedAmountOut || Number(trimmedAmountOut) <= 0) throw new Error('Invalid amount');

      const walletAccess = await ensureWalletSupportsPeerDex(getAddress(account) as Address);
      if (!walletAccess.ok) {
        setNeedsInstall(walletAccess.code === 'not-installed');
        setStatus({
          type: 'error',
          text:
            walletAccess.code === 'not-installed'
              ? 'PeerDex not installed'
              : walletAccess.code === 'not-enabled'
                ? 'PeerDex not enabled'
                : normalizeUiError(walletAccess.reason, 'Unable to place order'),
        });
        if (walletAccess.code !== 'not-installed' && walletAccess.code !== 'not-enabled') {
          console.warn(walletAccess.reason || 'PeerDex access check failed');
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

      const ownerProvider = (window as any).ethereum;
      if (!ownerProvider) throw new Error('No wallet found');

      const { signature } = await signOffchainOrder({
        makerWallet: getAddress(account) as Address,
        tokenIn: getAddress(payToken.address),
        tokenOut: getAddress(receiveToken.address),
        amountIn,
        amountOut,
        expiry,
        nonce,
        chainId: BigInt(MOSS_CONFIG.CHAIN_ID),
        ownerProvider,
      });

      const payload = {
        order: {
          makerWallet: getAddress(account),
          tokenIn: getAddress(payToken.address),
          tokenOut: getAddress(receiveToken.address),
          amountIn: amountIn.toString(),
          amountOut: amountOut.toString(),
          expiry: expiry.toString(),
          nonce: nonce.toString(),
        },
        signature,
        chainId: MOSS_CONFIG.CHAIN_ID,
        logic: MOSS_CONFIG.CONTRACTS.peerDex,
      };

      setNeedsInstall(false);

      if (MOSS_CONFIG.OFFCHAIN_API) {
         try {
             const apiUrl = new URL(MOSS_CONFIG.OFFCHAIN_API, window.location.origin);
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
      payBalanceOverride: payBalance,
      expiryMode,
      expirySeconds,
      expiryTimestamp,
      setProcessing: setIsProcessing,
      setStatus,
      setNeedsInstall,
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
      payBalanceOverride: receiveBalance,
      expiryMode: reverseExpiryMode,
      expirySeconds: reverseExpirySeconds,
      expiryTimestamp: reverseExpiryTimestamp,
      setProcessing: setIsReverseProcessing,
      setStatus: setReverseStatus,
      setNeedsInstall: setReverseNeedsInstall,
      onClear: () => {
        setReversePayAmountInput('');
        setReverseReceiveAmountInput('');
      },
    });
  };

  return (
    <div className="flex flex-col gap-4 relative h-full">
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
              <div className="text-indigo-200 mt-2">Install PeerDex in Moss Store first.</div>
              <a
                href="https://store.mossdapp.com"
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-flex items-center justify-center px-3 py-1 rounded-lg bg-peer-cyan text-indigo-900 text-[10px] font-black uppercase tracking-widest border-b-4 border-cyan-700 hover:opacity-90 transition-colors"
              >
                Install in Moss Store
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
              <div className="text-indigo-200 mt-2">Install PeerDex in Moss Store first.</div>
              <a
                href="https://store.mossdapp.com"
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-flex items-center justify-center px-3 py-1 rounded-lg bg-peer-cyan text-indigo-900 text-[10px] font-black uppercase tracking-widest border-b-4 border-cyan-700 hover:opacity-90 transition-colors"
              >
                Install in Moss Store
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

export default TradeInterface;
