import React, { useEffect, useState } from 'react';
import { Market, Order, Token } from '../types';
import { formatUnits } from 'viem';
import { MOSS_CONFIG } from '../mossConfig';
import { compactUiText, normalizeUiError } from '../uiFeedback';

interface OrderBookProps {
  market: Market;
  payToken: Token;
  receiveToken: Token;
  onOrderClick: (order: Order) => void;
  onOrderFill?: (order: Order) => void;
  selectedOrderIds: string[];
  refreshTrigger?: number;
}

interface OrderStripProps {
  order: Order;
  isBid: boolean;
  market: Market;
  isSelected: boolean;
  onClick: () => void;
  maxTotal?: number;
}

const OrderStrip: React.FC<OrderStripProps> = ({ order, isBid, market, isSelected, onClick, maxTotal = 100 }) => {
  const sellAmount = isBid ? order.amount : order.total;
  const buyAmount = isBid ? order.total : order.amount;
  return (
    <div 
      onClick={onClick}
      className={`
        relative w-full group cursor-pointer transition-all duration-150 mb-[2px]
        ${isSelected ? 'translate-x-1 z-20 scale-[1.02] drop-shadow-xl my-1' : 'hover:translate-x-1 hover:z-10'}
      `}
    >
      <div 
        className={`
          w-full px-2 py-1 rounded-md border-b-2 border-r-2 border-t border-l
          flex justify-between items-center relative overflow-hidden
          ${isSelected 
             ? '!bg-peer-yellow !border-yellow-600 !border-t-yellow-300 !border-l-yellow-300 !text-indigo-900' 
             : (isBid 
                ? 'bg-peer-lime border-green-800 border-t-green-400 border-l-green-400 text-indigo-900' 
                : 'bg-peer-pink border-pink-900 border-t-pink-400 border-l-pink-400 text-white') 
          }
        `}
      >
        {/* Selection Checkmark Overlay */}
        {isSelected && (
          <div className="absolute left-0 top-0 bottom-0 w-6 bg-black/10 flex items-center justify-center border-r border-black/10 z-30">
            <span className="text-indigo-900 font-black text-xs">✓</span>
          </div>
        )}

        {/* Lego Studs Decoration */}
        {!isSelected && (
          <div className="absolute left-1 top-1/2 -translate-y-1/2 flex flex-col gap-[2px] opacity-40">
             <div className={`w-1 h-1 rounded-full shadow-inner ${isBid ? 'bg-green-900/30' : 'bg-pink-950/30'}`}></div>
             <div className={`w-1 h-1 rounded-full shadow-inner ${isBid ? 'bg-green-900/30' : 'bg-pink-950/30'}`}></div>
          </div>
        )}

        {/* Content */}
        <div className={`relative z-10 w-[35%] text-left flex items-center gap-1 ${isSelected ? 'pl-8 font-black' : 'pl-3 font-bold'}`}>
          <span className="font-mono text-xs tracking-tight">{order.price.toFixed(5)}</span>
        </div>

        <div className="relative z-10 w-[30%] text-right font-mono text-xs opacity-90 font-bold">
          {sellAmount.toFixed(5)}
        </div>

        <div className={`relative z-10 w-[35%] text-right font-mono text-xs ${isSelected ? 'font-black' : 'font-bold opacity-80'}`}>
          {buyAmount.toFixed(5)}
        </div>
      </div>
    </div>
  );
};

