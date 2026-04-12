'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import Card from '../components/Card';
import TokenIcon from '../components/TokenIcon';
import { ALL_MARKET_PAIRS, POPULAR_PAIRS, TOKENS, type MarketPair } from '../constants';
import { buildTradeHref, resolveTokenRef } from '../lib/marketRoute';

const primaryLinkClass = 'relative font-black rounded-2xl transition-all active:translate-y-1 active:border-b-0 focus:outline-none flex items-center justify-center gap-2 text-xl md:text-2xl px-8 md:px-12 py-4 md:py-6 bg-peer-cyan border-b-4 border-cyan-700 text-indigo-900 hover:bg-cyan-400';
const secondaryLinkClass = 'relative font-black rounded-2xl transition-all active:translate-y-1 active:border-b-0 focus:outline-none flex items-center justify-center gap-2 text-xl md:text-2xl px-8 md:px-12 py-4 md:py-6 bg-indigo-800/50 border-b-4 border-indigo-700 text-white hover:bg-indigo-700/80';


const normalizeSearchTokens = (query: string) =>
  query
    .trim()
    .toUpperCase()
    .split(/[\s,/:-]+/)
    .map((part) => part.trim())
    .filter(Boolean);

const matchesAsset = (pair: MarketPair, query: string) => {
  const normalized = query.trim().toUpperCase();
  if (!normalized) return true;
  const pairTokens = [pair.base, pair.quote]
    .map((symbol) => TOKENS.find((token) => token.symbol === symbol))
    .filter(Boolean);
  return pairTokens.some((token) => {
    const symbol = token!.symbol.toUpperCase();
    const name = token!.name.toUpperCase();
    const address = token!.address?.toUpperCase() || '';
    return symbol.includes(normalized) || name.includes(normalized) || address.includes(normalized);
  });
};

const filterMarketPairs = (query: string) => {
  const normalized = query.trim();
  if (!normalized) return ALL_MARKET_PAIRS;
  const tokens = normalizeSearchTokens(normalized);
  if (tokens.length >= 2) {
    const resolvedTokens = tokens.slice(0, 2).map((token) => resolveTokenRef(token));
    if (resolvedTokens.every(Boolean)) {
      const wanted = resolvedTokens.map((token) => token!.symbol);
      return ALL_MARKET_PAIRS.filter((pair) => wanted.every((token) => [pair.base, pair.quote].includes(token)));
    }
    return ALL_MARKET_PAIRS.filter((pair) => {
      const symbols = [pair.base, pair.quote];
      return tokens.slice(0, 2).every((token) => symbols.includes(token));
    });
  }
  return ALL_MARKET_PAIRS.filter((pair) => matchesAsset(pair, normalized));
};

