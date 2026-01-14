import React, { useState, useMemo, useEffect } from 'react';
import TradeInterface from '../components/SwapInterface';
import OrderBook from '../components/OrderBook';
import PriceChart from '../components/PriceChart';
import MatchOrderModal from '../components/MatchOrderModal';
import { TOKENS, POPULAR_PAIRS, resolvePair, generateMockMarket } from '../constants';
import { Order, Token } from '../types';
import Button from '../components/Button';

interface TradingViewProps {
  payToken: Token;
  setPayToken: (t: Token) => void;
  receiveToken: Token;
  setReceiveToken: (t: Token) => void;
}

const TradingView: React.FC<TradingViewProps> = ({ 
  payToken, setPayToken, receiveToken, setReceiveToken 
}) => {
  // Trade Form State
  const [tradePrice, setTradePrice] = useState<string>('');
  const [tradeAmount, setTradeAmount] = useState<string>('');

  // Selected Orders for Batch Match
  const [selectedOrders, setSelectedOrders] = useState<Order[]>([]);
  const [isMatchModalOpen, setIsMatchModalOpen] = useState(false);

  // Determine the underlying market based on selection
  const { base, quote, inverted } = useMemo(() => {
    return resolvePair(payToken, receiveToken);
  }, [payToken, receiveToken]);

  // Generate Mock Market Data
  const activeMarket = useMemo(() => {
    return generateMockMarket(base, quote);
  }, [base, quote]);

  // Reset price when market changes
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
      } else {
        if (prev.length > 0 && prev[0].type !== order.type) {
          return [order]; 
        }
        return [...prev, order];
      }
    });
  };

  const handlePopularPairClick = (baseSymbol: string, quoteSymbol: string) => {
    const b = TOKENS.find(t => t.symbol === baseSymbol);
    const q = TOKENS.find(t => t.symbol === quoteSymbol);
    if (b && q) {
      setPayToken(b);
      setReceiveToken(q);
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
  const actionLabel = isBuying ? 'BUY' : 'SELL';

  return (
    <main className="max-w-7xl mx-auto p-3 sm:p-4 md:p-6 space-y-6 animate-fade-in overflow-x-hidden">
      <MatchOrderModal 
        isOpen={isMatchModalOpen}
        onClose={() => setIsMatchModalOpen(false)}
        orders={selectedOrders}
        baseToken={base}
        quoteToken={quote}
        onConfirm={() => {
           setSelectedOrders([]);
           setIsMatchModalOpen(false);
        }}
      />

      {/* Popular Blocks Selector */}
      <div className="bg-indigo-900/30 rounded-2xl p-3 md:p-4 border-2 border-indigo-800/50 shadow-inner">
         <div className="flex flex-col md:flex-row md:items-center gap-3 md:gap-4">
           <div className="flex items-center gap-2 text-indigo-300 font-black uppercase tracking-wider text-xs md:text-sm shrink-0">
             <span>🔥 Trending:</span>
           </div>
           <div className="flex overflow-x-auto pb-1 md:pb-0 no-scrollbar gap-2 -mx-1 px-1">
             {POPULAR_PAIRS.map((pair) => {
               const isActive = base.symbol === pair.base && quote.symbol === pair.quote;
               return (
                 <button
                   key={`${pair.base}-${pair.quote}`}
                   onClick={() => handlePopularPairClick(pair.base, pair.quote)}
                   className={`
                     px-4 py-2 rounded-xl border-b-4 text-xs md:text-sm font-bold transition-all active:translate-y-1 active:border-b-0 shrink-0
                     ${isActive 
                       ? 'bg-peer-cyan border-cyan-700 text-indigo-900 shadow-lg translate-y-[-2px]' 
                       : 'bg-indigo-700 border-indigo-900 text-indigo-200 hover:bg-indigo-600'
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

      <div className="flex flex-col lg:grid lg:grid-cols-12 gap-6 items-stretch pt-2">
        <div className="order-1 lg:order-2 lg:col-span-5 xl:col-span-4 flex flex-col gap-6">
          <TradeInterface 
            payToken={payToken}
            setPayToken={setPayToken}
            receiveToken={receiveToken}
            setReceiveToken={setReceiveToken}
            market={activeMarket}
            isInverted={inverted}
            externalPrice={tradePrice}
            externalAmount={tradeAmount}
            onPriceChange={setTradePrice}
            onAmountChange={setTradeAmount}
          />
          <PriceChart market={activeMarket} />
        </div>

        <div className="order-2 lg:order-1 lg:col-span-7 xl:col-span-8 flex flex-col min-h-[500px] md:min-h-[600px] relative">
           <OrderBook 
             market={activeMarket} 
             payToken={payToken}
             receiveToken={receiveToken}
             onOrderClick={handleOrderClick} 
             selectedOrderIds={selectedOrders.map(o => o.id)}
           />
           
           {selectedOrders.length > 0 && (
             <div className="fixed md:absolute bottom-6 left-1/2 -translate-x-1/2 z-50 animate-bounce-in w-[90%] md:w-auto">
               <Button 
                  variant={actionVariant} 
                  size="lg" 
                  className={`shadow-2xl border-4 ${isBuying ? 'border-green-800' : 'border-red-900'} text-white py-3 md:py-4 px-4 md:px-8 rounded-2xl w-full md:w-auto flex items-center gap-2 md:gap-3 justify-center text-sm md:text-base`}
                  onClick={() => setIsMatchModalOpen(true)}
               >
                  <span className={`bg-black/20 px-2 md:px-3 py-1 rounded-lg text-xs md:text-sm font-black`}>
                    {selectedOrders.length}
                  </span>
                  <span className="font-black uppercase tracking-wide truncate">
                    {actionLabel} {selectedOrders.length} BLOCKS
                  </span>
                  <div className="h-4 md:h-6 w-px bg-white/30 shrink-0"></div>
                  <span className="font-mono font-bold truncate">
                     {calculateBatchAmount()} {base.symbol}
                  </span>
                  <span className="text-[10px] md:text-xs opacity-80 hidden sm:inline">
                     (≈ {calculateBatchTotal()} {quote.symbol})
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
