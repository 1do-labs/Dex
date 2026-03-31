import React, { useState, useEffect } from 'react';
import { useAccount, usePublicClient, useWriteContract } from 'wagmi';
import { encodeAbiParameters, encodeFunctionData, getAddress, keccak256, parseUnits, erc20Abi, toHex } from 'viem';
import { Order, Token } from '../types';
import Button from './Button';
import { MOSS_CONFIG } from '../mossConfig';
import { compactUiText } from '../uiFeedback';

const EXPLORER_BASE =
  MOSS_CONFIG.CHAIN_ID === 11155111
    ? 'https://sepolia.etherscan.io'
    : MOSS_CONFIG.CHAIN_ID === 1
      ? 'https://etherscan.io'
      : null;

const PEER_DEX_ABI = [
  {
    type: 'function',
    name: 'fillSignedOrderAsBuyer',
    inputs: [
      {
        name: 'fillParams',
        type: 'tuple',
        components: [
          {
            name: 'order',
            type: 'tuple',
            components: [
              { name: 'makerWallet', type: 'address' },
              { name: 'tokenIn', type: 'address' },
              { name: 'tokenOut', type: 'address' },
              { name: 'amountIn', type: 'uint256' },
              { name: 'amountOut', type: 'uint256' },
              { name: 'expiry', type: 'uint256' },
              { name: 'nonce', type: 'uint256' },
            ],
          },
          { name: 'amountIn', type: 'uint256' },
          { name: 'buyerWallet', type: 'address' },
          { name: 'recipient', type: 'address' },
        ],
      },
      { name: 'makerSignature', type: 'bytes' },
    ],
    outputs: [
      { name: 'amountInFilled', type: 'uint256' },
      { name: 'amountOutCharged', type: 'uint256' },
      { name: 'remainingIn', type: 'uint256' },
    ],
    stateMutability: 'nonpayable',
  },
] as const;

const APP_RUNTIME_ABI = [
  {
    type: 'function',
    name: 'executeApp',
    stateMutability: 'payable',
    inputs: [
      { name: 'app', type: 'address' },
      { name: 'data', type: 'bytes' },
    ],
    outputs: [{ name: 'result', type: 'bytes' }],
  },
] as const;

