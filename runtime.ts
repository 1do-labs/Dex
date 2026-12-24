import {
  decodeFunctionResult,
  keccak256,
  encodeFunctionData,
  getAddress,
  type Address,
  type Hex,
  type PublicClient,
} from 'viem';
import deployment from './lib/hegota.json';
import { RUNTIME_CONFIG } from './runtimeConfig';

export type WalletMode = 'onedo_pq' | 'onedo_7702' | 'other_7702' | 'eoa';
export type WalletModeDetails = {
  mode: WalletMode;
  delegateAddress: `0x${string}` | null;
};

export type Eip1193Provider = {
  isMetaMask?: boolean;
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
};

type ReadablePublicClient = {
  getCode: PublicClient['getCode'];
  readContract: (args: any) => Promise<unknown>;
};

export const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000' as const;
const EIP7702_PREFIX = '0xef0100';

export const ACCOUNT_APP_VIEW_ABI = [
  {
    type: 'function',
    name: 'isAppEnabled',
    stateMutability: 'view',
    inputs: [{ name: 'app', type: 'address' }],
    outputs: [{ name: '', type: 'bool' }],
  },
] as const;

export const REGISTRY_APP_VIEW_ABI = [
  {
    type: 'function',
    name: 'isAppAllowed',
    stateMutability: 'view',
    inputs: [{ name: 'logic', type: 'address' }],
    outputs: [{ name: '', type: 'bool' }],
  },
] as const;

export const APP_RUNTIME_ABI = [
  {
    type: 'function',
    name: 'executeRuntimeApp',
    stateMutability: 'payable',
    inputs: [
      { name: 'app', type: 'address' },
      { name: 'data', type: 'bytes' },
    ],
    outputs: [{ name: 'result', type: 'bytes' }],
  },
] as const;

export const ACCOUNT_EXECUTE_ABI = [
  {
    type: 'function',
    name: 'executeWithTokenPull',
    stateMutability: 'payable',
    inputs: [
      { name: 'target', type: 'address' },
      { name: 'data', type: 'bytes' },
      { name: 'asset', type: 'address' },
      { name: 'maxAmount', type: 'uint256' },
    ],
    outputs: [],
  },
] as const;

export const normalizeConfiguredAddress = (value?: string | null): `0x${string}` | null => {
  if (!value || value === ZERO_ADDRESS) return null;
  try {
    return getAddress(value as Address);
  } catch {
    return null;
  }
};

export const get7702DelegateAddress = (code?: Hex | null): `0x${string}` | null => {
  if (!code || code === '0x') return null;
  const normalized = code.toLowerCase();
  if (!normalized.startsWith(EIP7702_PREFIX) || normalized.length !== 48) {
    return null;
  }
  try {
    return getAddress(`0x${normalized.slice(8)}` as Address);
  } catch {
    return null;
  }
};

export const getWalletModeDetails = (
  code?: Hex | null,
  accountImplementation?: string | null,
): WalletModeDetails => {
  const delegate = get7702DelegateAddress(code);
  if (!delegate) {
    return { mode: 'eoa', delegateAddress: null };
  }

  const configured = normalizeConfiguredAddress(accountImplementation);
  if (configured && delegate.toLowerCase() === configured.toLowerCase()) {
    return { mode: 'onedo_7702', delegateAddress: delegate };
  }

  return { mode: 'other_7702', delegateAddress: delegate };
};

export const readAccountCode = async (params: {
  address: Address;
  provider?: Eip1193Provider | null;
  publicClient?: Pick<PublicClient, 'getCode'> | null;
}): Promise<Hex | null> => {
  if (params.provider?.request) {
    try {
      const code = await params.provider.request({
        method: 'eth_getCode',
        params: [params.address, 'latest'],
      });
      if (typeof code === 'string') {
        return code as Hex;
      }
    } catch {
      // Fall through to the public client fallback.
    }
  }

  if (!params.publicClient) {
    return null;
  }

  try {
    return (await params.publicClient.getCode({ address: params.address })) ?? null;
  } catch {
    return null;
  }
};

const readContractWithProvider = async <TAbi extends readonly unknown[]>(params: {
  provider?: Eip1193Provider | null;
  publicClient?: ReadablePublicClient | null;
  address: Address;
  abi: TAbi;
  functionName: string;
  args?: readonly unknown[];
}): Promise<unknown> => {
  if (params.provider?.request) {
    try {
      const data = encodeFunctionData({
        abi: params.abi as any,
        functionName: params.functionName as any,
        args: (params.args || []) as any,
      } as any);
      const result = await params.provider.request({
        method: 'eth_call',
        params: [
          {
            to: params.address,
            data,
          },
          'latest',
        ],
      });
      if (typeof result === 'string') {
        return decodeFunctionResult({
          abi: params.abi as any,
          functionName: params.functionName as any,
          data: result as Hex,
        } as any);
      }
    } catch {
      // Fall through to the public client fallback.
    }
  }

  if (!params.publicClient) {
    throw new Error('RPC not initialized');
  }

  return params.publicClient.readContract({
    address: params.address,
    abi: params.abi as any,
    functionName: params.functionName as any,
    args: (params.args || []) as any,
  } as any);
};

