"use client";

import dynamic from 'next/dynamic';
import React, { useState, useMemo, useEffect } from 'react';
import TradeInterface from '../components/SwapInterface';
import OrderBook from '../components/OrderBook';
import TradeHistory from '../components/TradeHistory';
import { TOKENS, generateMockMarket } from '../constants';
import { Order } from '../types';
import Button from '../components/Button';
import { useMarketOrders } from '../hooks/useMarketOrders';
import {
  drainPendingPeerDexReceiptSyncs,
  getPendingPeerDexReceiptSyncCount,
  pendingPeerDexReceiptSyncEvent,
} from '../receiptSync';

const PriceChart = dynamic(() => import('../components/PriceChart'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full min-h-[250px] w-full items-center justify-center rounded-xl border-2 border-dashed border-indigo-800/50 bg-indigo-950/20 text-xs font-black uppercase tracking-widest text-indigo-500">
      Loading Chart
    </div>
  ),
});

const MatchOrderModal = dynamic(() => import('../components/MatchOrderModal'), {
  ssr: false,
});

interface TradingViewProps {
  marketId: string;
}

const TradingView: React.FC<TradingViewProps> = ({ marketId }) => {
  // Parse Market ID
  const { baseToken, quoteToken } = useMemo(() => {
    const [b, q] = marketId.split('-');
    const normalizeSymbol = (symbol: string) => (symbol === 'ETH' ? 'WETH' : symbol);
    const baseSymbol = normalizeSymbol(b || '');
    const quoteSymbol = normalizeSymbol(q || '');
    const base = TOKENS.find(t => t.symbol === baseSymbol) || TOKENS[0];
    const quote = TOKENS.find(t => t.symbol === quoteSymbol) || TOKENS[1];
    return { baseToken: base, quoteToken: quote };
  }, [marketId]);

  const [tradeAmount, setTradeAmount] = useState<string>('');
  const [orderBookRefresh, setOrderBookRefresh] = useState(0);
  const [tradeTab, setTradeTab] = useState<'open' | 'orders' | 'trades'>('open');
  const [pendingReceiptSyncCount, setPendingReceiptSyncCount] = useState(0);

  // Selected Orders
  const [selectedOrders, setSelectedOrders] = useState<Order[]>([]);
  const [isMatchModalOpen, setIsMatchModalOpen] = useState(false);
  const [lastClickedOrder, setLastClickedOrder] = useState<Order | null>(null);
  const selectedOrderIds = useMemo(() => selectedOrders.map((order) => order.id), [selectedOrders]);

  // Market Data
  const activeMarket = useMemo(() => {
    return generateMockMarket(baseToken, quoteToken);
  }, [baseToken, quoteToken]);

  useEffect(() => {
    setTradeAmount('');
    setSelectedOrders([]); 
  }, [baseToken.symbol, quoteToken.symbol]);

  useEffect(() => {
    const syncPendingCount = () => {
      setPendingReceiptSyncCount(getPendingPeerDexReceiptSyncCount());
    };

    syncPendingCount();

    const handlePendingChanged = () => {
      syncPendingCount();
    };

    window.addEventListener(pendingPeerDexReceiptSyncEvent, handlePendingChanged);
    return () => {
      window.removeEventListener(pendingPeerDexReceiptSyncEvent, handlePendingChanged);
    };
  }, []);

  useEffect(() => {
    if (pendingReceiptSyncCount <= 0) {
      return;
    }

    let cancelled = false;
    let timeoutId: number | null = null;
    let delayMs = 1000;

    const runDrain = async () => {
      try {
        const changed = await drainPendingPeerDexReceiptSyncs();
        if (cancelled) return;

        const nextPendingCount = getPendingPeerDexReceiptSyncCount();
        setPendingReceiptSyncCount(nextPendingCount);
        if (changed) {
          setOrderBookRefresh((current) => current + 1);
        }
        if (nextPendingCount > 0) {
          delayMs = changed ? 1000 : Math.min(delayMs * 2, 30000);
          timeoutId = window.setTimeout(() => {
            void runDrain();
          }, delayMs);
        }
      } catch (error) {
        if (cancelled) return;
        console.error(error);
        delayMs = Math.min(delayMs * 2, 30000);
        timeoutId = window.setTimeout(() => {
          void runDrain();
        }, delayMs);
      }
    };

    const runDrainNow = () => {
      if (cancelled) return;
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
        timeoutId = null;
      }
      delayMs = 1000;
      void runDrain();
    };

    const handleFocus = () => {
      if (getPendingPeerDexReceiptSyncCount() > 0) {
        runDrainNow();
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && getPendingPeerDexReceiptSyncCount() > 0) {
        runDrainNow();
      }
    };

    runDrainNow();
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      cancelled = true;
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
      }
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [pendingReceiptSyncCount]);
  const {
    asks,
    bids,
    bestAsk,
    bestBid,
    loading: orderBookLoading,
    error: orderBookError,
  } = useMarketOrders({
    baseToken,
    quoteToken,
    refreshTrigger: orderBookRefresh,
  });

  const handleOrderClick = (order: Order) => {
    setSelectedOrders(prev => {
      const exists = prev.find(o => o.id === order.id);
      if (exists) {
        return prev.filter(o => o.id !== order.id);
      }
      if (prev.length > 0 && prev[0].type !== order.type) {
        return [order];
      }
      return [...prev, order];
    });

    // Auto-fill form with latest clicked order info
    setLastClickedOrder(order);

  };

  const calculateBatchTotal = () => {
    return selectedOrders.reduce((acc, o) => acc + o.total, 0).toFixed(5);
  };

  const calculateBatchAmount = () => {
    return selectedOrders.reduce((acc, o) => acc + o.amount, 0).toFixed(5);
  };

  const isBuying = selectedOrders.length > 0 && selectedOrders[0].type === 'ask';
  const actionVariant = isBuying ? 'success' : 'danger'; 

  const marketPrice = useMemo(() => {
    if (bestAsk !== null && bestBid !== null) {
      return (bestAsk + bestBid) / 2;
    }
    if (bestAsk !== null) {
      return bestAsk;
    }
    if (bestBid !== null) {
      return bestBid;
    }
    return null;
  }, [bestAsk, bestBid]);

  const displayPrice = marketPrice ?? activeMarket.price;
  const displayPriceText = marketPrice === null ? '--' : displayPrice.toFixed(4);
  const displayPriceClass = marketPrice === null
    ? 'text-indigo-400'
    : 'text-peer-cyan drop-shadow-[0_2px_0_rgba(0,0,0,0.5)]';
  const displayMarket = useMemo(() => ({ ...activeMarket, price: displayPrice }), [activeMarket, displayPrice]);

  return (
    <main className="w-full max-w-[1920px] mx-auto px-4 py-4 flex flex-col gap-6 animate-fade-in text-sm">
      <MatchOrderModal 
        isOpen={isMatchModalOpen}
        onClose={() => setIsMatchModalOpen(false)}
        orders={selectedOrders}
        baseToken={baseToken}
        quoteToken={quoteToken}
        onConfirm={() => {
           setSelectedOrders([]);
           setIsMatchModalOpen(false);
        }}
        onOrderPlaced={() => setOrderBookRefresh(c => c + 1)}
      />

      {/* HEADER BAR - BLOCK STYLE */}
      <div className="bg-indigo-900/60 border-b-4 border-indigo-800 rounded-2xl p-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 shrink-0 shadow-xl">
         <div className="flex items-center gap-6">
             <div className="flex flex-col gap-2">
               <div className="flex items-center gap-3">
                 <div className="w-10 h-10 bg-indigo-800 rounded-xl border-2 border-indigo-600 flex items-center justify-center text-xl shadow-inner">
                    🧱
                 </div>
                 <h1 className="text-2xl md:text-3xl font-black text-white tracking-tight flex items-center gap-2 drop-shadow-md">
                     {baseToken.symbol}/{quoteToken.symbol}
                 </h1>
               </div>
               <p className="text-[11px] md:text-xs font-black uppercase tracking-[0.18em] text-indigo-300">
                 Off-chain intents, on-chain settlement
               </p>
             </div>
             
             <div className="hidden md:flex gap-8 text-xs">
                 <div className="flex flex-col gap-1">
                     <span className="text-indigo-300 font-black text-[10px] uppercase tracking-wider">Price</span>
                     <span className={`font-mono font-black text-xl ${displayPriceClass}`}>
                         {displayPriceText}
                     </span>
                 </div>
             </div>
         </div>

         
      </div>

      {/* MAIN LAYOUT GRID */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 min-h-0 items-stretch">
        
        {/* LEFT: ORDERBOOK (3 cols) - Mobile Order 2, Desktop Order 1 */}
        <div className="lg:col-span-3 order-2 lg:order-1 flex flex-col bg-indigo-900/30 border-4 border-indigo-800 rounded-3xl overflow-hidden shadow-2xl relative">
            {/* Decorative Studs */}
            <div className="absolute top-2 left-2 w-full flex gap-2 pointer-events-none opacity-30">
                <div className="w-2 h-2 rounded-full bg-indigo-400"></div>
                <div className="w-2 h-2 rounded-full bg-indigo-400"></div>
            </div>
           
           <div className="p-4 border-b-4 border-indigo-800 bg-indigo-900/50 font-black text-white text-sm uppercase tracking-widest flex items-center justify-between">
              <span>Order Book</span>
              <span className="text-xs text-indigo-400">Live</span>
           </div>
           <div className="flex-1 overflow-hidden relative min-h-0">
               <OrderBook 
                 market={activeMarket} 
                 asks={asks}
                 bids={bids}
                 loading={orderBookLoading}
                 error={orderBookError}
                 onOrderClick={handleOrderClick} 
                 selectedOrderIds={selectedOrderIds}
               />
           </div>
           {selectedOrders.length > 0 && (
                <div className="p-4 bg-indigo-900 border-t-4 border-indigo-800 animate-slide-up">
                  <Button 
                     variant={actionVariant} 
                     size="lg" 
                     className={`shadow-2xl border-b-4 active:border-b-0 active:translate-y-1 border-black/20 text-white py-4 w-full flex flex-col items-center justify-center gap-1`}
                     onClick={() => setIsMatchModalOpen(true)}
                  >
                     <span className="font-black uppercase text-base">
                       CONFIRM TRADE
                     </span>
                     <span className="font-mono font-bold text-xs bg-black/20 px-2 py-0.5 rounded text-white/80">
                        COST {isBuying ? calculateBatchTotal() : calculateBatchAmount()} {isBuying ? activeMarket.quote.symbol : activeMarket.base.symbol}
                     </span>
                  </Button>
                </div>
           )}
        </div>

        {/* MIDDLE: CHART & HISTORY (6 cols) - Mobile Order 3, Desktop Order 2 */}
        <div className="lg:col-span-6 order-3 lg:order-2 flex flex-col gap-6 h-full">
           {/* Chart Area (Reduced height) */}
           <div className="bg-indigo-900/30 border-4 border-indigo-800 rounded-3xl overflow-hidden flex flex-col min-h-[350px] shadow-xl relative">
               <div className="p-4 border-b-4 border-indigo-800 bg-indigo-900/50 flex justify-between items-center">
                   <span className="font-black text-white text-sm uppercase tracking-widest">Price Chart</span>
                   <div className="flex gap-2">
                       {['1H', '4H', '1D', '1W'].map(tf => (
                           <button key={tf} className="text-[10px] font-black text-indigo-300 hover:text-white px-3 py-1 rounded-lg bg-indigo-950/50 border-b-2 border-indigo-900 hover:bg-indigo-800 transition-colors">
                               {tf}
                           </button>
                       ))}
                   </div>
               </div>
               <div className="flex-1 relative w-full h-full p-2">
                  <PriceChart market={displayMarket} />
               </div>
           </div>

           {/* Trades Area */}
           <div className="flex-1 bg-indigo-900/30 border-4 border-indigo-800 rounded-3xl overflow-hidden flex flex-col min-h-[250px] shadow-xl">
              <div className="flex border-b-4 border-indigo-800 bg-indigo-900/50">
                  <button
                    onClick={() => setTradeTab('open')}
                    className={`px-6 py-3 text-xs font-black border-r-4 border-indigo-800 transition-colors ${tradeTab === 'open' ? 'text-peer-cyan bg-indigo-800/30' : 'text-indigo-400 hover:text-white'}`}
                  >
                    Open Orders
                  </button>
                  <button
                    onClick={() => setTradeTab('orders')}
                    className={`px-6 py-3 text-xs font-black border-r-4 border-indigo-800 transition-colors ${tradeTab === 'orders' ? 'text-peer-cyan bg-indigo-800/30' : 'text-indigo-400 hover:text-white'}`}
                  >
                    My Orders
                  </button>
                  <button
                    onClick={() => setTradeTab('trades')}
                    className={`px-6 py-3 text-xs font-black transition-colors ${tradeTab === 'trades' ? 'text-peer-cyan bg-indigo-800/30' : 'text-indigo-400 hover:text-white'}`}
                  >
                    Trades
                  </button>
              </div>
              {tradeTab === 'open' ? (
                <TradeHistory
                  market={activeMarket}
                  baseToken={baseToken}
                  quoteToken={quoteToken}
                  refreshTrigger={orderBookRefresh}
                  status="open"
                  includeExpired={false}
                  emptyText="No open orders"
                  showCancel
                  onAction={() => setOrderBookRefresh(c => c + 1)}
                  mode="orders"
                />
              ) : tradeTab === 'orders' ? (
                <TradeHistory
                  market={activeMarket}
                  baseToken={baseToken}
                  quoteToken={quoteToken}
                  refreshTrigger={orderBookRefresh}
                  status="open"
                  includeExpired={false}
                  emptyText="No orders yet"
                  mode="orders"
                />
              ) : (
                <TradeHistory
                  market={activeMarket}
                  baseToken={baseToken}
                  quoteToken={quoteToken}
                  refreshTrigger={orderBookRefresh}
                  status="all"
                  includeExpired={true}
                  mode="trades"
                />
              )}
           </div>
        </div>

        {/* RIGHT: TRADE FORM (3 cols) - Mobile Order 1, Desktop Order 3 */}
        <div className="lg:col-span-3 order-1 lg:order-3 flex flex-col bg-indigo-900/30 border-4 border-indigo-800 rounded-3xl overflow-hidden shadow-2xl">
            <div className="p-4 border-b-4 border-indigo-800 bg-indigo-900/50 font-black text-white text-sm uppercase tracking-widest">
                Trade Panel (Limit)
            </div>
            <div className="flex-1 p-4">
                <TradeInterface 
                    payToken={baseToken}
                    receiveToken={quoteToken}
                    market={activeMarket}
                    externalAmount={tradeAmount}
                    onAmountChange={setTradeAmount}
                    selectedOrder={lastClickedOrder}
                    onOrderPlaced={() => setOrderBookRefresh(c => c + 1)}
                />
            </div>
            
            
        </div>

      </div>
    </main>
  );
};

export default TradingView;
