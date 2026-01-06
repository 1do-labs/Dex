import React, { useState, useMemo, useEffect } from 'react';
import Header from './components/Header';
import LandingPage from './views/LandingPage';
import TradingView from './views/TradingView';
import { TOKENS, generateMockMarket } from './constants';
import { Market, Token } from './types';

export type AppView = 'HOME' | 'TRADE';

const App: React.FC = () => {
  const [currentView, setCurrentView] = useState<AppView>('HOME');
  const [selectedMarket, setSelectedMarket] = useState<Market | null>(null);

  // Default tokens
  const [payToken, setPayToken] = useState(TOKENS[0]); // ETH
  const [receiveToken, setReceiveToken] = useState(TOKENS[1]); // USDC

  const navigateToTrade = (baseSymbol: string, quoteSymbol: string) => {
    const b = TOKENS.find(t => t.symbol === baseSymbol);
    const q = TOKENS.find(t => t.symbol === quoteSymbol);
    if (b && q) {
      setPayToken(b);
      setReceiveToken(q);
      setCurrentView('TRADE');
    }
  };

  const navigateToHome = () => setCurrentView('HOME');

  return (
    <div className="min-h-screen pb-10 bg-peer-bg text-white font-sans selection:bg-peer-pink selection:text-white overflow-x-hidden">
      {/* Dynamic Background Elements */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden opacity-20 z-0">
        <div className="absolute top-20 left-10 w-20 h-20 bg-peer-pink rounded-xl rotate-12 animate-pulse"></div>
        <div className="absolute bottom-40 right-20 w-32 h-32 bg-peer-cyan rounded-3xl -rotate-12 animate-bounce"></div>
        <div className="absolute top-1/2 left-1/4 w-12 h-12 bg-peer-lime rounded-lg rotate-45"></div>
      </div>

      <Header onLogoClick={navigateToHome} />
      
      <div className="relative z-10">
        {currentView === 'HOME' ? (
          <LandingPage 
            onLaunchApp={() => setCurrentView('TRADE')} 
            onSelectMarket={navigateToTrade}
          />
        ) : (
          <TradingView 
            payToken={payToken}
            setPayToken={setPayToken}
            receiveToken={receiveToken}
            setReceiveToken={setReceiveToken}
          />
        )}
      </div>

      {/* Footer */}
      <footer className="max-w-7xl mx-auto px-6 py-10 mt-10 border-t-4 border-indigo-900 flex flex-col md:flex-row justify-between items-center gap-6">
        <div className="flex items-center gap-2">
           <div className="w-8 h-8 bg-indigo-800 rounded-lg flex items-center justify-center border border-white/20">🧱</div>
           <span className="font-black text-xl tracking-tighter">PEERDEX</span>
        </div>
        <div className="flex gap-8 text-indigo-400 font-bold text-sm">
           <a href="#" className="hover:text-peer-cyan transition-colors">Twitter</a>
           <a href="#" className="hover:text-peer-cyan transition-colors">Discord</a>
           <a href="#" className="hover:text-peer-cyan transition-colors">Docs</a>
           <a href="#" className="hover:text-peer-cyan transition-colors">Github</a>
        </div>
        <div className="text-indigo-500 text-xs font-bold">
           © 2025 PEERDEX. Build with Blocks.
        </div>
      </footer>
    </div>
  );
};

export default App;
