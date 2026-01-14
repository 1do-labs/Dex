import React, { useMemo, useState } from 'react';
import { useAccount, useBalance, usePublicClient } from 'wagmi';
import { Address, erc20Abi, formatUnits, getAddress, parseUnits } from 'viem';
import { Market, Token } from '../types';
import { TOKENS } from '../constants';
import Button from './Button';
import Card from './Card';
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
  onAmountChange
}) => {
  
  const [isProcessing, setIsProcessing] = useState(false);
  const [showPaySelector, setShowPaySelector] = useState(false);
  const [showReceiveSelector, setShowReceiveSelector] = useState(false);
  const [orderJson, setOrderJson] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { address: account } = useAccount();
  const publicClient = usePublicClient();
  const payTokenAddress = payToken.address ? getAddress(payToken.address) : undefined;

  const { data: payBalance, isLoading: isBalanceLoading } = useBalance({
    address: account,
    token: payTokenAddress,
    chainId: MOSS_CONFIG.CHAIN_ID,
    query: { enabled: Boolean(account && payTokenAddress) },
  });

  const formattedPayBalance = useMemo(() => {
    if (!payBalance?.value) return null;
    const decimals = payBalance.decimals ?? payToken.decimals ?? 18;
    return Number.parseFloat(formatUnits(payBalance.value, decimals)).toFixed(4);
  }, [payBalance, payToken.decimals]);

  const payBalanceLabel = useMemo(() => {
    if (!account) return 'Balance: connect wallet';
    if (!payTokenAddress) return 'Balance: n/a';
    if (isBalanceLoading) return 'Balance: loading...';
    if (formattedPayBalance) return `Balance: ${formattedPayBalance} ${payToken.symbol}`;
    return 'Balance: --';
  }, [account, isBalanceLoading, formattedPayBalance, payToken.symbol, payTokenAddress]);

  const handleSwap = () => {
    const temp = payToken;
    setPayToken(receiveToken);
    setReceiveToken(temp);
  };

  const estimatedReceive = useMemo(() => {
    const p = parseFloat(externalPrice) || 0;
    const a = parseFloat(externalAmount) || 0;
    if (!p || !a) return '0.00';
    if (!isInverted) return (a * p).toFixed(4);
    return (a / p).toFixed(4);
  }, [externalAmount, externalPrice, isInverted]);

  const renderTokenIcon = (icon: string, sizeClass = "w-5 h-5 md:w-6 md:h-6") => {
    if (icon.startsWith('http')) {
      return <img src={icon} alt="token" className={`${sizeClass} object-contain`} />;
    }
    return <span className="text-lg md:text-xl filter drop-shadow-sm">{icon}</span>;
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
    setMessage(null);
    setOrderJson(null);
    try {
      if (!account) {
        throw new Error('Connect your Moss account before creating off-chain orders');
      }
      if (!payToken.address || !receiveToken.address) {
        throw new Error('Token address missing. Please choose a configured token.');
      }
      const ownerProvider =
        typeof window !== 'undefined' ? (window as any).ethereum : undefined;
      if (!ownerProvider) {
        throw new Error('Browser wallet not detected. Please install/enable your wallet.');
      }
      const chainHex = (await ownerProvider.request({
        method: 'eth_chainId',
      })) as string;
      const connectedChainId = Number.parseInt(chainHex, 16);
      if (connectedChainId !== MOSS_CONFIG.CHAIN_ID) {
        throw new Error(`Switch to Sepolia (current chain ID ${connectedChainId})`);
      }
      const amountInStr = externalAmount?.trim() || '';
      if (!amountInStr || Number(amountInStr) <= 0) {
        throw new Error('Enter a valid sell amount');
      }
      const estimatedStr = estimatedReceive?.trim() || '';
      if (!estimatedStr || Number(estimatedStr) <= 0) {
        throw new Error('Enter a valid price to compute expected receive amount');
      }

      const decimalsIn = await getDecimals(payToken);
      const decimalsOut = await getDecimals(receiveToken);
      const amountIn = parseUnits(amountInStr, decimalsIn);
      const amountOut = parseUnits(estimatedStr, decimalsOut);
      const expiry = BigInt(Math.floor(Date.now() / 1000) + 3600); // default +1h
      const nonce = BigInt(Date.now());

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

      const jsonText = JSON.stringify(payload, null, 2);
      setOrderJson(jsonText);
      setMessage('Off-chain order generated.');

      if (MOSS_CONFIG.OFFCHAIN_API && MOSS_CONFIG.OFFCHAIN_API.startsWith('http')) {
        try {
          setSaving(true);
          const res = await fetch(MOSS_CONFIG.OFFCHAIN_API, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.ok) {
            throw new Error(data.error || `HTTP ${res.status}`);
          }
          setMessage('Off-chain order saved to DB and copied below.');
        } catch (error: any) {
          setMessage(error?.message || 'Order saved locally; DB sync failed.');
        } finally {
          setSaving(false);
        }
      }

      onAmountChange('');
    } catch (err: any) {
      setMessage(err?.message || 'Failed to generate off-chain order. Please try again.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCopyOrder = async () => {
    if (!orderJson) return;
    try {
      await navigator.clipboard.writeText(orderJson);
      setMessage('Order JSON copied');
    } catch {
      setMessage('Copy failed, please copy manually');
    }
  };

  const TokenSelectorModal = ({ isOpen, onClose, onSelect, current }: any) => {
    if (!isOpen) return null;
    return (
      <div className="absolute inset-0 z-50 bg-indigo-900/98 backdrop-blur-md rounded-2xl md:rounded-3xl flex flex-col p-4 animate-fade-in overflow-hidden">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-white font-black text-lg md:text-xl uppercase">Select token</h3>
          <button onClick={onClose} className="text-white text-2xl font-black hover:text-peer-pink">✕</button>
        </div>
        <div className="grid grid-cols-2 gap-2 md:gap-3 overflow-y-auto custom-scrollbar flex-1 pb-4">
          {TOKENS.map(t => (
            <button 
              key={t.symbol}
              onClick={() => { onSelect(t); onClose(); }}
              className={`p-2 md:p-3 rounded-xl border-b-4 text-left flex items-center gap-2 transition-transform active:scale-95 ${
                current.symbol === t.symbol 
                ? 'bg-peer-lime border-green-700 text-indigo-900' 
                : 'bg-indigo-800 border-indigo-950 text-white hover:bg-indigo-700'
              }`}
            >
              <div className="shrink-0 flex items-center justify-center w-6 md:w-8">
                {renderTokenIcon(t.icon)}
              </div>
              <span className="font-black text-sm md:text-base">{t.symbol}</span>
            </button>
          ))}
        </div>
      </div>
    );
  };

  return (
    <Card 
      title="Off-chain Order" 
      icon="🏗️"
      color="bg-indigo-500" 
      className="flex flex-col relative shadow-2xl"
    >
      <TokenSelectorModal 
        isOpen={showPaySelector} 
        onClose={() => setShowPaySelector(false)} 
        onSelect={setPayToken} 
        current={payToken} 
      />
      <TokenSelectorModal 
        isOpen={showReceiveSelector} 
        onClose={() => setShowReceiveSelector(false)} 
        onSelect={setReceiveToken} 
        current={receiveToken} 
      />

      <div className="flex flex-col gap-1 mt-1">
        
        {/* PAY BLOCK */}
        <div className="bg-indigo-900/40 p-3 pb-8 md:pb-8 rounded-2xl border-4 border-indigo-800 relative group transition-all hover:bg-indigo-900/50">
          <div className="flex justify-between items-center mb-1">
            <label className="text-indigo-300 text-[10px] font-black uppercase tracking-widest">
              You Pay
            </label>
            <div className="text-indigo-400 text-[10px] font-bold">
               {payBalanceLabel}
            </div>
          </div>
          <div className="flex justify-between items-center gap-2">
            <input 
              type="number" 
              value={externalAmount}
              onChange={(e) => onAmountChange(e.target.value)}
              placeholder="0.00"
              className="bg-transparent text-2xl md:text-3xl font-black text-peer-pink w-full focus:outline-none placeholder-indigo-700/50"
            />
            <button 
              onClick={() => setShowPaySelector(true)}
              className={`shrink-0 flex items-center gap-1 px-2 py-1 md:py-1.5 rounded-xl border-b-4 transition-all active:translate-y-1 active:border-b-0 shadow-lg ${payToken.color} ${payToken.textColor.replace('text-', 'border-').replace('100', '700')} border-opacity-30`}
            >
              {renderTokenIcon(payToken.icon)}
              <span className="font-black text-white text-xs md:text-sm">{payToken.symbol}</span>
              <span className="text-white opacity-60 text-[10px]">▼</span>
            </button>
          </div>
        </div>

        {/* MIDDLE ACTIONS (Overlapping) */}
        <div className="relative h-0 z-20 flex justify-center items-center">
            <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 flex items-center gap-2">
               {/* Floating Price Pill */}
               <div className="bg-indigo-950 border-2 border-indigo-700 rounded-full px-2 md:px-3 py-0.5 md:py-1 flex items-center shadow-xl">
                  <span className="text-[8px] md:text-[10px] text-indigo-400 font-bold mr-1 md:mr-2 uppercase">Price</span>
                  <input 
                    type="number" 
                    value={externalPrice}
                    onChange={(e) => onPriceChange(e.target.value)}
                    className="w-12 md:w-16 bg-transparent text-center font-bold text-white text-[10px] md:text-xs focus:outline-none"
                  />
               </div>
               
               {/* Floating Swap Button */}
               <button 
                onClick={handleSwap}
                className="w-7 h-7 md:w-8 md:h-8 rounded-full bg-peer-cyan border-2 border-white text-indigo-900 flex items-center justify-center hover:scale-110 active:scale-90 transition-transform shadow-xl"
               >
                 <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 md:h-5 md:w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                   <path strokeLinecap="round" strokeLinejoin="round" d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4" />
                 </svg>
               </button>
            </div>
        </div>

        {/* RECEIVE BLOCK */}
        <div className="bg-indigo-900/40 p-3 pt-8 rounded-2xl border-4 border-indigo-800 relative group transition-all hover:bg-indigo-900/50 -mt-2">
           <label className="text-indigo-300 text-[10px] font-black uppercase tracking-widest mb-1 block">
            Estimated Receive
          </label>
          <div className="flex justify-between items-center gap-2">
            <div className="text-2xl md:text-3xl font-black text-peer-lime truncate w-full opacity-90">
              {estimatedReceive}
            </div>
            <button 
              onClick={() => setShowReceiveSelector(true)}
              className={`shrink-0 flex items-center gap-1 px-2 py-1 md:py-1.5 rounded-xl border-b-4 transition-all active:translate-y-1 active:border-b-0 shadow-lg ${receiveToken.color} ${receiveToken.textColor.replace('text-', 'border-').replace('100', '700')} border-opacity-30`}
            >
              {renderTokenIcon(receiveToken.icon)}
              <span className="font-black text-white text-xs md:text-sm">{receiveToken.symbol}</span>
              <span className="text-white opacity-60 text-[10px]">▼</span>
            </button>
          </div>
        </div>

        {/* SUBMIT BUTTON */}
        <Button 
          fullWidth 
          size="lg" 
          variant="primary"
          onClick={handleTrade}
          disabled={isProcessing}
          className="mt-2 text-lg md:text-xl uppercase tracking-widest shadow-xl py-3 md:py-4"
        >
          {isProcessing ? 'Generating…' : `Generate Off-chain Order`}
        </Button>

        {message ? (
          <p className="text-xs text-indigo-200 bg-indigo-900/40 border border-indigo-700 rounded-xl px-3 py-2 mt-2">
            {message}
          </p>
        ) : null}

        {orderJson ? (
          <div className="mt-2 bg-indigo-950/50 border border-indigo-800 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-peer-cyan">Off-chain order JSON (expiry +1h by default)</p>
              <Button size="sm" variant="secondary" className="px-3 py-1 text-xs" onClick={handleCopyOrder}>
                Copy
              </Button>
            </div>
            <pre className="text-[10px] leading-snug text-indigo-100 whitespace-pre-wrap break-all max-h-48 overflow-y-auto custom-scrollbar">
              {orderJson}
            </pre>
          </div>
        ) : null}

      </div>
    </Card>
  );
};

export default TradeInterface;
