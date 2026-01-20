import React, { useState, useEffect } from 'react';
import { useAccount, usePublicClient, useWriteContract } from 'wagmi';
import { encodeFunctionData, getAddress, parseUnits, erc20Abi } from 'viem';
import { Order, Token } from '../types';
import Button from './Button';
import { MOSS_CONFIG } from '../mossConfig';
import { signTokenPermit } from '../services/tokenPermit';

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
      {
        name: 'buyerPermit',
        type: 'tuple',
        components: [
          { name: 'asset', type: 'address' },
          { name: 'spender', type: 'address' },
          { name: 'value', type: 'uint256' },
          { name: 'deadline', type: 'uint256' },
          { name: 'signature', type: 'bytes' },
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

const RUN_LOGIC_ABI = [
  {
    type: 'function',
    name: 'runLogic',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'logic', type: 'address' },
      { name: 'data', type: 'bytes' },
    ],
    outputs: [
      { name: 'success', type: 'bool' },
      { name: 'result', type: 'bytes' },
    ],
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
] as const;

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
  const [message, setMessage] = useState<string | null>(null);
  
  const { address: account } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();

  useEffect(() => {
    if (orders.length > 0) {
      const total = orders.reduce((sum, o) => sum + o.amount, 0);
      setFillAmount(total.toFixed(4));
    }
    setMessage(null);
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

  const handleMatch = async () => {
    setIsProcessing(true);
    setMessage(null);
    try {
      if (!account) throw new Error('Connect wallet first');
      
      // Currently only supporting Single Order Fill correctly for simplicity
      // (Batch filling logic would require `batchFillOrders` or loop)
      const targetOrder = orders[0];
      if (!targetOrder.raw) {
          throw new Error('Invalid order data (missing raw)');
      }

      // Normalize order struct + signature for contract call
      const signature = typeof targetOrder.signature === 'string'
        ? targetOrder.signature
        : (targetOrder as any).signature?.signature;
      if (!signature) {
        throw new Error('Order missing signature');
      }

      const normalizedOrder = {
        makerWallet: getAddress(targetOrder.raw.makerWallet),
        tokenIn: getAddress(targetOrder.raw.tokenIn),
        tokenOut: getAddress(targetOrder.raw.tokenOut),
        amountIn: BigInt(targetOrder.raw.amountIn),
        amountOut: BigInt(targetOrder.raw.amountOut),
        expiry: BigInt(targetOrder.raw.expiry),
        nonce: BigInt(targetOrder.raw.nonce),
      };

      // Calculate fill amount in maker's tokenIn units
      // Ask: tokenIn = base. Bid: tokenIn = quote.
      const decimalsIn = normalizedOrder.tokenIn.toLowerCase() === (baseToken.address || '').toLowerCase()
        ? await getDecimals(baseToken)
        : await getDecimals(quoteToken);
      const decimalsOut = normalizedOrder.tokenOut.toLowerCase() === (baseToken.address || '').toLowerCase()
        ? await getDecimals(baseToken)
        : await getDecimals(quoteToken);

      const desiredTokenInAmount = targetOrder.type === 'ask'
        ? fillAmount
        : currentCost.toFixed(6);
      const contractFillAmount = parseUnits(desiredTokenInAmount, decimalsIn);

      if (contractFillAmount === 0n) throw new Error('Fill amount too small');
      if (contractFillAmount > normalizedOrder.amountIn) {
        throw new Error('Fill amount exceeds order size');
      }

      // tokenOut we must pay to maker
      const expectedOut = (normalizedOrder.amountOut * contractFillAmount) / normalizedOrder.amountIn;

      if (!MOSS_CONFIG.CONTRACTS.peerDex || MOSS_CONFIG.CONTRACTS.peerDex === '0x0000000000000000000000000000000000000000') {
        throw new Error('PeerDex configuration missing');
      }

      const buyerWallet = getAddress(account);
      const ownerProvider = (window as any).ethereum;
      if (!ownerProvider) throw new Error('No wallet found');
      if (!publicClient) throw new Error('RPC not initialized');

      const permitDeadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
      const { signature: permitSignature } = await signTokenPermit({
        buyerWallet,
        asset: normalizedOrder.tokenOut,
        spender: normalizedOrder.makerWallet,
        value: expectedOut,
        deadline: permitDeadline,
        chainId: MOSS_CONFIG.CHAIN_ID,
        tokenManageLogic: MOSS_CONFIG.CONTRACTS.tokenManage,
        publicClient,
        ownerProvider,
      });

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
          {
            asset: normalizedOrder.tokenOut,
            spender: normalizedOrder.makerWallet,
            value: expectedOut,
            deadline: permitDeadline,
            signature: permitSignature,
          },
          signature as `0x${string}`,
        ],
      });
      const runLogicCalldata = encodeFunctionData({
        abi: RUN_LOGIC_ABI,
        functionName: 'runLogic',
        args: [MOSS_CONFIG.CONTRACTS.peerDex, fillData],
      });
      const sameWallet = buyerWallet.toLowerCase() === normalizedOrder.makerWallet.toLowerCase();
      const tx = sameWallet
        ? await writeContractAsync({
            address: buyerWallet,
            abi: RUN_LOGIC_ABI,
            functionName: 'runLogic',
            args: [MOSS_CONFIG.CONTRACTS.peerDex, fillData],
          })
        : await writeContractAsync({
            address: buyerWallet,
            abi: MOSS_ACCOUNT_EXECUTE_ABI,
            functionName: 'execute',
            args: [normalizedOrder.makerWallet, 0n, runLogicCalldata],
          });

      setMessage(`Tx Sent: ${tx.slice(0, 10)}...`);
      if (publicClient) {
        try {
          setMessage('Waiting for confirmation...');
          const receipt = await publicClient.waitForTransactionReceipt({
            hash: tx as `0x${string}`,
          });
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
          setMessage('Tx Confirmed');
        } catch {
          // fall through
        }
      }
      if (onOrderPlaced) {
        onOrderPlaced();
        setTimeout(() => onOrderPlaced(), 4000);
      }
      onConfirm();

    } catch (err: any) {
      console.error(err);
      setMessage(err?.message || 'Match Failed');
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
             <span className="text-indigo-300 font-bold uppercase text-xs">Est. Cost</span>
             <span className={`${actionColor} font-black text-xl md:text-2xl`}>
               {currentCost.toFixed(4)} <span className="text-xs opacity-70 text-indigo-300">{quoteToken.symbol}</span>
             </span>
          </div>

          {message && (
             <div className="text-xs text-center font-bold text-peer-cyan bg-indigo-900/80 p-2 rounded-lg border border-indigo-600">
               {message}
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
            {isProcessing ? 'SIGNING...' : `CONFIRM ${userAction}`}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default MatchOrderModal;