const OrderBook: React.FC<OrderBookProps> = ({
  market,
  payToken,
  receiveToken,
  onOrderClick,
  onOrderFill,
  selectedOrderIds,
  refreshTrigger = 0,
}) => {
  const [asks, setAsks] = useState<Order[]>([]);
  const [bids, setBids] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // View Settings
  const [viewMode, setViewMode] = useState<'both' | 'asks' | 'bids'>('both');
  const [depth, setDepth] = useState<number>(20);

  useEffect(() => {
    const fetchOrders = async () => {
      // Use Market Base/Quote for parsing, not user selection
      const baseAddr = market.base.address?.toLowerCase();
      const quoteAddr = market.quote.address?.toLowerCase();
      const baseDecimals = market.base.decimals ?? 18;
      const quoteDecimals = market.quote.decimals ?? 18;

      if (!baseAddr || !quoteAddr) return;

      setLoading(true);
      setError(null);
      try {
        const baseUrl = new URL(
          MOSS_CONFIG.OFFCHAIN_API,
          typeof window !== 'undefined' ? window.location.origin : 'http://localhost',
        );
        const buildUrl = (tokenIn: string, tokenOut: string) => {
          const url = new URL(baseUrl.toString());
          url.searchParams.set('status', 'open');
          url.searchParams.set('chainId', String(MOSS_CONFIG.CHAIN_ID));
          if (MOSS_CONFIG.CONTRACTS.peerDex && MOSS_CONFIG.CONTRACTS.peerDex !== '0x0000000000000000000000000000000000000000') {
            url.searchParams.set('logic', MOSS_CONFIG.CONTRACTS.peerDex);
          }
          url.searchParams.set('tokenIn', tokenIn);
          url.searchParams.set('tokenOut', tokenOut);
          url.searchParams.set('_t', Date.now().toString()); // Prevent caching
          return url.toString();
        };

        const fetchSide = async (tokenIn: string, tokenOut: string) => {
          const res = await fetch(buildUrl(tokenIn, tokenOut), { cache: 'no-store' });
          const json = await res.json();
          if (!res.ok) {
            throw new Error(json?.error || `HTTP ${res.status}`);
          }
          return Array.isArray(json?.data) ? json.data : [];
        };

        const [sellSide, buySide] = await Promise.all([
          fetchSide(baseAddr, quoteAddr),
          fetchSide(quoteAddr, baseAddr),
        ]);

        const data = [...sellSide, ...buySide];
        const parsed: Order[] = [];
        data.forEach((item: any) => {
          const amountIn = BigInt(item.amountIn ?? 0);
          const amountOut = BigInt(item.amountOut ?? 0);
          const filledIn = BigInt(item.filledIn ?? 0);
          const filledOut = BigInt(item.filledOut ?? 0);
          const tokenIn = String(item.tokenIn || '').toLowerCase();
          const tokenOut = String(item.tokenOut || '').toLowerCase();
          const makerWallet = item.maker || item.makerWallet;
          const signature = typeof item.signature === 'string' ? item.signature : item.signature?.signature;
          const remainingIn = amountIn > filledIn ? amountIn - filledIn : 0n;
          const remainingOut = amountOut > filledOut ? amountOut - filledOut : 0n;

          const raw = {
            makerWallet,
            tokenIn: item.tokenIn,
            tokenOut: item.tokenOut,
            amountIn: amountIn.toString(),
            amountOut: amountOut.toString(),
            expiry: item.expiry ?? '0',
            nonce: item.nonce ?? '0',
          };

          // Ask: Maker Selling Base (tokenIn=Base) for Quote (tokenOut=Quote)
          if (tokenIn === baseAddr && tokenOut === quoteAddr) {
            const baseAmt = Number(formatUnits(remainingIn, baseDecimals)); 
            const quoteAmt = Number(formatUnits(remainingOut, quoteDecimals));
            if (baseAmt === 0 || quoteAmt === 0) return;
            const price = quoteAmt / baseAmt; // Quote per Base
            const totalNum = quoteAmt;
            parsed.push({
              id: item.orderHash || item.id,
              maker: makerWallet,
              price,
              amount: baseAmt,
              total: totalNum,
              type: 'ask',
              signature,
              raw,
            });
          }

          // Bid: Maker Buying Base (tokenIn=Quote) for Base (tokenOut=Base)
          if (tokenIn === quoteAddr && tokenOut === baseAddr) {
            const baseAmt = Number(formatUnits(remainingOut, baseDecimals)); // Maker receives Base
            const quoteAmt = Number(formatUnits(remainingIn, quoteDecimals)); // Maker pays Quote
            if (baseAmt === 0 || quoteAmt === 0) return;
            const price = quoteAmt / baseAmt; // Quote per Base
            const totalNum = quoteAmt;
            parsed.push({
              id: item.orderHash || item.id,
              maker: makerWallet,
              price,
              amount: baseAmt,
              total: totalNum,
              type: 'bid',
              signature,
              raw,
            });
          }
        });
        setAsks(parsed.filter((o) => o.type === 'ask').sort((a, b) => a.price - b.price));
        setBids(parsed.filter((o) => o.type === 'bid').sort((a, b) => b.price - a.price));
      } catch (err: any) {
        setError(normalizeUiError(err?.message, 'Failed to load orders', 140));
        setAsks([]);
        setBids([]);
      } finally {
        setLoading(false);
      }
    };
    fetchOrders();
  }, [payToken.address, payToken.decimals, receiveToken.address, receiveToken.decimals, market.base.address, market.quote.address, market.base.decimals, market.quote.decimals, refreshTrigger]);

  // Derived lists based on view mode and depth
  const visibleAsks = React.useMemo(() => {
    if (viewMode === 'bids') return [];
    const limit = viewMode === 'both' ? depth : depth * 2;
    // Asks need to be reversed for display (High price top, Low price bottom near spread)
    const bestAsks = asks.slice(0, limit);
    // Display order: Highest price at top. So sort DESC.
    return bestAsks.sort((a, b) => b.price - a.price);
  }, [asks, viewMode, depth]);

  const visibleBids = React.useMemo(() => {
    if (viewMode === 'asks') return [];
    const limit = viewMode === 'both' ? depth : depth * 2;
    // Bids sorted DESC (Best bid first).
    // We want slice BEST N bids.
    return bids.slice(0, limit);
  }, [bids, viewMode, depth]);

  return (
    <div className="flex flex-col h-full bg-indigo-900/20">
      {/* HEADER */}
      <div className="flex justify-between items-center px-4 py-2 text-[10px] uppercase font-black text-indigo-400 tracking-widest border-b border-indigo-800">
        <span className="w-[35%] text-left">Price({market.quote.symbol})</span>
        <span className="w-[30%] text-right">Sell {market.quote.symbol}</span>
        <span className="w-[35%] text-right">Get {market.base.symbol}</span>
      </div>

      {/* TOOLBAR */}
      <div className="flex justify-between items-center px-4 py-2 border-b border-indigo-800 bg-indigo-950/30">
        {/* View Modes */}
        <div className="flex gap-1">
          <button 
            onClick={() => setViewMode('both')}
            className={`p-1 rounded hover:bg-white/10 ${viewMode === 'both' ? 'bg-indigo-700' : ''}`}
            title="Both Sides"
          >
             <div className="flex flex-col gap-[2px]">
               <div className="w-4 h-1.5 bg-peer-pink rounded-sm"></div>
               <div className="w-4 h-1.5 bg-peer-lime rounded-sm"></div>
             </div>
          </button>
          <button 
            onClick={() => setViewMode('bids')}
            className={`p-1 rounded hover:bg-white/10 ${viewMode === 'bids' ? 'bg-indigo-700' : ''}`}
            title="Bids Only"
          >
             <div className="flex flex-col gap-[2px]">
               <div className="w-4 h-1.5 bg-peer-lime rounded-sm"></div>
               <div className="w-4 h-1.5 bg-peer-lime rounded-sm"></div>
             </div>
          </button>
          <button 
            onClick={() => setViewMode('asks')}
            className={`p-1 rounded hover:bg-white/10 ${viewMode === 'asks' ? 'bg-indigo-700' : ''}`}
            title="Asks Only"
          >
             <div className="flex flex-col gap-[2px]">
               <div className="w-4 h-1.5 bg-peer-pink rounded-sm"></div>
               <div className="w-4 h-1.5 bg-peer-pink rounded-sm"></div>
             </div>
          </button>
        </div>

        {/* Depth Selector */}
        <div className="flex gap-2 text-[10px] font-bold">
           {[10, 20, 40].map(d => (
             <button
               key={d}
               onClick={() => setDepth(d)}
               className={`px-2 py-0.5 rounded transition-colors ${depth === d ? 'bg-peer-cyan text-indigo-900' : 'text-indigo-500 hover:text-white'}`}
             >
               {d}
             </button>
           ))}
        </div>
      </div>

      {/* ORDER LIST CONTAINER */}
      <div className="flex-1 overflow-hidden flex flex-col relative px-2 py-2 min-h-0">
         <div className="flex-1 overflow-y-auto custom-scrollbar flex flex-col px-2 min-h-0">
            
            {/* ASKS (Red/Pink) */}
            {(viewMode === 'both' || viewMode === 'asks') && (
              <div className={`flex flex-col justify-end pb-2 gap-[1px] ${viewMode === 'both' ? 'flex-1 min-h-0' : ''}`}>
                 {loading ? (
                    <div className="text-center text-indigo-500 text-xs py-4">Loading...</div>
                 ) : visibleAsks.length === 0 ? (
                    <div className="flex-1 flex items-center justify-center text-center text-indigo-600/50 text-xs py-10">No Sell Orders</div>
                 ) : (
                    visibleAsks.map(o => (
                       <OrderStrip 
                         key={o.id} 
                         order={o} 
                         isBid={false} 
                         market={market} 
                         isSelected={selectedOrderIds.includes(o.id)}
                         onClick={() => onOrderClick(o)}
                       />
                    ))
                 )}
              </div>
            )}

            {/* BID LABEL */}
            <div className="sticky my-2 py-2 border-y-2 border-indigo-800 bg-transparent z-10 flex justify-between px-0 items-center shrink-0 text-[10px] uppercase font-black text-indigo-400 tracking-widest">
              <span className="w-[35%] text-left">Price({market.quote.symbol})</span>
              <span className="w-[30%] text-right">Sell {market.base.symbol}</span>
              <span className="w-[35%] text-right">Get {market.quote.symbol}</span>
            </div>

            {/* BIDS (Green/Lime) */}
            {(viewMode === 'both' || viewMode === 'bids') && (
              <div className={`flex flex-col pt-2 gap-[1px] ${viewMode === 'both' ? 'flex-1 min-h-0' : ''}`}>
                 {loading ? (
                    <div className="text-center text-indigo-500 text-xs py-4">Loading...</div>
                 ) : visibleBids.length === 0 ? (
                    <div className="flex-1 flex items-center justify-center text-center text-indigo-600/50 text-xs py-10">No Buy Orders</div>
                 ) : (
                    visibleBids.map(o => (
                       <OrderStrip 
                         key={o.id} 
                         order={o} 
                         isBid={true} 
                         market={market} 
                         isSelected={selectedOrderIds.includes(o.id)}
                         onClick={() => onOrderClick(o)}
                       />
                    ))
                 )}
              </div>
            )}

         </div>
      </div>
    </div>
  );
};

export default OrderBook;
