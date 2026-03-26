import React from 'react';
import Link from 'next/link';
import Card from '../components/Card';

const steps = [
  {
    step: '01',
    title: 'Connect To Moss Wallet',
    description: 'Use the EOA account you already have to connect to your Moss wallet. The EOA acts as the owner and signer.',
  },
  {
    step: '02',
    title: 'Create Moss Wallet',
    description: 'If you see Create Moss Wallet, deploy it first. PeerDex uses the Moss wallet address, not the EOA address.',
  },
  {
    step: '03',
    title: 'Install PeerDex',
    description: 'Open Moss Store and install PeerDex to that Moss wallet, then enable it in Settings. Without it, PeerDex actions stay blocked.',
  },
  {
    step: '04',
    title: 'Place Your First Order',
    description: 'Start with WETH/USDC, set side, amount, price, and expiry, then sign. Posting is off-chain and gas-free.',
  },
] as const;

const notes = [
  'Your EOA connects and signs, but PeerDex runs through your Moss wallet.',
  'Best first market: WETH/USDC.',
  'If PeerDex says Create Moss Wallet or Install in Store, setup is not complete.',
] as const;

const entryLinkClass = 'relative font-black rounded-2xl transition-all active:translate-y-1 active:border-b-0 focus:outline-none flex items-center justify-center gap-2 text-base md:text-lg px-6 md:px-8 py-4 bg-peer-cyan border-b-4 border-cyan-700 text-indigo-900 hover:bg-cyan-400';
const secondaryLinkClass = 'relative font-black rounded-2xl transition-all active:translate-y-1 active:border-b-0 focus:outline-none flex items-center justify-center gap-2 text-base md:text-lg px-6 md:px-8 py-4 bg-indigo-800/50 border-b-4 border-indigo-700 text-white hover:bg-indigo-700/80';

const LearnMorePage: React.FC = () => {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-8 md:pt-20 pb-12 md:pb-20 space-y-8 md:space-y-10">
      <section className="grid grid-cols-1 xl:grid-cols-[1.05fr_0.95fr] gap-6 md:gap-8 items-stretch">
        <div className="space-y-5">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border-2 border-peer-cyan/60 bg-cyan-950/30 text-peer-cyan font-black text-xs md:text-sm uppercase tracking-[0.2em]">
            User Guide
          </div>
          <h1 className="text-4xl sm:text-5xl md:text-7xl font-black leading-tight tracking-tighter text-white">
            PEERDEX
            <br />
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-peer-cyan via-white to-peer-lime">FIRST ORDER WITH A MOSS WALLET</span>
          </h1>
          <p className="text-base md:text-xl text-indigo-200 font-bold max-w-2xl leading-relaxed">
            If you have only used a normal EOA before, start here.
          </p>
          <div className="flex flex-col sm:flex-row gap-4">
            <Link href="/trade/WETH-USDC" className={entryLinkClass}>
              START WITH WETH/USDC
            </Link>
            <a
              href="https://store.mossdapp.com"
              target="_blank"
              rel="noreferrer"
              className={secondaryLinkClass}
            >
              MOSS STORE
            </a>
          </div>
        </div>

        <Card className="border-peer-cyan/40 bg-gradient-to-br from-cyan-950/40 via-indigo-900/60 to-indigo-950/80">
          <div className="h-full flex flex-col gap-4 p-5">
            <div className="text-[11px] font-black uppercase tracking-[0.3em] text-peer-cyan">Before You Start</div>
            {notes.map((item) => (
              <div key={item} className="rounded-2xl border-2 border-indigo-800 bg-indigo-950/60 p-4 text-sm md:text-base font-bold text-indigo-100 leading-relaxed">
                {item}
              </div>
            ))}
          </div>
        </Card>
      </section>

      <section className="space-y-5">
        <div className="space-y-2">
          <div className="text-peer-cyan font-black text-xs md:text-sm uppercase tracking-[0.25em]">Flow</div>
          <h2 className="text-2xl md:text-4xl font-black tracking-tight text-white">First order in 4 steps</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 md:gap-6">
          {steps.map((item) => (
            <Card key={item.step} className="border-indigo-800 bg-indigo-900/30">
              <div className="h-full flex flex-col gap-4 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-4xl font-black text-peer-cyan/80">{item.step}</span>
                  <span className="px-3 py-1 rounded-full bg-indigo-950/70 border-2 border-indigo-700 text-[10px] font-black uppercase tracking-[0.25em] text-indigo-300">
                    Flow
                  </span>
                </div>
                <div className="space-y-2">
                  <h3 className="text-xl md:text-2xl font-black text-white">{item.title}</h3>
                  <p className="text-sm md:text-base font-bold text-indigo-200 leading-relaxed">{item.description}</p>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </section>

      <Card className="border-peer-lime/50 bg-gradient-to-r from-green-950/30 via-indigo-900/70 to-cyan-950/30">
        <div className="p-5 text-sm md:text-base font-bold text-indigo-100 leading-relaxed">
          The EOA is your owner wallet. PeerDex features are unlocked only after the linked Moss wallet is created and has PeerDex installed.
        </div>
      </Card>
    </div>
  );
};

export default LearnMorePage;
