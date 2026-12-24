import React, { useState } from 'react';
import { Market, Order } from '../types';

interface OrderBookProps {
  market: Market;
  asks: Order[];
  bids: Order[];
  loading?: boolean;
  error?: string | null;
  onOrderClick: (order: Order) => void;
  selectedOrderIds: string[];
}

interface OrderStripProps {
  order: Order;
  isBid: boolean;
  isSelected: boolean;
  onClick: () => void;
}

const OrderStrip: React.FC<OrderStripProps> = ({ order, isBid, isSelected, onClick }) => {
  const sellAmount = isBid ? order.amount : order.total;
  const buyAmount = isBid ? order.total : order.amount;
  return (
    <div 
      data-order-id={order.id}
      title={`Maker ${order.maker} · ${order.id}`}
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

const sameOrderList = (a: Order[], b: Order[]) => {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    const left = a[i];
    const right = b[i];
    if (
      left.id !== right.id ||
      left.price !== right.price ||
      left.amount !== right.amount ||
      left.total !== right.total ||
      left.type !== right.type
    ) {
      return false;
    }
  }
  return true;
};

const sameSelectedIds = (a: string[], b: string[]) => {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
};

const OrderBook: React.FC<OrderBookProps> = ({
  market,
  asks,
  bids,
  loading = false,
  error = null,
  onOrderClick,
  selectedOrderIds,
}) => {
  // View Settings
  const [viewMode, setViewMode] = useState<'both' | 'asks' | 'bids'>('both');
  const [depth, setDepth] = useState<number>(20);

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
         {error ? (
           <div className="px-4 py-3 text-center text-xs font-bold text-peer-pink">
             {error}
           </div>
         ) : null}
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

export default React.memo(OrderBook, (prev, next) => {
  return (
    prev.market.base.symbol === next.market.base.symbol &&
    prev.market.quote.symbol === next.market.quote.symbol &&
    prev.loading === next.loading &&
    prev.error === next.error &&
    sameOrderList(prev.asks, next.asks) &&
    sameOrderList(prev.bids, next.bids) &&
    sameSelectedIds(prev.selectedOrderIds, next.selectedOrderIds)
  );
});
