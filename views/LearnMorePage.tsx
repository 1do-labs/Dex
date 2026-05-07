import React from 'react';
import Link from 'next/link';
import Card from '../components/Card';
import { TOKENS } from '../constants';
import { buildTradeHref } from '../lib/marketRoute';
import { STORE_BASE_URL } from '../lib/runtime-registry';

const steps = [
  {
    step: '01',
    title: 'Connect Your Trading Wallet',
    description: 'Connect the address you actually want to trade with. In the current model, that connected address is the wallet runtime address itself.',
  },
  {
    step: '02',
    title: 'Activate 1do 7702',
    description: 'PeerDex only works after 1do 7702 runtime is active on that address. If the app says runtime is not active, activate it in 1do first.',
  },
  {
    step: '03',
    title: 'Install And Enable PeerDex',
    description: 'Open 1do Store, allow PeerDex, then enable it in wallet Settings. If either entitlement or app enablement is missing, actions stay blocked.',
  },
  {
    step: '04',
    title: 'Post Or Fill An Intent',
    description: 'Makers sign EIP-712 intents off-chain and relay them. Buyers settle them on-chain through their own 7702-activated wallet. Current matching is full-fill-only, so partial fills are not supported.',
  },
] as const;

const notes = [
  'Connected address = trading wallet. There is no separate in-app factory wallet flow anymore.',
  'Good first markets: ETH/USDC or ETH/USDT. Native ETH settlement now works directly.',
  'PeerDex is an intent-based exchange, not an AMM and not a fully on-chain orderbook.',
  'Posting an order really means signing and relaying an off-chain intent.',
  'Only fills and cancellations are on-chain.',
  'Current PeerDex only supports full fills.',
] as const;

const checkpoints = [
  {
    title: 'What PeerDex Checks',
    body: 'PeerDex is available only when your address already has 7702 runtime code, the registry allows the app, and your wallet has explicitly enabled the app.',
  },
  {
    title: 'What The Intent Is',
    body: 'The maker signs one of three EIP-712 intents: token/token, native/token, or token/native. The maker address itself is the verifying contract, so the intent is bound to that wallet.',
  },
  {
    title: 'What Costs Gas',
    body: 'Posting to the relay is only intent publication and does not cost gas. Gas is paid only when someone fills or cancels, because settlement executes on-chain through the user’s own 7702-activated wallet.',
  },
  {
    title: 'What PeerDex Is Not',
    body: 'PeerDex is not a pool-based AMM and not a heavy on-chain orderbook. It keeps price discovery and intent distribution off-chain, then uses runtime execution only for final settlement.',
  },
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
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-peer-cyan via-white to-peer-lime">USER GUIDE FOR 1DO 7702</span>
          </h1>
          <p className="text-base md:text-xl text-indigo-200 font-bold max-w-2xl leading-relaxed">
            This page matches the current app and contract flow: use your own wallet, activate it with 1do 7702, sign intents off-chain, and settle them on-chain only when matched.
          </p>
          <div className="flex flex-col sm:flex-row gap-4">
            <Link href={buildTradeHref(TOKENS.find((token) => token.symbol === 'ETH') || TOKENS[0], TOKENS.find((token) => token.symbol === 'USDC') || TOKENS[1])} className={entryLinkClass}>
              START WITH ETH/USDC
            </Link>
            <a
              href={STORE_BASE_URL}
              target="_blank"
              rel="noreferrer"
              className={secondaryLinkClass}
            >
              1DO STORE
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
          <h2 className="text-2xl md:text-4xl font-black tracking-tight text-white">First intent in 4 steps</h2>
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

      <section className="space-y-5">
        <div className="space-y-2">
          <div className="text-peer-cyan font-black text-xs md:text-sm uppercase tracking-[0.25em]">Current Design</div>
          <h2 className="text-2xl md:text-4xl font-black tracking-tight text-white">How intent settlement works</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-6">
          {checkpoints.map((item) => (
            <Card key={item.title} className="border-indigo-800 bg-indigo-900/30">
              <div className="h-full flex flex-col gap-3 p-4">
                <h3 className="text-xl md:text-2xl font-black text-white">{item.title}</h3>
                <p className="text-sm md:text-base font-bold text-indigo-200 leading-relaxed">{item.body}</p>
              </div>
            </Card>
          ))}
        </div>
      </section>

      <Card className="border-peer-lime/50 bg-gradient-to-r from-green-950/30 via-indigo-900/70 to-cyan-950/30">
        <div className="p-5 text-sm md:text-base font-bold text-indigo-100 leading-relaxed">
          PeerDex now assumes the connected address is the wallet you actually want to trade with. Activate that wallet with 1do 7702 and enable the app before testing the intent flow.
        </div>
      </Card>
    </div>
  );
};

export default LearnMorePage;
