'use client';

import { useEffect, useMemo, useState } from 'react';
import { useAccount } from 'wagmi';
import { toHex, zeroAddress } from 'viem';
import { MOSS_CONFIG } from '../mossConfig';
import { type Eip1193Provider } from '../runtime';
import { useMossWalletMode } from '../hooks/useMossWalletMode';

type CapabilityState =
  | { kind: 'hidden' }
  | { kind: 'loading' }
  | { kind: 'wrong-network'; message: string }
  | { kind: 'unsupported'; message: string }
  | { kind: 'ready'; message: string }
  | { kind: 'switch-ready'; message: string }
  | { kind: 'moss-active'; message: string }
  | { kind: 'pending'; message: string };

type WalletCapabilities = {
  [chainId: string]: {
    atomic?: {
      status?: string;
    };
  };
};

const DEFAULT_STATE: CapabilityState = { kind: 'hidden' };

const buttonClassName =
  'px-3 py-2 text-xs font-black rounded-xl transition-colors disabled:opacity-60 border-b-4 uppercase tracking-widest';

const toHexChainId = (chainId: number) => `0x${chainId.toString(16)}`;

const getProvider = async (connector: { getProvider?: () => Promise<unknown> } | undefined) => {
  const provider = (await connector?.getProvider?.()) as Eip1193Provider | undefined;
  if (provider?.request) return provider;
  if (typeof window === 'undefined') return undefined;
  return (window as { ethereum?: Eip1193Provider }).ethereum;
};

