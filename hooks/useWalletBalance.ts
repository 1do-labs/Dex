import { useEffect, useState } from 'react';
import {
  decodeFunctionResult,
  encodeFunctionData,
  erc20Abi,
  getAddress,
  type Address,
  type Hex,
} from 'viem';
import type { PublicClient } from 'viem';
import type { Eip1193Provider } from '../runtime';
import { ZERO_ADDRESS } from '../lib/peerdexOrder';

type BalanceData = {
  value: bigint;
  decimals: number;
};

type BalanceConnector = {
  getProvider?: () => Promise<unknown>;
};

type ReadablePublicClient = Pick<PublicClient, 'getBalance' | 'readContract'>;

type UseWalletBalanceParams = {
  account?: string;
  tokenAddress?: string;
  decimals?: number;
  connector?: BalanceConnector | null;
  publicClient?: ReadablePublicClient | null;
  refreshMs?: number;
  enabled?: boolean;
};

const readNativeBalance = async (params: {
  account: Address;
  provider?: Eip1193Provider | null;
  publicClient?: ReadablePublicClient | null;
}) => {
  if (params.provider?.request) {
    try {
      const result = await params.provider.request({
        method: 'eth_getBalance',
        params: [params.account, 'latest'],
      });
      if (typeof result === 'string') {
        return BigInt(result);
      }
    } catch {
      // Fall through to the public client fallback.
    }
  }

  if (!params.publicClient) {
    return null;
  }

  try {
    return await params.publicClient.getBalance({ address: params.account });
  } catch {
    return null;
  }
};

const readTokenValue = async (
  tokenAddress: Address,
  functionName: 'balanceOf' | 'decimals',
  args: readonly unknown[],
  provider?: Eip1193Provider | null,
  publicClient?: ReadablePublicClient | null,
) => {
  if (provider?.request) {
    try {
      const data = encodeFunctionData({
        abi: erc20Abi,
        functionName,
        args: args as never,
      });
      const result = await provider.request({
        method: 'eth_call',
        params: [{ to: tokenAddress, data }, 'latest'],
      });
      if (typeof result === 'string') {
        return decodeFunctionResult({
          abi: erc20Abi,
          functionName,
          data: result as Hex,
        });
      }
    } catch {
      // Fall through to the public client fallback.
    }
  }

  if (!publicClient) {
    return null;
  }

  try {
    return (await (publicClient as any).readContract({
      address: tokenAddress,
      abi: erc20Abi,
      functionName,
      args,
    })) as bigint | number;
  } catch {
    return null;
  }
};

export function useWalletBalance(params: UseWalletBalanceParams) {
  const [data, setData] = useState<BalanceData | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const refresh = async () => {
      if (!params.enabled || !params.account) {
        if (!cancelled) {
          setData(null);
        }
        return;
      }

      const provider = (await params.connector?.getProvider?.().catch(() => undefined)) as
        | Eip1193Provider
        | undefined;
      const account = getAddress(params.account);

      if (!params.tokenAddress || getAddress(params.tokenAddress) === ZERO_ADDRESS) {
        const balance = await readNativeBalance({
          account,
          provider,
          publicClient: params.publicClient,
        });
        if (!cancelled) {
          setData(balance === null ? null : { value: balance, decimals: 18 });
        }
        return;
      }

      const tokenAddress = getAddress(params.tokenAddress);
      const [balanceResult, decimalsResult] = await Promise.all([
        readTokenValue(tokenAddress, 'balanceOf', [account], provider, params.publicClient),
        params.decimals !== undefined
          ? Promise.resolve(params.decimals)
          : readTokenValue(tokenAddress, 'decimals', [], provider, params.publicClient),
      ]);

      if (!cancelled) {
        if (balanceResult === null || decimalsResult === null) {
          setData(null);
        } else {
          setData({
            value: BigInt(balanceResult),
            decimals: Number(decimalsResult),
          });
        }
      }
    };

    void refresh();
    const intervalId = window.setInterval(() => {
      void refresh();
    }, params.refreshMs ?? 15000);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [
    params.account,
    params.tokenAddress,
    params.decimals,
    params.connector,
    params.publicClient,
    params.refreshMs,
    params.enabled,
    refreshKey,
  ]);

  return {
    data,
    refetch: () => setRefreshKey((current) => current + 1),
  };
}
