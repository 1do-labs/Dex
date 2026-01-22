"use client";

import React, { useState, useMemo, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import TradeInterface from '../components/SwapInterface';
import OrderBook from '../components/OrderBook';
import PriceChart from '../components/PriceChart';
import MatchOrderModal from '../components/MatchOrderModal';
import TradeHistory from '../components/TradeHistory';
import { TOKENS, generateMockMarket } from '../constants';
import { Order, Token } from '../types';
import Button from '../components/Button';

interface TradingViewProps {
  marketId: string;
}

const TradingView: React.FC<TradingViewProps> = ({ marketId }) => {
  const router = useRouter();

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

  // Trade Form State
  const [payToken, setPayToken] = useState<Token>(quoteToken);
  const [receiveToken, setReceiveToken] = useState<Token>(baseToken);

  useEffect(() => {
    setPayToken(quoteToken);
    setReceiveToken(baseToken);
  }, [baseToken, quoteToken]);

  const [tradePrice, setTradePrice] = useState<string>('');
  const [tradeAmount, setTradeAmount] = useState<string>('');
  const [orderBookRefresh, setOrderBookRefresh] = useState(0);
  const [tradeTab, setTradeTab] = useState<'open' | 'orders' | 'trades'>('open');

  // Selected Orders
  const [selectedOrders, setSelectedOrders] = useState<Order[]>([]);
  const [isMatchModalOpen, setIsMatchModalOpen] = useState(false);

  // Market Data
  const activeMarket = useMemo(() => {
    return generateMockMarket(baseToken, quoteToken);
  }, [baseToken, quoteToken]);

  useEffect(() => {
    setTradePrice(activeMarket.price.toFixed(4));
    setTradeAmount('');
    setSelectedOrders([]); 
  }, [activeMarket.price]);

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
    setTradePrice(order.price.toFixed(6));
    setTradeAmount(order.amount.toFixed(4));

    // Smart side switching
    // If clicking Ask (Sell order), user likely wants to Buy -> Pay Quote
    if (order.type === 'ask') {
        setPayToken(quoteToken);
        setReceiveToken(baseToken);
    } else {
        // If clicking Bid (Buy order), user likely wants to Sell -> Pay Base
        setPayToken(baseToken);
        setReceiveToken(quoteToken);
    }
  };

  const calculateBatchTotal = () => {
    return selectedOrders.reduce((acc, o) => acc + o.total, 0).toFixed(2);
  };

  const calculateBatchAmount = () => {
    return selectedOrders.reduce((acc, o) => acc + o.amount, 0).toFixed(4);
  };

  const isBuying = selectedOrders.length > 0 && selectedOrders[0].type === 'ask';
  const actionVariant = isBuying ? 'success' : 'danger'; 
  const actionDescription = isBuying ? 'BUY FROM ASKS' : 'SELL TO BIDS';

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
             <div className="flex items-center gap-3">
                 <div className="w-10 h-10 bg-indigo-800 rounded-xl border-2 border-indigo-600 flex items-center justify-center text-xl shadow-inner">
                    🧱
                 </div>
                 <h1 className="text-2xl md:text-3xl font-black text-white tracking-tight flex items-center gap-2 drop-shadow-md">
                     {baseToken.symbol}/{quoteToken.symbol}
                 </h1>
             </div>
             
             <div className="hidden md:flex gap-8 text-xs">
                 <div className="flex flex-col gap-1">
                     <span className="text-indigo-300 font-black text-[10px] uppercase tracking-wider">Price</span>
                     <span className={`font-mono font-black text-xl ${activeMarket.change >= 0 ? 'text-peer-lime drop-shadow-[0_2px_0_rgba(0,0,0,0.5)]' : 'text-peer-pink drop-shadow-[0_2px_0_rgba(0,0,0,0.5)]'}`}>
                         {activeMarket.price.toFixed(4)}
                     </span>
                 </div>
                 <div className="flex flex-col gap-1">
                     <span className="text-indigo-300 font-black text-[10px] uppercase tracking-wider">24h Change</span>
                     <span className={`font-mono font-black text-xl ${activeMarket.change >= 0 ? 'text-peer-lime' : 'text-peer-pink'}`}>
                         {activeMarket.change >= 0 ? '+' : ''}{activeMarket.change.toFixed(2)}%
                     </span>
                 </div>
                 <div className="flex flex-col gap-1">
                     <span className="text-indigo-300 font-black text-[10px] uppercase tracking-wider">24h Vol</span>
                     <span className="font-mono font-black text-white text-xl">1.24M</span>
                 </div>
             </div>
         </div>

         <div className="w-full md:w-auto overflow-x-auto no-scrollbar py-2">
             <div className="flex gap-2">
               {[
                 { base: baseToken.symbol, quote: quoteToken.symbol },
                 { base: quoteToken.symbol, quote: baseToken.symbol },
               ].map((pair) => {
                 const isActive = baseToken.symbol === pair.base && quoteToken.symbol === pair.quote;
                 return (
                   <button
                     key={`${pair.base}-${pair.quote}`}
                     onClick={() => router.push(`/trade/${pair.base}-${pair.quote}`)}
                     className={`
                       px-4 py-2 rounded-xl text-xs font-black whitespace-nowrap transition-all border-b-4 active:border-b-0 active:translate-y-1
                       ${isActive 
                         ? 'bg-peer-cyan border-cyan-700 text-indigo-900 shadow-lg' 
                         : 'bg-indigo-800 border-indigo-950 text-indigo-300 hover:bg-indigo-700 hover:text-white'
                       }
                     `}
                   >
                     {pair.base}/{pair.quote}
                   </button>
                 );
               })}
             </div>
         </div>
      </div>

      {/* MAIN LAYOUT GRID */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6 min-h-0 items-start">
        
        {/* LEFT: ORDERBOOK (3 cols) - Mobile Order 2, Desktop Order 1 */}
        <div className="lg:col-span-3 order-2 lg:order-1 flex flex-col bg-indigo-900/30 border-4 border-indigo-800 rounded-3xl overflow-hidden h-full min-h-[500px] lg:min-h-[600px] shadow-2xl relative">
            {/* Decorative Studs */}
            <div className="absolute top-2 left-2 w-full flex gap-2 pointer-events-none opacity-30">
                <div className="w-2 h-2 rounded-full bg-indigo-400"></div>
                <div className="w-2 h-2 rounded-full bg-indigo-400"></div>
            </div>
           
           <div className="p-4 border-b-4 border-indigo-800 bg-indigo-900/50 font-black text-white text-sm uppercase tracking-widest flex items-center justify-between">
              <span>Order Book</span>
              <span className="text-xs text-indigo-400">Live</span>
           </div>
           <div className="flex-1 overflow-hidden relative">
               <OrderBook 
                 market={activeMarket} 
                 payToken={payToken}
                 receiveToken={receiveToken}
                 onOrderClick={handleOrderClick} 
                 selectedOrderIds={selectedOrders.map(o => o.id)}
                 refreshTrigger={orderBookRefresh}
               />
           </div>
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
                  <PriceChart market={activeMarket} />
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
                  status="all"
                  includeExpired={true}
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
        <div className="lg:col-span-3 order-1 lg:order-3 flex flex-col bg-indigo-900/30 border-4 border-indigo-800 rounded-3xl overflow-hidden shadow-2xl h-full min-h-[450px]">
            <div className="p-4 border-b-4 border-indigo-800 bg-indigo-900/50 font-black text-white text-sm uppercase tracking-widest">
                Trade Panel (Limit)
            </div>
            <div className="flex-1 overflow-y-auto custom-scrollbar p-4">
                <TradeInterface 
                    payToken={payToken}
                    setPayToken={setPayToken}
                    receiveToken={receiveToken}
                    setReceiveToken={setReceiveToken}
                    market={activeMarket}
                    isInverted={payToken.symbol === activeMarket.quote.symbol}
                    externalPrice={tradePrice}
                    externalAmount={tradeAmount}
                    onPriceChange={setTradePrice}
                    onAmountChange={setTradeAmount}
                    onOrderPlaced={() => setOrderBookRefresh(c => c + 1)}
                />
            </div>
            
            {/* Contextual Action Bar (Only shows when orders selected) */}
            {selectedOrders.length > 0 && (
                 <div className="p-4 bg-indigo-900 border-t-4 border-indigo-800 animate-slide-up">
                   <Button 
                      variant={actionVariant} 
                      size="lg" 
                      className={`shadow-2xl border-b-4 active:border-b-0 active:translate-y-1 border-black/20 text-white py-4 w-full flex flex-col items-center justify-center gap-1`}
                      onClick={() => setIsMatchModalOpen(true)}
                   >
                      <span className="font-black uppercase text-base">
                        {actionDescription} ({selectedOrders.length})
                      </span>
                      <span className="font-mono font-bold text-xs bg-black/20 px-2 py-0.5 rounded text-white/80">
                         ≈ {calculateBatchTotal()} {activeMarket.quote.symbol}
                      </span>
                   </Button>
                 </div>
            )}
        </div>

      </div>
    </main>
  );
};

export default TradingView;
