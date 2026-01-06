"use client";

import React, { useEffect, useMemo, useState } from 'react';
import { ConnectButton } from '@rainbow-me/rainbowkit';
import { useAccount } from 'wagmi';
import { MossAccountOSSDK } from '@mossdapp/sdk';
import { MOSS_CONFIG } from '../mossConfig';

export default function ConnectWallet({ className }: { className?: string }) {
  const { connector, chainId } = useAccount();
  const [owner, setOwner] = useState<string | null>(null);
  const [scwExists, setScwExists] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const isMoss = connector?.id === 'moss-scw';
  const wrongNetwork = !!chainId && chainId !== MOSS_CONFIG.CHAIN_ID;
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  // Read EOA owner from the injected provider directly to avoid SCW masking
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const eth = (typeof window !== 'undefined' ? (window as any).ethereum : undefined);
        if (!eth) return setOwner(null);
        const acc = (await eth.request({ method: 'eth_accounts' })) as string[];
        if (!cancelled) setOwner(acc?.[0] ?? null);
      } catch {
        if (!cancelled) setOwner(null);
      }
    }
    load();
    // also refresh when connector changes
    return () => { cancelled = true; };
  }, [connector]);

  const sdk = useMemo(() => new MossAccountOSSDK({
    rpcUrl: MOSS_CONFIG.RPC_URL,
    chainId: MOSS_CONFIG.CHAIN_ID,
    contracts: MOSS_CONFIG.CONTRACTS,
    provider: typeof window !== 'undefined' ? (window as any).ethereum : undefined,
  }), []);

  // Probe SCW existence only when connected to Moss and on the right network
  useEffect(() => {
    let cancelled = false;
    async function probe() {
      setScwExists(null);
      if (!isMoss || !owner || wrongNetwork) return;
      try {
        // compute deterministic address (nonce 0 .. 3) and check code
        for (let n = 0; n <= 3; n++) {
          const addr = await (sdk as any).computeSmartWalletAddress?.(owner, n) ?? await sdk.getSmartWalletAddress(owner);
          const ok = await sdk.checkSmartWalletExists(addr);
          if (cancelled) return;
          if (ok) { setScwExists(true); return; }
          if (n === 0) setScwExists(false);
        }
      } catch { if (!cancelled) setScwExists(false); }
    }
    probe();
    return () => { cancelled = true; };
  }, [isMoss, owner, wrongNetwork, sdk]);

  const onCreate = async () => {
    if (!owner || busy || wrongNetwork) return;
    setBusy(true);
    try {
      const txHash = await sdk.createSmartWallet(owner);
      // Wait for confirmation
      await sdk.waitForTransaction(txHash);
      // Recheck code
      const addr = await sdk.getSmartWalletAddress(owner);
      const ok = await sdk.checkSmartWalletExists(addr);
      setScwExists(!!ok);
    } catch {
      // keep silent; UI stays available
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={className}>
      <div className="flex items-center gap-2">
        {mounted && isMoss && scwExists === false && !wrongNetwork ? (
          <button
            onClick={onCreate}
            disabled={busy}
            className="px-4 py-2 text-sm font-semibold text-white rounded-full bg-peer-pink hover:opacity-90 transition-colors disabled:opacity-60"
            title="Create your Moss wallet"
          >
            {busy ? 'Creating…' : 'Create Moss Wallet'}
          </button>
        ) : null}
        <ConnectButton
          chainStatus={{ smallScreen: 'icon', largeScreen: 'full' }}
          accountStatus={{ smallScreen: 'avatar', largeScreen: 'full' }}
          showBalance={{ smallScreen: false, largeScreen: true }}
        />
      </div>
    </div>
  );
}