const MOSS_ACCOUNT_EXECUTE_ABI = [
  {
    type: 'function',
    name: 'execute',
    stateMutability: 'payable',
    inputs: [
      { name: 'target', type: 'address' },
      { name: 'value', type: 'uint256' },
      { name: 'data', type: 'bytes' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'executeWithTokenPull',
    stateMutability: 'payable',
    inputs: [
      { name: 'target', type: 'address' },
      { name: 'value', type: 'uint256' },
      { name: 'data', type: 'bytes' },
      { name: 'asset', type: 'address' },
      { name: 'maxAmount', type: 'uint256' },
      { name: 'callHash', type: 'bytes32' },
    ],
    outputs: [{ name: 'result', type: 'bytes' }],
  },
] as const;

const FILL_SIGNED_PULL_TYPEHASH = keccak256(
  toHex('PeerDexFillSignedPull(bytes32 orderHash,address buyerWallet,uint256 amountIn,address tokenOut,uint256 amountOut)')
);

interface MatchOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  orders: Order[];
  baseToken: Token;
  quoteToken: Token;
  onConfirm: () => void;
  onOrderPlaced?: () => void;
}

const MatchOrderModal: React.FC<MatchOrderModalProps> = ({ 
  isOpen, 
  onClose, 
  orders,
  baseToken,
  quoteToken,
  onConfirm,
  onOrderPlaced
}) => {
  const [fillAmount, setFillAmount] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [status, setStatus] = useState<{ type: 'success' | 'error'; text: string; txHashes?: `0x${string}`[] } | null>(null);
  
  const { address: account } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();

  useEffect(() => {
    if (orders.length > 0) {
      const total = orders.reduce((sum, o) => sum + o.amount, 0);
      setFillAmount(total.toFixed(4));
    }
    setStatus(null);
  }, [orders]);

  if (!isOpen || orders.length === 0) return null;

  const isBid = orders[0].type === 'bid'; 
  const userAction = isBid ? 'SELL' : 'BUY';
  const actionColor = isBid ? 'text-red-400' : 'text-peer-lime'; 
  
  const maxAmount = orders.reduce((sum, o) => sum + o.amount, 0); 
  const totalOriginalCost = orders.reduce((sum, o) => sum + o.total, 0); 
  const avgPrice = maxAmount > 0 ? totalOriginalCost / maxAmount : 0;

  const currentAmount = parseFloat(fillAmount) || 0;
  const proportion = maxAmount > 0 ? currentAmount / maxAmount : 0;
  const currentCost = totalOriginalCost * proportion;
  const displayCostValue = isBid ? currentAmount : currentCost;
  const displayCostSymbol = isBid ? baseToken.symbol : quoteToken.symbol;
  const displayReceiveValue = isBid ? currentCost : currentAmount;
  const displayReceiveSymbol = isBid ? quoteToken.symbol : baseToken.symbol;

  const handleAmountChange = (val: string) => {
    if (parseFloat(val) > maxAmount) {
      setFillAmount(maxAmount.toFixed(4));
    } else {
      setFillAmount(val);
    }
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

  const formatAmount = (value: number, decimals: number) => {
    if (!Number.isFinite(value)) return '0';
    const precision = Math.min(Math.max(decimals, 0), 18);
    return value.toFixed(precision);
  };

  const handleMatch = async () => {
    setIsProcessing(true);
    setStatus(null);
    try {
      if (!account) throw new Error('Connect wallet first');
      
      const buyerWallet = getAddress(account);
      if (!publicClient) throw new Error('RPC not initialized');

      const fillTarget = parseFloat(fillAmount) || 0;
      if (!fillTarget) throw new Error('Fill amount too small');
      const txHashes: `0x${string}`[] = [];
      let remainingBase = fillTarget;
      for (const order of orders) {
        if (remainingBase <= 0) break;
        if (!order.raw) {
          throw new Error('Invalid order data (missing raw)');
        }

        const signature = typeof order.signature === 'string'
          ? order.signature
          : (order as any).signature?.signature;
        if (!signature) {
          throw new Error('Order missing signature');
        }

        const normalizedOrder = {
          makerWallet: getAddress(order.raw.makerWallet),
          tokenIn: getAddress(order.raw.tokenIn),
          tokenOut: getAddress(order.raw.tokenOut),
          amountIn: BigInt(order.raw.amountIn),
          amountOut: BigInt(order.raw.amountOut),
          expiry: BigInt(order.raw.expiry),
          nonce: BigInt(order.raw.nonce),
        };

        const fillBase = Math.min(remainingBase, order.amount);
        if (fillBase <= 0) continue;
        remainingBase = Math.max(0, remainingBase - fillBase);
        if (!order.amount) continue;

        const decimalsIn = normalizedOrder.tokenIn.toLowerCase() === (baseToken.address || '').toLowerCase()
          ? await getDecimals(baseToken)
          : await getDecimals(quoteToken);
        const decimalsOut = normalizedOrder.tokenOut.toLowerCase() === (baseToken.address || '').toLowerCase()
          ? await getDecimals(baseToken)
          : await getDecimals(quoteToken);

        const baseDecimals = order.type === 'ask' ? decimalsIn : decimalsOut;
        const fillBaseUnits = parseUnits(formatAmount(fillBase, baseDecimals), baseDecimals);
        const contractFillAmount = order.type === 'ask'
          ? fillBaseUnits
          : (normalizedOrder.amountIn * fillBaseUnits) / normalizedOrder.amountOut;

        if (contractFillAmount === 0n) continue;
        if (contractFillAmount > normalizedOrder.amountIn) {
          throw new Error('Fill amount exceeds order size');
        }

        const expectedOut = (normalizedOrder.amountOut * contractFillAmount) / normalizedOrder.amountIn;

        if (!MOSS_CONFIG.CONTRACTS.peerDex || MOSS_CONFIG.CONTRACTS.peerDex === '0x0000000000000000000000000000000000000000') {
          throw new Error('PeerDex configuration missing');
        }
        const pullHash = keccak256(
          encodeAbiParameters(
            [
              { name: 'typehash', type: 'bytes32' },
              { name: 'orderHash', type: 'bytes32' },
              { name: 'buyerWallet', type: 'address' },
              { name: 'amountIn', type: 'uint256' },
              { name: 'tokenOut', type: 'address' },
              { name: 'amountOut', type: 'uint256' },
            ],
            [
              FILL_SIGNED_PULL_TYPEHASH,
              order.orderHash as `0x${string}`,
              buyerWallet,
              contractFillAmount,
              normalizedOrder.tokenOut,
              expectedOut,
            ],
          ),
        );

        const fillData = encodeFunctionData({
          abi: PEER_DEX_ABI,
          functionName: 'fillSignedOrderAsBuyer',
          args: [
            {
              order: normalizedOrder,
              amountIn: contractFillAmount,
              buyerWallet,
              recipient: buyerWallet,
            },
            signature as `0x${string}`,
          ],
        });
        const executeAppCalldata = encodeFunctionData({
          abi: APP_RUNTIME_ABI,
          functionName: 'executeApp',
          args: [MOSS_CONFIG.CONTRACTS.peerDex, fillData],
        });
        const tx = await writeContractAsync({
          address: buyerWallet,
          abi: MOSS_ACCOUNT_EXECUTE_ABI,
          functionName: 'executeWithTokenPull',
          args: [normalizedOrder.makerWallet, 0n, executeAppCalldata, normalizedOrder.tokenOut, expectedOut, pullHash],
        });
        txHashes.push(tx as `0x${string}`);
      }

      if (!txHashes.length) {
        throw new Error('No valid orders to fill');
      }

      onConfirm();

      if (publicClient) {
        void (async () => {
          for (const hash of txHashes) {
            try {
              const receipt = await publicClient.waitForTransactionReceipt({ hash });
              try {
                if (typeof window !== 'undefined') {
                  const url = new URL('/api/peerdex/sync', window.location.origin);
                  url.searchParams.set('chainId', String(MOSS_CONFIG.CHAIN_ID));
                  url.searchParams.set('fromBlock', receipt.blockNumber.toString());
                  url.searchParams.set('maxBlocks', '10');
                  await fetch(url.toString(), { cache: 'no-store' });
                }
              } catch {
                // ignore sync errors
              }
              if (onOrderPlaced) {
                onOrderPlaced();
              }
            } catch (error) {
              console.error(error);
            }
          }
        })();
      } else if (onOrderPlaced) {
        onOrderPlaced();
      }

      setStatus({
        type: 'success',
        text: txHashes.length > 1 ? `Submitted ${txHashes.length} transactions.` : 'Order submitted.',
        txHashes,
      });

    } catch (err: any) {
      console.error(err);
      setStatus({ type: 'error', text: compactUiText(err?.shortMessage || err?.message || 'Fill failed', 120) });
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-2 sm:p-4">
      <div className="absolute inset-0 bg-indigo-950/90 backdrop-blur-md" onClick={onClose}></div>
      
      <div className="relative bg-peer-card w-full max-w-lg rounded-2xl md:rounded-3xl border-4 border-indigo-800 shadow-2xl overflow-hidden animate-bounce-in flex flex-col max-h-[90vh]">
        
        {/* Header */}
        <div className={`p-4 md:p-6 border-b-4 border-black/20 text-white shrink-0 ${isBid ? 'bg-peer-pink' : 'bg-peer-lime'}`}>
          <div className="flex justify-between items-start">
            <div>
               <h2 className="text-xl md:text-2xl font-black uppercase tracking-wide text-indigo-900">
                 {userAction} Blocks
               </h2>
               <div className="text-xs md:text-sm font-bold opacity-80 text-indigo-900">
                 Target: {orders.length} Order(s)
               </div>
            </div>
            <button onClick={onClose} className="bg-black/20 hover:bg-black/30 text-indigo-900 p-2 rounded-lg transition-colors font-bold">
              ✕
            </button>
          </div>
        </div>

        {/* Scrollable Order List */}
        <div className="flex-1 overflow-y-auto p-3 md:p-4 custom-scrollbar bg-indigo-900/20">
           <div className="space-y-2 md:space-y-3">
             {orders.map((order) => (
               <div key={order.id} className="bg-indigo-900/50 rounded-xl p-3 border-l-4 border-indigo-700 flex justify-between items-center">
                  <div>
                    <div className="flex items-center gap-2">
                       <span className="text-[10px] text-indigo-400 font-bold uppercase">ID: {order.id.slice(0, 8)}</span>
                       <span className="text-[10px] bg-indigo-800 px-1.5 rounded text-indigo-300 font-mono truncate max-w-[60px] md:max-w-[80px]">{order.maker}</span>
                    </div>
                    <div className="text-white font-bold text-sm md:text-base">{order.amount.toFixed(4)} {baseToken.symbol}</div>
                  </div>
                  <div className="text-right">
                     <div className="text-[10px] text-indigo-400 font-bold uppercase">Price</div>
                     <div className="text-white font-mono text-xs md:text-sm">{order.price.toFixed(4)}</div>
                  </div>
               </div>
             ))}
           </div>
        </div>

        {/* Footer Summary & Input */}
        <div className="p-4 md:p-6 bg-peer-card border-t-4 border-indigo-900 shrink-0 space-y-3 md:space-y-4 shadow-[0_-10px_20px_rgba(0,0,0,0.3)]">
          
          {/* Editable Amount Input */}
          <div className="bg-indigo-900/50 p-3 md:p-4 rounded-xl border-2 border-indigo-700">
             <div className="flex justify-between items-center mb-1">
               <label className="text-indigo-300 text-[10px] font-black uppercase tracking-widest">
                 Match Amount ({baseToken.symbol})
               </label>
               <span className="text-[10px] text-indigo-400 cursor-pointer hover:text-white" onClick={() => setFillAmount(maxAmount.toFixed(4))}>
                 Max: {maxAmount.toFixed(4)}
               </span>
             </div>
             <input 
               type="number" 
               value={fillAmount}
               onChange={(e) => handleAmountChange(e.target.value)}
               className="w-full bg-transparent text-xl md:text-2xl font-black text-white focus:outline-none placeholder-indigo-600"
               placeholder="0.00"
             />
          </div>

          <div className="flex justify-between items-center px-1">
             <span className="text-indigo-300 font-bold uppercase text-xs">Avg Price</span>
             <span className="text-white font-bold text-base md:text-lg">{avgPrice.toFixed(4)}</span>
          </div>
          <div className="flex justify-between items-center pt-2 border-t border-indigo-800/50 px-1">
             <span className="text-indigo-300 font-bold uppercase text-xs">COST</span>
             <span className={`${actionColor} font-black text-xl md:text-2xl`}>
               {displayCostValue.toFixed(4)} <span className="text-xs opacity-70 text-indigo-300">{displayCostSymbol}</span>
             </span>
          </div>
          <div className="flex justify-between items-center px-1">
             <span className="text-indigo-300 font-bold uppercase text-xs">RECEIVE</span>
             <span className="text-white font-bold text-base md:text-lg">
               {displayReceiveValue.toFixed(4)} <span className="text-xs opacity-70 text-indigo-300">{displayReceiveSymbol}</span>
             </span>
          </div>

          {status && (
            <div className="flex flex-col items-center gap-2">
              <div
                className={`text-[11px] font-bold text-center ${status.type === 'success' ? 'text-peer-lime' : 'text-peer-pink'}`}
              >
                {compactUiText(status.text, 120)}
              </div>
              {status.txHashes?.length && EXPLORER_BASE ? (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {status.txHashes.map((hash, index) => (
                    <button
                      key={hash}
                      type="button"
                      onClick={() => window.open(`${EXPLORER_BASE}/tx/${hash}`, '_blank', 'noopener,noreferrer')}
                      className="rounded-full bg-white px-3 py-1 text-[10px] font-black uppercase tracking-widest text-indigo-900 hover:bg-indigo-100"
                    >
                      {status.txHashes!.length > 1 ? `View ${index + 1}` : 'View'}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          )}

          <Button 
            variant={isBid ? 'danger' : 'success'} 
            fullWidth 
            size="lg"
            className="uppercase tracking-widest text-lg md:text-xl py-3 md:py-4 shadow-xl mt-1"
            onClick={handleMatch}
            disabled={isProcessing}
          >
            {isProcessing ? 'SIGNING...' : 'CONFIRM'}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default MatchOrderModal;
