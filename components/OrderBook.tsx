import React, { useEffect, useState } from 'react';
import Card from './Card';
import { Market, Order, Token } from '../types';
import { formatUnits } from 'viem';
import { MOSS_CONFIG } from '../mossConfig';

interface OrderBookProps {
  market: Market;
  payToken: Token;
  receiveToken: Token;
  onOrderClick: (order: Order) => void;
  onOrderFill?: (order: Order) => void;
  selectedOrderIds: string[];
}

interface OrderStripProps {
  order: Order;
  isBid: boolean;
  market: Market;
  isSelected: boolean;
  onClick: () => void;
}

const OrderStrip: React.FC<OrderStripProps> = ({ order, isBid, market, isSelected, onClick }) => {
  return (
    <div 
      onClick={onClick}
      className={`
        relative w-full group cursor-pointer transition-all duration-200 
        ${isSelected ? 'translate-x-1 sm:translate-x-2 z-20 scale-[1.01] sm:scale-[1.03] my-1 drop-shadow-2xl' : 'hover:translate-x-1 hover:z-10 mb-[2px]'}
      `}
    >
      <div 
        className={`
          w-full px-1 sm:px-2 py-1 rounded-md border-b-2 sm:border-b-4 border-r-2 sm:border-r-4 border-t border-l
          flex justify-between items-center relative overflow-hidden transition-colors
          ${isSelected 
             ? '!bg-peer-yellow !border-yellow-600 !border-t-yellow-300 !border-l-yellow-300 !text-indigo-900' 
             : (isBid 
                ? 'bg-peer-pink border-pink-900 border-t-pink-400 border-l-pink-400 text-white' 
                : 'bg-peer-lime border-green-800 border-t-green-400 border-l-green-400 text-indigo-900') 
          }
        `}
      >
        {/* Selection Checkmark Icon */}
        {isSelected && (
          <div className="absolute left-0 top-0 bottom-0 w-6 sm:w-8 bg-black/10 flex items-center justify-center border-r border-black/10 z-30">
            <span className="text-indigo-900 font-black text-sm sm:text-lg">✓</span>
          </div>
        )}

        {/* Side Indicator Strip for Selected Items */}
        {isSelected && (
           <div className={`absolute right-0 top-0 bottom-0 w-1 sm:w-2 ${isBid ? 'bg-peer-pink' : 'bg-peer-lime'}`}></div>
        )}

        {/* Lego Studs Visual */}
        {!isSelected && (
          <div className="absolute left-1 top-1/2 -translate-y-1/2 flex flex-col gap-[1px] md:gap-[2px] opacity-40">
             <div className={`w-1 h-1 md:w-1.5 md:h-1.5 rounded-full shadow-inner ${isBid ? 'bg-pink-950/30' : 'bg-green-900/30'}`}></div>
             <div className={`w-1 h-1 md:w-1.5 md:h-1.5 rounded-full shadow-inner ${isBid ? 'bg-pink-950/30' : 'bg-green-900/30'}`}></div>
          </div>
        )}

        {/* Content */}
        <div className={`relative z-10 w-[38%] text-left flex items-center gap-1 sm:gap-2 ${isSelected ? 'pl-7 sm:pl-10 font-black text-[10px] sm:text-sm' : 'pl-3 sm:pl-4'}`}>
          <span className={`font-mono tracking-tight ${isSelected ? '' : 'font-black text-[10px] sm:text-xs'}`}>{order.price.toFixed(4)}</span>
          {isSelected && (
            <span className="text-[9px] text-indigo-700 font-black px-2 py-[2px] rounded bg-white/70 border border-indigo-200">
              quote/base
            </span>
          )}
        </div>
        
        <div className="relative z-10 w-[27%] text-center">
          <span className={`${isSelected ? 'font-black text-[10px] sm:text-sm' : 'font-bold text-[10px] sm:text-xs opacity-90'}`}>{order.amount.toFixed(2)}</span>
        </div>

        <div className={`relative z-10 w-[35%] text-right ${isSelected ? 'pr-2 sm:pr-4 font-black text-[10px] sm:text-sm' : 'pr-1 font-bold opacity-80 text-[10px]'}`}>
           <span>{order.total.toFixed(2)}</span>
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
}) => {
  const [asks, setAsks] = useState<Order[]>([]);
  const [bids, setBids] = useState<Order[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchOrders = async () => {
      if (!payToken.address || !receiveToken.address) return;
      setLoading(true);
      setError(null);
      try {
        const url = new URL(MOSS_CONFIG.OFFCHAIN_API);
        url.searchParams.set('status', 'open');
        url.searchParams.set('chainId', String(MOSS_CONFIG.CHAIN_ID));
        const res = await fetch(url.toString(), { cache: 'no-store' });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json?.error || `HTTP ${res.status}`);
        }
        const data = Array.isArray(json?.data) ? json.data : [];
        const parsed: Order[] = [];
        data.forEach((item: any) => {
          const amountIn = BigInt(item.amountIn ?? 0);
          const amountOut = BigInt(item.amountOut ?? 0);
          const tokenIn = String(item.tokenIn || '').toLowerCase();
          const tokenOut = String(item.tokenOut || '').toLowerCase();
          const payAddr = payToken.address?.toLowerCase();
          const recvAddr = receiveToken.address?.toLowerCase();
          const payDecimals = payToken.decimals ?? 18;
          const recvDecimals = receiveToken.decimals ?? 18;

          // Ask: tokenIn = pay (sell pay), tokenOut = receive (get receive)
          if (tokenIn === payAddr && tokenOut === recvAddr) {
            const baseAmt = Number(formatUnits(amountIn, payDecimals)); // pay token amount
            const quoteAmt = Number(formatUnits(amountOut, recvDecimals)); // receive token amount
            if (baseAmt === 0 || quoteAmt === 0) return;
            const price = quoteAmt / baseAmt; // quote per base
            const totalNum = quoteAmt;
            parsed.push({
              id: item.orderHash || item.id,
              maker: item.maker,
              price,
              amount: baseAmt,
              total: totalNum,
              type: 'ask',
            });
          }

          // Bid: tokenIn = receive (pay quote), tokenOut = pay (receive base)
          if (tokenIn === recvAddr && tokenOut === payAddr) {
            const baseAmt = Number(formatUnits(amountOut, payDecimals)); // pay token amount user wants
            const quoteAmt = Number(formatUnits(amountIn, recvDecimals)); // receive token they pay
            if (baseAmt === 0 || quoteAmt === 0) return;
            const price = quoteAmt / baseAmt; // quote per base
            const totalNum = quoteAmt;
            parsed.push({
              id: item.orderHash || item.id,
              maker: item.maker,
              price,
              amount: baseAmt,
              total: totalNum,
              type: 'bid',
            });
          }
        });
        setAsks(
          parsed
            .filter((o) => o.type === 'ask')
            .sort((a, b) => a.price - b.price),
        );
        setBids(
          parsed
            .filter((o) => o.type === 'bid')
            .sort((a, b) => b.price - a.price),
        );
      } catch (err: any) {
        setError(err?.message || 'Failed to load orders');
        setAsks([]);
        setBids([]);
      } finally {
        setLoading(false);
      }
    };
    fetchOrders();
  }, [payToken.address, payToken.decimals, receiveToken.address, receiveToken.decimals]);
  const visibleAsks = asks.slice(0, 40);
  const visibleBids = bids.slice(0, 40);

  const bestAsk = asks[0]?.price ?? null;
  const bestBid = bids[0]?.price ?? null;
  const mid =
    bestAsk && bestBid ? (bestAsk + bestBid) / 2 : bestAsk || bestBid || null;

  return (
    <Card 
      title="Order Blocks" 
      icon="🧱" 
      color="bg-peer-cyan" 
      className="h-full flex flex-col"
    >
      <div className="flex justify-between items-center px-2 sm:px-4 py-2 text-[10px] font-black uppercase text-indigo-300 tracking-widest border-b-2 border-indigo-900/50 mb-2">
        <div className="flex items-center gap-3">
          <span>Market</span>
          <span className="text-white">{payToken.symbol}/{receiveToken.symbol}</span>
          <span className="text-[9px] text-indigo-400">(price in {receiveToken.symbol})</span>
        </div>
        <div className="flex items-center gap-3 text-[9px] font-bold">
          <span className="text-peer-lime">Best Bid: {bestBid ? bestBid.toFixed(4) : '--'}</span>
          <span className="text-peer-pink">Best Ask: {bestAsk ? bestAsk.toFixed(4) : '--'}</span>
          <span className="text-indigo-300">Mid: {mid ? mid.toFixed(4) : '--'}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="flex flex-col">
          <div className="flex justify-between px-2 sm:px-4 py-1.5 text-[9px] font-black uppercase text-indigo-400 tracking-widest border-b-2 border-indigo-900/50 mb-1">
            <span className="w-[38%] text-left pl-3 md:pl-5 flex items-center gap-1">
              Sell (Ask)
              <span className="text-[8px] font-bold text-indigo-500">(quote/base)</span>
            </span>
            <span className="w-[27%] text-center">Amt (base)</span>
            <span className="w-[35%] text-right pr-1">Total (quote)</span>
          </div>

          <div className="flex-1 overflow-hidden flex flex-col relative min-h-[200px]">
            <div className="flex-1 overflow-y-auto px-1 sm:px-2 py-1 md:py-2 custom-scrollbar flex flex-col bg-indigo-900/20 rounded-lg mx-1 mb-1 inner-shadow">
              {loading ? (
                <div className="text-center text-indigo-300 text-xs py-6">Loading off-chain orders...</div>
              ) : error ? (
                <div className="text-center text-red-300 text-xs py-6">{error}</div>
              ) : visibleAsks.length === 0 ? (
                <div className="text-center text-indigo-300 text-xs py-6">No asks</div>
              ) : (
                visibleAsks.map((order) => (
                  <OrderStrip
                    key={order.id}
                    order={order}
                    isBid={false}
                    market={market}
                    isSelected={selectedOrderIds.includes(order.id)}
                    onClick={() => onOrderClick(order)}
                  />
                ))
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-col">
          <div className="flex justify-between px-2 sm:px-4 py-1.5 text-[9px] font-black uppercase text-indigo-400 tracking-widest border-b-2 border-indigo-900/50 mb-1">
            <span className="w-[38%] text-left pl-3 md:pl-5 flex items-center gap-1">
              Buy (Bid)
              <span className="text-[8px] font-bold text-indigo-500">(quote/base)</span>
            </span>
            <span className="w-[27%] text-center">Amt (base)</span>
            <span className="w-[35%] text-right pr-1">Total (quote)</span>
          </div>
          <div className="flex-1 overflow-hidden flex flex-col relative min-h-[200px]">
            <div className="flex-1 overflow-y-auto px-1 sm:px-2 py-1 md:py-2 custom-scrollbar flex flex-col bg-indigo-900/20 rounded-lg mx-1 mb-1 inner-shadow">
              {loading ? (
                <div className="text-center text-indigo-300 text-xs py-6">Loading off-chain orders...</div>
              ) : error ? (
                <div className="text-center text-red-300 text-xs py-6">{error}</div>
              ) : visibleBids.length === 0 ? (
                <div className="text-center text-indigo-300 text-xs py-6">No bids</div>
              ) : (
                visibleBids.map((order) => (
                  <OrderStrip
                    key={order.id}
                    order={order}
                    isBid={true}
                    market={market}
                    isSelected={selectedOrderIds.includes(order.id)}
                    onClick={() => onOrderClick(order)}
                  />
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* List Container */}
      <div className="flex-1 overflow-hidden flex flex-col relative min-h-0">
        <div className="flex-1 overflow-y-auto px-1 sm:px-2 py-1 md:py-2 custom-scrollbar flex flex-col bg-indigo-900/20 rounded-lg mx-1 mb-1 inner-shadow">
          {loading ? (
            <div className="text-center text-indigo-300 text-xs py-6">Loading off-chain orders...</div>
          ) : error ? (
            <div className="text-center text-red-300 text-xs py-6">{error}</div>
          ) : asks.length === 0 && bids.length === 0 ? (
            <div className="text-center text-indigo-300 text-xs py-6">No off-chain orders yet.</div>
          ) : null}
          
          {/* ASKS (Sell Orders) -> GREEN/LIME */}
          {(displayMode === 'both' || displayMode === 'asks') && (
            <div className={`flex flex-col-reverse justify-end pb-1 ${displayMode === 'asks' ? 'h-full' : ''}`}>
              {visibleAsks.map((order) => (
                <OrderStrip 
                  key={order.id} 
                  order={order} 
                  isBid={false} 
                  market={market} 
                  isSelected={selectedOrderIds.includes(order.id)}
                  onClick={() => onOrderClick(order)}
                />
              ))}
            </div>
          )}

          {/* SPREAD INDICATOR */}
          <div className="sticky top-0 z-30 my-1 py-1 sm:py-1.5 flex justify-between items-center px-2 sm:px-4 bg-indigo-950/95 backdrop-blur-md rounded border-2 border-indigo-700 shadow-lg shrink-0">
             <span className="text-[9px] text-indigo-400 font-bold uppercase tracking-wider">
               {displayMode === 'both' ? 'Spread' : (displayMode === 'bids' ? 'Best Bid' : 'Best Ask')}
             </span>
             <div className="flex items-center gap-2">
               <span className={`text-sm sm:text-lg font-black ${market.change >= 0 ? 'text-peer-lime' : 'text-peer-pink'}`}>
                  {market.price.toFixed(4)}
               </span>
               <span className="text-white text-[9px] opacity-50 font-bold hidden xs:inline">
                 Last Price
               </span>
             </div>
          </div>

          {/* BIDS (Buy Orders) -> PINK/RED */}
          {(displayMode === 'both' || displayMode === 'bids') && (
            <div className={`flex flex-col pt-1 ${displayMode === 'bids' ? 'h-full' : ''}`}>
              {visibleBids.map((order) => (
                <OrderStrip 
                  key={order.id} 
                  order={order} 
                  isBid={true} 
                  market={market} 
                  isSelected={selectedOrderIds.includes(order.id)}
                  onClick={() => onOrderClick(order)}
                />
              ))}
            </div>
          )}
          
        </div>
      </div>
    </Card>
  );
};

export default OrderBook;