export default function Activate7702Button() {
  const { address, chainId, connector, isConnected } = useAccount();
  const { delegateAddress, loading: walletModeLoading, mode: walletMode, refresh } = useMossWalletMode();
  const [state, setState] = useState<CapabilityState>(DEFAULT_STATE);
  const [provider, setProvider] = useState<Eip1193Provider | undefined>();

  const isWrongNetwork = !!chainId && chainId !== MOSS_CONFIG.CHAIN_ID;
  const canAttemptDelegation =
    Boolean(provider?.request) &&
    Boolean(address) &&
    Boolean(chainId) &&
    !isWrongNetwork &&
    (walletMode === 'other_7702' || walletMode === 'eoa');

  useEffect(() => {
    let cancelled = false;

    async function loadProvider() {
      const nextProvider = await getProvider(connector);
      if (!cancelled) {
        setProvider(nextProvider);
      }
    }

    loadProvider();
    return () => {
      cancelled = true;
    };
  }, [connector]);

  useEffect(() => {
    let cancelled = false;
    const pretty = (value?: string | null) => {
      if (!value) return 'unknown';
      return `${value.slice(0, 6)}…${value.slice(-4)}`;
    };

    async function loadCapabilities() {
      if (!isConnected || !address) {
        if (!cancelled) setState(DEFAULT_STATE);
        return;
      }

      if (walletModeLoading) {
        if (!cancelled) setState({ kind: 'loading' });
        return;
      }

      if (walletMode === 'moss_7702') {
        if (!cancelled) {
          setState({
            kind: 'moss-active',
            message: 'This account is already delegated to the Moss ERC-7702 runtime.',
          });
        }
        return;
      }

      if (walletMode === 'other_7702') {
        if (!cancelled) {
          setState({
            kind: 'switch-ready',
            message: `This account is delegated to ${pretty(delegateAddress)} instead of the Moss runtime ${pretty(
              MOSS_CONFIG.CONTRACTS.moss7702Implementation,
            )}.`,
          });
        }
        return;
      }

      if (isWrongNetwork) {
        if (!cancelled) {
          setState({
            kind: 'wrong-network',
            message: `ERC-7702 activation is only enabled on chain ${MOSS_CONFIG.CHAIN_ID}.`,
          });
        }
        return;
      }

      if (!provider?.request) {
        if (!cancelled) {
          setState({
            kind: 'unsupported',
            message: 'No EIP-1193 wallet provider is available for ERC-7702 activation.',
          });
        }
        return;
      }

      if (!cancelled) setState({ kind: 'loading' });

      try {
        const chainHex = toHexChainId(chainId ?? MOSS_CONFIG.CHAIN_ID);
        const result = (await provider.request({
          method: 'wallet_getCapabilities',
          params: [address, [chainHex]],
        })) as WalletCapabilities;
        const atomicStatus = result?.[chainHex]?.atomic?.status;

        if (!atomicStatus) {
          if (!cancelled) {
            setState({
              kind: 'unsupported',
              message: provider.isMetaMask
                ? 'MetaMask did not report atomic batch support for this account.'
                : 'This wallet does not report ERC-7702 activation support.',
            });
          }
          return;
        }

        if (!cancelled) {
          if (atomicStatus === 'ready' || atomicStatus === 'supported') {
            setState({
              kind: 'ready',
              message: 'This wallet can delegate the current address to the Moss ERC-7702 runtime.',
            });
            return;
          }

          setState({
            kind: 'unsupported',
            message: `Unsupported ERC-7702 capability status: ${atomicStatus}.`,
          });
        }
      } catch (error) {
        if (!cancelled) {
          setState({
            kind: 'unsupported',
            message:
              error instanceof Error
                ? error.message
                : 'The connected wallet rejected or does not implement ERC-7702 capability checks.',
          });
        }
      }
    }

    loadCapabilities();
    return () => {
      cancelled = true;
    };
  }, [address, chainId, delegateAddress, isConnected, isWrongNetwork, provider, walletMode, walletModeLoading]);

  const title = useMemo(() => {
    switch (state.kind) {
      case 'ready':
      case 'switch-ready':
      case 'moss-active':
      case 'pending':
      case 'unsupported':
      case 'wrong-network':
        return state.message;
      case 'loading':
        return 'Checking wallet ERC-7702 support.';
      default:
        return undefined;
    }
  }, [state]);

  const activate = async () => {
    if (!address || !chainId) {
      setState({
        kind: 'unsupported',
        message: 'Wallet address or chain is not ready yet. Reconnect and try again.',
      });
      return;
    }
    if (!provider?.request) {
      setState({
        kind: 'unsupported',
        message: 'Wallet provider is unavailable. Refresh the page and reconnect MetaMask.',
      });
      return;
    }
    if (state.kind !== 'ready' && state.kind !== 'switch-ready' && !(state.kind === 'unsupported' && canAttemptDelegation)) {
      return;
    }

    const runtime = MOSS_CONFIG.CONTRACTS.moss7702Implementation;
    if (!runtime || runtime === zeroAddress) {
      setState({
        kind: 'unsupported',
        message: 'Moss 7702 runtime is not configured in the frontend environment.',
      });
      return;
    }

    setState({
      kind: 'pending',
      message: 'Waiting for the wallet to sign and submit the Moss ERC-7702 delegation transaction.',
    });

    try {
      const authorizationNonceHex = (await provider.request({
        method: 'eth_getTransactionCount',
        params: [address, 'pending'],
      })) as string;
      const authorizationNonce = BigInt(authorizationNonceHex);

      const txHash = (await provider.request({
        method: 'eth_sendTransaction',
        params: [
          {
            from: address,
            to: zeroAddress,
            data: '0x',
            type: '0x4',
            authorizationList: [
              {
                address: runtime,
                chainId: toHex(chainId),
                nonce: toHex(authorizationNonce + 1n),
              },
            ],
          },
        ],
      })) as string;

      if (!txHash) {
        throw new Error('Missing transaction hash from wallet.');
      }

      setState({
        kind: 'pending',
        message: 'Delegation transaction submitted. Refreshing wallet runtime status.',
      });

      setTimeout(() => {
        refresh();
      }, 2500);
    } catch (error) {
      setState({
        kind: 'unsupported',
        message:
          error instanceof Error
            ? error.message
            : 'The wallet rejected the Moss ERC-7702 delegation transaction.',
      });
    }
  };

  if (state.kind === 'hidden') {
    return null;
  }

  if (state.kind === 'loading') {
    return (
      <button
        type="button"
        disabled
        title={title}
        className={`${buttonClassName} bg-indigo-800 text-indigo-200 border-indigo-950`}
      >
        Checking 7702...
      </button>
    );
  }

  if (state.kind === 'wrong-network') {
    return (
      <button
        type="button"
        disabled
        title={title}
        className={`${buttonClassName} bg-indigo-800 text-indigo-200 border-indigo-950`}
      >
        7702 On Sepolia
      </button>
    );
  }

  if (state.kind === 'unsupported') {
    if (isConnected && !isWrongNetwork && walletMode !== 'moss_7702') {
      return (
        <button
          type="button"
          onClick={activate}
          title={title}
          className={`${buttonClassName} bg-[#fff6df] text-[#9c6b0b] border-[#e9b44c] hover:opacity-90`}
        >
          Try Moss 7702
        </button>
      );
    }

    return (
      <button
        type="button"
        disabled
        title={title}
        className={`${buttonClassName} bg-indigo-800 text-indigo-200 border-indigo-950`}
      >
        7702 Unavailable
      </button>
    );
  }

  if (state.kind === 'moss-active') {
    return (
      <button
        type="button"
        disabled
        title={title}
        className={`${buttonClassName} bg-[#fde8f0] text-[#a65b78] border-[#db8fa9]`}
      >
        Moss 7702
      </button>
    );
  }

  if (state.kind === 'pending') {
    return (
      <button
        type="button"
        disabled
        title={title}
        className={`${buttonClassName} bg-[#db8fa9] text-white border-[#b46b88]`}
      >
        Activating 7702...
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={activate}
      disabled={!canAttemptDelegation}
      title={title}
      className={`${buttonClassName} bg-peer-cyan text-indigo-900 border-cyan-700 hover:opacity-90`}
    >
      {state.kind === 'switch-ready' ? 'Switch To Moss 7702' : 'Enable Moss 7702'}
    </button>
  );
}
