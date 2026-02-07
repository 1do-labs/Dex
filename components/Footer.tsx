import React from 'react';

const Footer: React.FC = () => {
  return (
    <footer className="max-w-7xl mx-auto px-6 py-10 mt-10 border-t-4 border-indigo-900 flex flex-col md:flex-row justify-between items-center gap-6 text-white">
      <div className="flex items-center gap-2">
         <div className="w-8 h-8 bg-indigo-800 rounded-lg flex items-center justify-center border border-white/20 overflow-hidden">
            <img src="/icon.svg" alt="PeerDex logo" className="w-full h-full object-contain" />
         </div>
         <span className="font-black text-xl tracking-tighter">PEERDEX</span>
      </div>
      <div className="flex gap-8 text-indigo-400 font-bold text-sm">
         <a href="https://x.com/moss_dapp" className="hover:text-peer-cyan transition-colors">X</a>
         <a href="https://store.mossdapp.com" className="hover:text-peer-cyan transition-colors">Store</a>
         <a href="https://docs.mossdapp.com" className="hover:text-peer-cyan transition-colors">Docs</a>
         <a href="https://github.com/mossdapp" className="hover:text-peer-cyan transition-colors">Github</a>
      </div>
      <div className="text-indigo-500 text-xs font-bold">
         © 2026 PEERDEX. STACK YOUR ORDERS.
      </div>
    </footer>
  );
};

export default Footer;
