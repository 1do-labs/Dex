import React, { useMemo, useState } from 'react';
import { useAccount, useBalance, usePublicClient } from 'wagmi';
import { Address, erc20Abi, formatUnits, getAddress, parseUnits } from 'viem';
import { Market, Token } from '../types';
import { TOKENS } from '../constants';
import Button from './Button';
import { MOSS_CONFIG } from '../mossConfig';
import { signOffchainOrder } from '../services/offchainOrders';

interface TradeInterfaceProps {
  payToken: Token;
  setPayToken: (t: Token) => void;
  receiveToken: Token;
  setReceiveToken: (t: Token) => void;
  market: Market;
  isInverted: boolean;
  externalPrice: string;
  externalAmount: string;
  onPriceChange: (val: string) => void;
  onAmountChange: (val: string) => void;
  onOrderPlaced?: () => void;
}

const TradeInterface: React.FC<TradeInterfaceProps> = ({ 
  payToken, 
  setPayToken, 
  receiveToken, 
  setReceiveToken, 
  market,
  isInverted,
  externalPrice,
  externalAmount,
  onPriceChange,
  onAmountChange,
  onOrderPlaced
}) => {
  
  const [isProcessing, setIsProcessing] = useState(false);
  const [showPaySelector, setShowPaySelector] = useState(false);
  const [showReceiveSelector, setShowReceiveSelector] = useState(false);
  const [status, setStatus] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [needsInstall, setNeedsInstall] = useState(false);
  const [receiveAmountInput, setReceiveAmountInput] = useState('');
  const [showExpirySettings, setShowExpirySettings] = useState(false);
  const [expirySeconds, setExpirySeconds] = useState<number>(604800);
  const [expiryMode, setExpiryMode] = useState<'relative' | 'absolute' | 'never'>('relative');
  const [expiryTimestamp, setExpiryTimestamp] = useState<number | null>(null);
  const [expiryDeadlineInput, setExpiryDeadlineInput] = useState<string>('');
  const [expiryError, setExpiryError] = useState<string | null>(null);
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
      name: 'registryTrusted',
      stateMutability: 'view',
      inputs: [],
      outputs: [{ name: '', type: 'bool' }],
    },
  ] as const;

  const LOGIC_REGISTRY_ABI = [
    {
      type: 'function',
      name: 'getAppNFTByLogic',
      stateMutability: 'view',
      inputs: [{ name: 'logic', type: 'address' }],
      outputs: [{ name: '', type: 'address' }],
    },
    {
      type: 'function',
      name: 'isSystemLogic',
      stateMutability: 'view',
      inputs: [{ name: 'logic', type: 'address' }],
      outputs: [{ name: '', type: 'bool' }],
    },
  ] as const;

  const ERC721_BALANCE_ABI = [
    {
      type: 'function',
      name: 'balanceOf',
      stateMutability: 'view',
      inputs: [{ name: 'owner', type: 'address' }],
      outputs: [{ name: '', type: 'uint256' }],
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

  const computedPrice = useMemo(() => {
    const amount = parseFloat(externalAmount) || 0;
    const receive = parseFloat(receiveAmountInput) || 0;
    if (!amount || !receive) return '0.00';
    const price = isInverted ? amount / receive : receive / amount;
    if (!Number.isFinite(price)) return '0.00';
    return price.toFixed(5);
  }, [externalAmount, receiveAmountInput, isInverted]);

  const renderTokenIcon = (icon: string, sizeClass = "w-6 h-6 md:w-8 md:h-8") => {
    if (icon.startsWith('http')) {
      return <img src={icon} alt="token" className={`${sizeClass} object-contain`} />;
    }
    return <span className="text-xl md:text-2xl filter drop-shadow-sm">{icon}</span>;
  };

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
      const trusted = (await publicClient.readContract({
        address: wallet,
        abi: ACCOUNT_VIEW_ABI,
        functionName: 'registryTrusted',
      })) as boolean;
      if (!registry || registry === ZERO_ADDRESS) {
        return { ok: false, reason: 'Registry not configured. Trust it in settings first.', code: 'registry' };
      }
      if (!trusted) {
        return { ok: false, reason: 'Registry not trusted. Enable it in settings and try again.', code: 'trust' };
      }
      const isSystem = (await publicClient.readContract({
        address: registry,
        abi: LOGIC_REGISTRY_ABI,
        functionName: 'isSystemLogic',
        args: [peerDexLogic],
      })) as boolean;
      if (isSystem) return { ok: true };

      const appNft = (await publicClient.readContract({
        address: registry,
        abi: LOGIC_REGISTRY_ABI,
        functionName: 'getAppNFTByLogic',
        args: [peerDexLogic],
      })) as Address;
      if (!appNft || appNft === ZERO_ADDRESS) {
        return { ok: false, reason: 'PeerDex not registered in registry. Try again later.', code: 'register' };
      }
      const balance = (await publicClient.readContract({
        address: appNft,
        abi: ERC721_BALANCE_ABI,
        functionName: 'balanceOf',
        args: [wallet],
      })) as bigint;
      if (balance === 0n) {
        return { ok: false, reason: 'PeerDex not installed. Install in Moss Store first.', code: 'not-installed' };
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

  const handleTrade = async () => {
    setIsProcessing(true);
    setStatus(null);
    setNeedsInstall(false);
    try {
      if (!account) throw new Error('Connect wallet first');
      if (!payToken.address || !receiveToken.address) throw new Error('Select tokens');
      
      const amountInStr = externalAmount?.trim() || '';
      if (!amountInStr || Number(amountInStr) <= 0) throw new Error('Invalid amount');
      const amountOutStr = receiveAmountInput?.trim() || '';
      if (!amountOutStr || Number(amountOutStr) <= 0) throw new Error('Invalid amount');

      const walletAccess = await ensureWalletSupportsPeerDex(getAddress(account) as Address);
      if (!walletAccess.ok) {
        setNeedsInstall(walletAccess.code === 'not-installed');
        setStatus({
          type: 'error',
          text: walletAccess.code === 'not-installed' ? 'PeerDex not installed' : 'Unable to place order',
        });
        if (walletAccess.code !== 'not-installed') {
          console.warn(walletAccess.reason || 'PeerDex access check failed');
        }
        return;
      }

      const decimalsIn = await getDecimals(payToken);
      const decimalsOut = await getDecimals(receiveToken);
      const amountIn = parseUnits(amountInStr, decimalsIn);
      if (payBalance?.value !== undefined && payBalance?.value !== null) {
        const balanceValue = BigInt(payBalance.value ?? 0n);
        if (amountIn > balanceValue) {
          setStatus({ type: 'error', text: `Insufficient ${payToken.symbol} balance` });
          return;
        }
      }
      const amountOut = parseUnits(amountOutStr, decimalsOut);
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
                 setStatus({ type: 'error', text: 'Order failed' });
             }
         } catch (e: any) {
             console.error(e);
             setStatus({ type: 'error', text: 'Order failed' });
         }
      } else {
        setStatus({ type: 'success', text: 'Order signed' });
      }
      
      onAmountChange('');
      setReceiveAmountInput('');
    } catch (err: any) {
      console.error(err);
      setNeedsInstall(false);
      setStatus({ type: 'error', text: 'Action failed' });
    } finally {
      setIsProcessing(false);
    }
  };

  const TokenSelectorModal = ({ isOpen, onClose, onSelect }: any) => {
    if (!isOpen) return null;
    return (
      <div className="absolute inset-0 z-50 bg-indigo-950/95 backdrop-blur-md flex flex-col p-4 animate-fade-in border-4 border-indigo-800 rounded-3xl">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-white font-black text-xl uppercase">Select Token</h3>
          <button onClick={onClose} className="text-white text-2xl font-black hover:text-peer-pink">✕</button>
        </div>
        <div className="flex flex-col gap-2 overflow-y-auto">
          {TOKENS.map(t => (
            <button 
              key={t.symbol}
              onClick={() => { onSelect(t); onClose(); }}
              className={`p-3 rounded-2xl border-b-4 text-left flex items-center gap-3 text-white transition-all active:translate-y-1 active:border-b-0 ${t.color} border-black/20`}
            >
              <div className="bg-black/20 p-1 rounded-lg">
                 {renderTokenIcon(t.icon)}
              </div>
              <span className="font-black text-lg shadow-black drop-shadow-md">{t.symbol}</span>
            </button>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-4 relative h-full">
      <div className="flex justify-between items-center text-[10px] text-indigo-300 font-black uppercase tracking-widest">
        <span>Limit</span>
        <button
          type="button"
          onClick={openExpirySettings}
          className="px-2 py-1 rounded-lg border border-indigo-800 bg-indigo-900/50 text-indigo-300 hover:text-white transition-colors"
        >
          Expiry: {expiryLabel}
        </button>
      </div>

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

      <TokenSelectorModal 
        isOpen={showPaySelector} 
        onClose={() => setShowPaySelector(false)} 
        onSelect={setPayToken} 
      />
      <TokenSelectorModal 
        isOpen={showReceiveSelector} 
        onClose={() => setShowReceiveSelector(false)} 
        onSelect={setReceiveToken} 
      />

      {/* AMOUNT INPUT BLOCK */}
      <div className="bg-indigo-900/40 p-3 rounded-2xl border-4 border-indigo-800 hover:border-indigo-600 transition-colors group relative">
          <div className="flex justify-between text-[10px] text-indigo-300 font-black uppercase tracking-widest mb-1">
              <span>{`Amt(${payToken.symbol})`}</span>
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
             <button 
                onClick={() => setShowPaySelector(true)}
                className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-black text-white shadow-lg flex items-center gap-2 border-b-4 active:translate-y-1 active:border-b-0 transition-all ${payToken.color} border-black/20`}
             >
                 {renderTokenIcon(payToken.icon, "w-4 h-4")}
                 {payToken.symbol}
             </button>
          </div>
      </div>

      {/* RECEIVE AMOUNT BLOCK */}
      <div className="bg-indigo-900/40 p-3 rounded-2xl border-4 border-indigo-800 hover:border-indigo-600 transition-colors group relative">
          <div className="flex justify-between text-[10px] text-indigo-300 font-black uppercase tracking-widest mb-1">
              <span>{`Amt(${receiveToken.symbol})`}</span>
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
             <button 
                onClick={() => setShowReceiveSelector(true)}
                className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-black text-white shadow-lg flex items-center gap-2 border-b-4 active:translate-y-1 active:border-b-0 transition-all ${receiveToken.color} border-black/20`}
             >
                 {renderTokenIcon(receiveToken.icon, "w-4 h-4")}
                 {receiveToken.symbol}
             </button>
          </div>
      </div>

      {/* PRICE ESTIMATE BLOCK */}
      <div className="bg-indigo-950/30 p-4 rounded-2xl border-2 border-dashed border-indigo-800/50 flex flex-col gap-1">
          <div className="flex justify-between text-[10px] text-indigo-400 uppercase font-black tracking-widest">
             <span>{`Price(${market.quote.symbol})`}</span>
             <span>{market.quote.symbol}</span>
          </div>
          <div className="text-right font-mono text-3xl font-black text-peer-lime drop-shadow-md">
             {computedPrice}
          </div>
      </div>

      <div className="mt-auto pt-2 flex flex-col gap-2">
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
                  {status.text}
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
          
          <Button 
            fullWidth 
            size="lg" 
            variant="primary"
            onClick={handleTrade}
            disabled={isProcessing}
            className="py-4 shadow-xl uppercase tracking-widest font-black text-base border-b-8 active:border-b-0 active:translate-y-2 rounded-2xl"
          >
            {isProcessing ? 'Signing...' : 'Comfirm'}
          </Button>

      </div>
    </div>
  );
};

export default TradeInterface;
