"use client";

import React, { useEffect, useState } from 'react';
import { ConnectButton } from '@rainbow-me/rainbowkit';
import { useAccount, usePublicClient } from 'wagmi';
import { encodeAbiParameters, encodeFunctionData, getAddress, isAddress } from 'viem';
import { MOSS_CONFIG } from '../mossConfig';

const EXPLORER_BASE =
  MOSS_CONFIG.CHAIN_ID === 11155111
    ? 'https://sepolia.etherscan.io'
    : MOSS_CONFIG.CHAIN_ID === 1
      ? 'https://etherscan.io'
      : null;

const FACTORY_ABI = [
  {
    type: 'function',
    name: 'getAddress',
    stateMutability: 'view',
    inputs: [
      { name: 'owners', type: 'bytes[]' },
      { name: 'registry', type: 'address' },
      { name: 'nonce', type: 'uint256' },
    ],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'createAccount',
    stateMutability: 'payable',
    inputs: [
      { name: 'owners', type: 'bytes[]' },
      { name: 'registry', type: 'address' },
      { name: 'nonce', type: 'uint256' },
    ],
    outputs: [{ name: '', type: 'address' }],
  },
] as const;

export default function ConnectWallet({ className }: { className?: string }) {
  const { connector, address, chainId } = useAccount();
  const publicClient = usePublicClient();
  const [mounted, setMounted] = useState(false);
  const [owner, setOwner] = useState<string | null>(null);
  const [scwExists, setScwExists] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [createTxHash, setCreateTxHash] = useState<`0x${string}` | null>(null);
  useEffect(() => { setMounted(true); }, []);

  const isMoss = connector?.id === 'moss-scw';
  const wrongNetwork = !!chainId && chainId !== MOSS_CONFIG.CHAIN_ID;

  useEffect(() => {
    let cancelled = false;
    async function loadOwner() {
      const fallback = address && isAddress(address) ? getAddress(address) : null;
      try {
        const eth = typeof window !== 'undefined' ? (window as any).ethereum : undefined;
        if (!eth) {
          if (!cancelled) setOwner(fallback);
          return;
        }
        const acc = (await eth.request({ method: 'eth_accounts' })) as string[];
        const nextOwner = acc?.[0] ? getAddress(acc[0]) : fallback;
        if (!cancelled) setOwner(nextOwner || null);
      } catch {
        if (!cancelled) setOwner(fallback);
      }
    }
    loadOwner();
    return () => { cancelled = true; };
  }, [address, connector]);

  useEffect(() => {
    let cancelled = false;
    async function probe() {
      setScwExists(null);
      if (!mounted || !isMoss || !owner || wrongNetwork || !publicClient) return;
      const ownersBytes = [
        encodeAbiParameters([{ type: 'address' }], [owner]),
      ];
      for (let n = 0; n <= 3; n++) {
        const addr = await publicClient.readContract({
          address: MOSS_CONFIG.CONTRACTS.factory,
          abi: FACTORY_ABI,
          functionName: 'getAddress',
          args: [ownersBytes, MOSS_CONFIG.CONTRACTS.registry, BigInt(n)],
        });
        const code = await publicClient.getBytecode({ address: addr });
        if (cancelled) return;
        if (code && code !== '0x') {
          setScwExists(true);
          return;
        }
        if (n === 0) setScwExists(false);
      }
    }
    probe();
    return () => { cancelled = true; };
  }, [mounted, isMoss, owner, wrongNetwork, publicClient]);

  const onCreate = async () => {
    if (!mounted || !owner || busy || wrongNetwork || !publicClient) return;
    setBusy(true);
    setCreateTxHash(null);
    try {
      const ownersBytes = [
        encodeAbiParameters([{ type: 'address' }], [owner]),
      ];
      const data = encodeFunctionData({
        abi: FACTORY_ABI,
        functionName: 'createAccount',
        args: [ownersBytes, MOSS_CONFIG.CONTRACTS.registry, 0n],
      });
      const eth = typeof window !== 'undefined' ? (window as any).ethereum : undefined;
      if (!eth) throw new Error('No wallet found');
      const txHash = (await eth.request({
        method: 'eth_sendTransaction',
        params: [
          {
            from: owner,
            to: MOSS_CONFIG.CONTRACTS.factory,
            data,
            gas: '0x100000',
          },
        ],
      })) as `0x${string}`;
      await publicClient.waitForTransactionReceipt({ hash: txHash });
      setCreateTxHash(txHash);

      const addr = await publicClient.readContract({
        address: MOSS_CONFIG.CONTRACTS.factory,
        abi: FACTORY_ABI,
        functionName: 'getAddress',
        args: [ownersBytes, MOSS_CONFIG.CONTRACTS.registry, 0n],
      });
      const code = await publicClient.getBytecode({ address: addr });
      setScwExists(!!code && code !== '0x');
    } catch {
      // keep silent; UI stays available
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={className}>
      <div className="flex flex-col items-start gap-2">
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
        {createTxHash && EXPLORER_BASE ? (
          <button
            type="button"
            onClick={() => window.open(`${EXPLORER_BASE}/tx/${createTxHash}`, '_blank', 'noopener,noreferrer')}
            className="rounded-full bg-white px-3 py-1 text-[10px] font-black uppercase tracking-widest text-indigo-900 hover:bg-indigo-100"
          >
            View
          </button>
        ) : null}
      </div>
    </div>
  );
}
