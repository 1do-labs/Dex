import React from 'react';
import ConnectWallet from './ConnectWallet';

interface HeaderProps {
  onLogoClick?: () => void;
}

const Header: React.FC<HeaderProps> = ({ onLogoClick }) => {
  return (
    <header className="sticky top-0 z-[60] bg-peer-bg/90 backdrop-blur-md border-b-4 border-indigo-900 p-3 sm:p-4">
      <div className="max-w-7xl mx-auto flex justify-between items-center gap-2">
        {/* Logo Section */}
        <div 
          className="flex items-center gap-2 sm:gap-3 cursor-pointer group shrink-0"
          onClick={onLogoClick}
        >
          <div className="w-8 h-8 sm:w-12 sm:h-12 bg-indigo-800 rounded-lg sm:rounded-xl relative overflow-hidden border-2 border-white/20 shadow-lg group-hover:scale-110 group-hover:rotate-6 transition-transform">
             <div className="absolute top-0 left-1/3 w-1/3 h-1/3 bg-peer-pink"></div>
             <div className="absolute top-1/3 left-0 w-1/3 h-1/3 bg-purple-600"></div>
             <div className="absolute top-1/3 left-1/3 w-1/3 h-1/3 bg-blue-500"></div>
             <div className="absolute top-1/3 right-0 w-1/3 h-1/3 bg-peer-lime"></div>
             <div className="absolute bottom-0 left-1/3 w-1/3 h-1/3 bg-peer-cyan"></div>
             <div className="absolute bottom-0 right-0 w-1/3 h-1/3 bg-white"></div>
          </div>
          <h1 className="text-xl sm:text-3xl font-black text-white tracking-wider drop-shadow-[0_2px_0_rgba(0,0,0,0.5)] group-hover:text-peer-cyan transition-colors">
            PEER<span className="text-peer-cyan group-hover:text-white">DEX</span>
          </h1>
        </div>

        {/* Actions */}
        <div className="flex gap-1.5 sm:gap-3 items-center">
          <ConnectWallet />
        </div>
      </div>
    </header>
  );
};

export default Header;