export type AppRuntimeAccess = {
  ok: boolean;
  walletMode: WalletMode;
  delegateAddress: `0x${string}` | null;
  safe: boolean;
  enabled: boolean;
  reason?: string;
  code?: 'config' | 'rpc' | 'wallet' | 'deploy' | 'not-installed' | 'not-enabled' | 'read';
};

export type WalletRuntimeAccess = {
  ok: boolean;
  walletMode: WalletMode;
  delegateAddress: `0x${string}` | null;
  reason?: string;
  code?: 'rpc' | 'deploy';
};

export const ensureRuntimeWallet = async (params: {
  wallet: Address;
  provider?: Eip1193Provider | null;
  publicClient?: Pick<PublicClient, 'getCode'> | null;
}): Promise<WalletRuntimeAccess> => {
  if (!params.provider && !params.publicClient) {
    return {
      ok: false,
      walletMode: 'eoa',
      delegateAddress: null,
      reason: 'RPC not initialized',
      code: 'rpc',
    };
  }

  const code = await readAccountCode({
    address: params.wallet,
    provider: params.provider,
    publicClient: params.publicClient,
  });
  const expected = (deployment.runtimeHashes as Record<string, string>)[params.wallet.toLowerCase()];
  if (expected && code && keccak256(code) === expected) {
    return { ok: true, walletMode: 'onedo_pq', delegateAddress: null };
  }
  const walletMode = getWalletModeDetails(code, RUNTIME_CONFIG.CONTRACTS.accountImplementation);
  if (walletMode.mode !== 'onedo_7702') {
    return {
      ok: false,
      walletMode: walletMode.mode,
      delegateAddress: walletMode.delegateAddress,
      reason:
        walletMode.mode === 'other_7702'
          ? 'This address delegates to a non-1Do 7702 runtime.'
          : '7702 runtime is not active on this address.',
      code: 'deploy',
    };
  }

  return {
    ok: true,
    walletMode: walletMode.mode,
    delegateAddress: walletMode.delegateAddress,
  };
};

export const ensureDexRuntimeAccess = async (params: {
  wallet: Address;
  provider?: Eip1193Provider | null;
  publicClient?: ReadablePublicClient | null;
}): Promise<AppRuntimeAccess> => {
  const dexLogic = normalizeConfiguredAddress(RUNTIME_CONFIG.CONTRACTS.dex);
  const registry = normalizeConfiguredAddress(RUNTIME_CONFIG.CONTRACTS.registry);

  if (!dexLogic || !registry) {
    return {
      ok: false,
      walletMode: 'eoa',
      delegateAddress: null,
      safe: false,
      enabled: false,
      reason: 'Dex configuration missing',
      code: 'config',
    };
  }

  if (!params.provider && !params.publicClient) {
    return {
      ok: false,
      walletMode: 'eoa',
      delegateAddress: null,
      safe: false,
      enabled: false,
      reason: 'RPC not initialized',
      code: 'rpc',
    };
  }

  try {
    const runtime = await ensureRuntimeWallet(params);
    if (!runtime.ok) {
      return {
        ok: false,
        walletMode: runtime.walletMode,
        delegateAddress: runtime.delegateAddress,
        safe: false,
        enabled: false,
        reason: runtime.reason,
        code: runtime.code,
      };
    }

    const [safe, enabled] = await Promise.all([
      readContractWithProvider({
        provider: params.provider,
        publicClient: params.publicClient,
        address: registry,
        abi: REGISTRY_APP_VIEW_ABI,
        functionName: 'isAppAllowed',
        args: [dexLogic],
      }),
      readContractWithProvider({
        provider: params.provider,
        publicClient: params.publicClient,
        address: params.wallet,
        abi: ACCOUNT_APP_VIEW_ABI,
        functionName: 'isAppEnabled',
        args: [dexLogic],
      }),
    ]);

    const isSafe = Boolean(safe);
    const isEnabled = Boolean(enabled);
    if (!isSafe) {
      return {
        ok: false,
        walletMode: runtime.walletMode,
        delegateAddress: runtime.delegateAddress,
        safe: false,
        enabled: isEnabled,
        reason: 'Dex is blocked by the platform gate.',
        code: 'not-installed',
      };
    }
    if (!isEnabled) {
      return {
        ok: false,
        walletMode: runtime.walletMode,
        delegateAddress: runtime.delegateAddress,
        safe: isSafe,
        enabled: false,
        reason: 'Dex is not enabled. Enable it in Settings first.',
        code: 'not-enabled',
      };
    }

    return {
      ok: true,
      walletMode: runtime.walletMode,
      delegateAddress: runtime.delegateAddress,
      safe: true,
      enabled: true,
    };
  } catch {
    return {
      ok: false,
      walletMode: 'eoa',
      delegateAddress: null,
      safe: false,
      enabled: false,
      reason: 'Failed to read Dex permissions. Try again later.',
      code: 'read',
    };
  }
};
