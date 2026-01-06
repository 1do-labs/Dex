import React, { useState, useEffect } from 'react';
import { Order, Token } from '../types';
import Button from './Button';

interface MatchOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  orders: Order[];
  baseToken: Token;
  quoteToken: Token;
  onConfirm: () => void;
}

const MatchOrderModal: React.FC<MatchOrderModalProps> = ({ 
  isOpen, 
  onClose, 
  orders,
  baseToken,
  quoteToken,
  onConfirm
}) => {
  const [fillAmount, setFillAmount] = useState<string>('');

  useEffect(() => {
    if (orders.length > 0) {
      const total = orders.reduce((sum, o) => sum + o.amount, 0);
      setFillAmount(total.toFixed(4));
    }
  }, [orders]);

  if (!isOpen || orders.length === 0) return null;

  const isBid = orders[0].type === 'bid'; 
  const userAction = isBid ? 'SELL' : 'BUY';
  const actionColor = isBid ? 'text-red-400' : 'text-peer-lime'; 
  
  const maxAmount = orders.reduce((sum, o) => sum + o.amount, 0);
  const totalOriginalCost = orders.reduce((sum, o) => sum + o.total, 0);
  const avgPrice = maxAmount > 0 ? totalOriginalCost / maxAmount : 0;

  const currentAmount = parseFloat(fillAmount) || 0;
  const currentCost = currentAmount * avgPrice;

  const handleAmountChange = (val: string) => {
    if (parseFloat(val) > maxAmount) {
      setFillAmount(maxAmount.toFixed(4));
    } else {
      setFillAmount(val);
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
                       <span className="text-[10px] text-indigo-400 font-bold uppercase">ID: {order.id}</span>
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

          <Button 
            variant={isBid ? 'danger' : 'success'} 
            fullWidth 
            size="lg"
            className="uppercase tracking-widest text-lg md:text-xl py-3 md:py-4 shadow-xl mt-1"
            onClick={() => {
              alert(`Batch Trade Successful! Action: ${userAction} ${currentAmount} ${baseToken.symbol}`);
              onConfirm();
            }}
          >
            CONFIRM {userAction}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default MatchOrderModal;