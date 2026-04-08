'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAccount, usePublicClient } from 'wagmi';
import { MOSS_CONFIG } from '../mossConfig';
import {
  getWalletModeDetails,
  readAccountCode,
  type Eip1193Provider,
  type WalletMode,
} from '../runtime';

type UseMossWalletModeResult = {
  mode: WalletMode;
  loading: boolean;
  delegateAddress: `0x${string}` | null;
  isMoss7702: boolean;
  isOther7702: boolean;
  isMossWallet: boolean;
  refresh: () => void;
};

export function useMossWalletMode(): UseMossWalletModeResult {
  const { address, connector, isConnected } = useAccount();
  const publicClient = usePublicClient();
  const [mode, setMode] = useState<WalletMode>('eoa');
  const [delegateAddress, setDelegateAddress] = useState<`0x${string}` | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const refresh = useCallback(() => {
    setRefreshKey((value) => value + 1);
  }, []);

  useEffect(() => {
    if (!isConnected || !address || typeof window === 'undefined') {
      return;
    }

    const handleRefresh = () => {
      setRefreshKey((value) => value + 1);
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        handleRefresh();
      }
    };

    window.addEventListener('focus', handleRefresh);
    window.addEventListener('pageshow', handleRefresh);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('focus', handleRefresh);
      window.removeEventListener('pageshow', handleRefresh);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [address, isConnected]);

  useEffect(() => {
    let cancelled = false;

    async function detectMode() {
      if (!isConnected || !address) {
        if (!cancelled) {
          setMode('eoa');
          setDelegateAddress(null);
          setLoading(false);
        }
        return;
      }

      if (!publicClient && !connector?.getProvider) {
        if (!cancelled) {
          setMode('eoa');
          setDelegateAddress(null);
          setLoading(false);
        }
        return;
      }

      if (!cancelled) setLoading(true);
      try {
        const provider = (await connector?.getProvider?.().catch(() => undefined)) as
          | Eip1193Provider
          | undefined;
        const code = await readAccountCode({
          address,
          publicClient,
          provider,
        });
        const next = getWalletModeDetails(code, MOSS_CONFIG.CONTRACTS.moss7702Implementation);
        if (!cancelled) {
          setMode(next.mode);
          setDelegateAddress(next.delegateAddress);
        }
      } catch {
        if (!cancelled) {
          setMode('eoa');
          setDelegateAddress(null);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    detectMode();
    return () => {
      cancelled = true;
    };
  }, [address, connector, connector?.id, isConnected, publicClient, refreshKey]);

  return useMemo(
    () => ({
      mode,
      loading,
      delegateAddress,
      isMoss7702: mode === 'moss_7702',
      isOther7702: mode === 'other_7702',
      isMossWallet: mode === 'moss_7702',
      refresh,
    }),
    [delegateAddress, loading, mode, refresh],
  );
}