const LandingPage: React.FC = () => {
  const [marketQuery, setMarketQuery] = useState('');

  const filteredPairs = useMemo(() => filterMarketPairs(marketQuery), [marketQuery]);
  const featuredPairs = marketQuery.trim() ? filteredPairs.slice(0, 6) : POPULAR_PAIRS.slice(0, 4);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-8 md:pt-24 space-y-16 md:space-y-24">
      
      {/* HERO SECTION */}
      <section className="flex flex-col lg:flex-row items-center gap-10 md:gap-16">
        <div className="flex-1 text-center lg:text-left space-y-6 md:space-y-8 order-2 lg:order-1">
          <div className="inline-block px-4 py-1.5 bg-indigo-900/50 border-2 border-indigo-700 rounded-full text-peer-cyan font-black text-xs md:text-sm uppercase tracking-widest animate-fade-in">
             ✨ Intent Trading, Moss 7702 Settlement
          </div>
          <h1 className="text-4xl sm:text-6xl md:text-8xl font-black leading-tight tracking-tighter text-white drop-shadow-2xl">
            SIGN FAST. <br className="hidden sm:block"/>
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-peer-pink via-peer-cyan to-peer-lime">SETTLE YOUR WAY.</span>
          </h1>
          <p className="text-base md:text-xl text-indigo-200 font-bold max-w-xl mx-auto lg:mx-0 opacity-80 leading-relaxed px-4 sm:px-0">
            PeerDex is an intent-based exchange: makers sign EIP-712 intents off-chain with zero gas, and buyers settle them on-chain through their own 7702-activated wallet.
          </p>
          <div className="flex flex-col sm:flex-row items-center gap-4 justify-center lg:justify-start">
            <Link href={buildTradeHref(TOKENS.find((token) => token.symbol === 'WETH') || TOKENS[0], TOKENS.find((token) => token.symbol === 'USDC') || TOKENS[1])} className={`w-full sm:w-auto ${primaryLinkClass}`}>
              LAUNCH APP 🚀
            </Link>
            <Link href="/user-guide" className={`w-full sm:w-auto ${secondaryLinkClass}`}>
              USER GUIDE
            </Link>
          </div>
          <div className="flex items-center gap-4 justify-center lg:justify-start pt-4">
             <div className="flex -space-x-3">
               {['M', 'O', 'S', 'S'].map((letter, index) => (
                 <div key={`${letter}-${index}`} className="w-8 h-8 md:w-10 md:h-10 rounded-full border-2 md:border-4 border-peer-bg bg-indigo-700 flex items-center justify-center font-black text-[10px] md:text-xs">
                   {letter}
                 </div>
               ))}
             </div>
             <span className="text-indigo-400 font-bold text-xs md:text-sm">Powered by MossDapp</span>
          </div>
        </div>

        <div className="flex-1 relative order-1 lg:order-2 w-full max-w-[300px] sm:max-w-[400px] lg:max-w-none">
           {/* Abstract Block Visual */}
           <div className="relative w-full aspect-square max-w-[500px] mx-auto scale-75 sm:scale-100">
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[120%] h-[120%] bg-peer-cyan/20 blur-[60px] md:blur-[100px] rounded-full"></div>
              
              {/* Animated Floating Blocks */}
              <div className="absolute top-0 right-0 md:top-10 md:right-10 w-24 h-24 md:w-32 md:h-32 bg-peer-pink border-b-4 md:border-b-8 border-pink-900 rounded-xl md:rounded-2xl animate-float shadow-2xl z-30 flex items-center justify-center text-3xl md:text-4xl">💰</div>
              <div className="absolute bottom-10 left-0 md:bottom-20 md:left-0 w-32 h-32 md:w-40 md:h-40 bg-peer-lime border-b-4 md:border-b-8 border-green-900 rounded-2xl md:rounded-3xl animate-float-delayed shadow-2xl z-20 flex items-center justify-center text-4xl md:text-5xl">📈</div>
              <div className="absolute top-1/4 left-1/4 w-36 h-18 md:w-48 md:h-24 bg-peer-cyan border-b-4 md:border-b-8 border-cyan-900 rounded-lg md:rounded-xl animate-float-slow shadow-2xl z-10 flex items-center justify-center text-xl md:text-3xl font-black text-indigo-900">PEERDEX</div>
              
              {/* The "Orderbook" Stack */}
              <div className="absolute bottom-0 right-1/4 flex flex-col gap-1 md:gap-2">
                 <div className="w-16 md:w-24 h-6 md:h-8 bg-peer-pink/40 border-b-2 md:border-b-4 border-pink-900/50 rounded-md md:rounded-lg"></div>
                 <div className="w-16 md:w-24 h-6 md:h-8 bg-peer-pink/60 border-b-2 md:border-b-4 border-pink-900/70 rounded-md md:rounded-lg translate-x-2"></div>
                 <div className="w-16 md:w-24 h-6 md:h-8 bg-peer-pink border-b-2 md:border-b-4 border-pink-900 rounded-md md:rounded-lg translate-x-4"></div>
              </div>
           </div>
        </div>
      </section>

      {/* MARKET FINDER */}
      <section className="space-y-6 md:space-y-8">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between px-2 sm:px-0">
          <div className="space-y-1 md:space-y-2">
            <h2 className="text-2xl md:text-3xl font-black uppercase tracking-tight">Market Finder</h2>
            <p className="text-indigo-400 font-bold text-xs md:text-sm">Search one asset for all related pairs, or enter two assets like ETH USDC</p>
          </div>
          <div className="w-full md:w-[420px]">
            <div className="flex items-center gap-3 rounded-3xl border-4 border-indigo-800 bg-indigo-900/40 px-4 py-3 shadow-xl">
              <span className="text-indigo-400 text-lg">⌕</span>
              <input
                value={marketQuery}
                onChange={(event) => setMarketQuery(event.target.value)}
                placeholder="Search ETH-USDC or ETH"
                className="w-full bg-transparent text-sm md:text-base font-black text-white placeholder:text-indigo-500 focus:outline-none"
              />
              {marketQuery ? (
                <button
                  type="button"
                  onClick={() => setMarketQuery('')}
                  className="rounded-full bg-indigo-800 px-2 py-1 text-[10px] font-black uppercase tracking-widest text-indigo-200 hover:text-white"
                >
                  Clear
                </button>
              ) : null}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
          {featuredPairs.length > 0 ? featuredPairs.map((pair) => {
            const baseToken = TOKENS.find((token) => token.symbol === pair.base);
            const quoteToken = TOKENS.find((token) => token.symbol === pair.quote);
            return (
              <Link
                key={`${pair.base}-${pair.quote}-finder`}
                href={buildTradeHref(baseToken || TOKENS[0], quoteToken || TOKENS[1])}
                className="hover:scale-[1.02] transition-all cursor-pointer group"
              >
                <Card className="border-indigo-800 p-4 h-full">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-3">
                      <div className="flex items-center gap-2">
                        <div className="flex -space-x-2">
                          <span className="inline-flex h-9 w-9 items-center justify-center rounded-full border-2 border-peer-bg bg-indigo-900 shadow-lg">
                            <TokenIcon logo={baseToken?.icon} label={pair.base} address={baseToken?.address} className="w-5 h-5" />
                          </span>
                          <span className="inline-flex h-9 w-9 items-center justify-center rounded-full border-2 border-peer-bg bg-indigo-800 shadow-lg">
                            <TokenIcon logo={quoteToken?.icon} label={pair.quote} address={quoteToken?.address} className="w-5 h-5" />
                          </span>
                        </div>
                        <span className="font-black text-lg md:text-xl">{pair.base}/{pair.quote}</span>
                      </div>
                      <p className="text-xs md:text-sm font-bold text-indigo-300">Intent market for {pair.base} against {pair.quote}</p>
                    </div>
                    <span className="shrink-0 rounded-xl bg-peer-cyan px-3 py-1 text-[10px] font-black uppercase tracking-widest text-indigo-900">Open</span>
                  </div>
                </Card>
              </Link>
            );
          }) : (
            <div className="sm:col-span-2 lg:col-span-3 rounded-3xl border-4 border-dashed border-indigo-800 bg-indigo-900/20 px-6 py-10 text-center">
              <div className="text-lg font-black text-white">No matching pairs</div>
              <p className="mt-2 text-sm font-bold text-indigo-400">Try a single asset like USDC, or a pair like ETH USDT.</p>
            </div>
          )}
        </div>
      </section>

      {/* TRENDING MARKETS */}
      <section className="space-y-6 md:space-y-8">
        <div className="flex justify-between items-end px-2 sm:px-0">
          <div className="space-y-1 md:space-y-2">
            <h2 className="text-2xl md:text-3xl font-black uppercase tracking-tight">Trending Markets</h2>
            <p className="text-indigo-400 font-bold text-xs md:text-sm">Try the intent flow live</p>
          </div>
          <Link href={buildTradeHref(TOKENS.find((token) => token.symbol === 'WETH') || TOKENS[0], TOKENS.find((token) => token.symbol === 'USDC') || TOKENS[1])} className="text-peer-cyan font-black text-sm hover:underline">View All Markets →</Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6">
           {POPULAR_PAIRS.slice(0, 4).map((pair) => (
             <Link 
               key={`${pair.base}-${pair.quote}`} 
               href={buildTradeHref(TOKENS.find((token) => token.symbol === pair.base) || TOKENS[0], TOKENS.find((token) => token.symbol === pair.quote) || TOKENS[1])}
               className="hover:scale-105 transition-all cursor-pointer group"
             >
               <Card className="border-indigo-800 p-4 h-full">
                 <div className="flex justify-between items-start mb-4">
                    <div className="flex items-center gap-2">
                      <span className="text-xl md:text-2xl">🧱</span>
                      <span className="font-black text-lg md:text-xl">{pair.base}/{pair.quote}</span>
                    </div>
                    <span className="text-peer-lime font-black text-sm">+2.45%</span>
                 </div>
                 <div className="space-y-1">
                   <div className="text-[10px] text-indigo-400 font-black uppercase tracking-widest">Price</div>
                   <div className="text-xl md:text-2xl font-black font-mono">3,452.12</div>
                 </div>
                 <div className="mt-4 md:mt-6 pt-4 border-t-2 border-indigo-900/50 flex justify-between items-center opacity-100 sm:opacity-0 group-hover:opacity-100 transition-opacity">
                    <span className="text-[10px] md:text-xs font-bold text-indigo-400">Vol: 1.2M</span>
                    <span className="bg-peer-cyan text-indigo-900 px-3 py-1 rounded-lg font-black text-xs">TRADE</span>
                 </div>
               </Card>
             </Link>
           ))}
        </div>
      </section>

      {/* FEATURES SECTION */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8 pb-10 md:pb-20">
         <div className="bg-indigo-900/30 p-6 md:p-8 rounded-3xl border-4 border-indigo-800 space-y-3 md:space-y-4">
            <div className="w-12 h-12 md:w-14 md:h-14 bg-peer-pink rounded-xl md:rounded-2xl flex items-center justify-center text-2xl md:text-3xl shadow-lg">🧾</div>
            <h3 className="text-xl md:text-2xl font-black">Signed Intents</h3>
            <p className="text-indigo-300 font-bold text-sm md:text-base leading-relaxed">Makers sign six-field EIP-712 intents off-chain and relay them without paying gas up front.</p>
         </div>
         <div className="bg-indigo-900/30 p-6 md:p-8 rounded-3xl border-4 border-indigo-800 space-y-3 md:space-y-4">
            <div className="w-12 h-12 md:w-14 md:h-14 bg-peer-cyan rounded-xl md:rounded-2xl flex items-center justify-center text-2xl md:text-3xl shadow-lg">⚡</div>
            <h3 className="text-xl md:text-2xl font-black">On-Chain Full Fill</h3>
            <p className="text-indigo-300 font-bold text-sm md:text-base leading-relaxed">Nothing settles when the maker posts an intent. The chain is touched only when a buyer fills it, and current settlement is intentionally full-fill-only.</p>
         </div>
         <div className="bg-indigo-900/30 p-6 md:p-8 rounded-3xl border-4 border-indigo-800 space-y-3 md:space-y-4">
            <div className="w-12 h-12 md:w-14 md:h-14 bg-peer-lime rounded-xl md:rounded-2xl flex items-center justify-center text-2xl md:text-3xl shadow-lg">💧</div>
            <h3 className="text-xl md:text-2xl font-black">7702 Self-Custody</h3>
            <p className="text-indigo-300 font-bold text-sm md:text-base leading-relaxed">PeerDex is not an AMM pool. Assets stay in wallets and move only during runtime execution against a signed intent.</p>
         </div>
      </section>

    </div>
  );
};

export default LandingPage;
