import { defineChain, type Chain } from 'viem';
import { baseSepolia, sepolia } from 'viem/chains';

export type DeployedChainConfig = {
  chainId: number;
  name: string;
  rpcUrl: string;
  explorerUrl: string;
  nativeCurrency: {
    name: string;
    symbol: string;
    decimals: number;
  };
  alchemyNetwork?: string;
  deploymentKey?: string;
  startBlock?: number;
};

const DEFAULT_CHAIN_ID = 11155111;

export const readPublicEnv = (key: string) => {
  const nextVal = process.env[`NEXT_PUBLIC_${key}`];
  const viteVal = process.env[`VITE_${key}`];
  const serverVal = process.env[key];
  return (nextVal || viteVal || serverVal || '').trim();
};

const defaultDeployedChains: DeployedChainConfig[] = [
  {
    chainId: 11155111,
    name: 'Sepolia',
    rpcUrl: readPublicEnv('SEPOLIA_RPC_URL') || 'https://eth-sepolia.g.alchemy.com/v2/demo',
    explorerUrl: 'https://sepolia.etherscan.io',
    nativeCurrency: sepolia.nativeCurrency,
    alchemyNetwork: 'eth-sepolia',
    deploymentKey: 'sepolia',
  },
  {
    chainId: 84532,
    name: 'Base Sepolia',
    rpcUrl: readPublicEnv('BASE_SEPOLIA_RPC_URL') || 'https://sepolia.base.org',
    explorerUrl: 'https://sepolia.basescan.org',
    nativeCurrency: baseSepolia.nativeCurrency,
    alchemyNetwork: 'base-sepolia',
    deploymentKey: 'baseSepolia',
  },
];

const normalizeDeployedChain = (value: unknown): DeployedChainConfig | null => {
  if (!value || typeof value !== 'object') return null;
  const item = value as Partial<DeployedChainConfig>;
  const chainId = Number(item.chainId);
  if (!Number.isInteger(chainId) || chainId <= 0) return null;
  if (!item.name || !item.rpcUrl || !item.explorerUrl) return null;

  return {
    chainId,
    name: item.name,
    rpcUrl: item.rpcUrl,
    explorerUrl: item.explorerUrl.replace(/\/$/, ''),
    nativeCurrency: item.nativeCurrency || {
      name: 'Ether',
      symbol: 'ETH',
      decimals: 18,
    },
    alchemyNetwork: item.alchemyNetwork,
    deploymentKey: item.deploymentKey || `chain-${chainId}`,
    startBlock: item.startBlock,
  };
};

const parseDeployedChains = () => {
  const raw = readPublicEnv('DEPLOYED_CHAINS_JSON');
  if (!raw) return [];

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => normalizeDeployedChain(item))
      .filter((item): item is DeployedChainConfig => Boolean(item));
  } catch {
    return [];
  }
};

const chainById = new Map<number, DeployedChainConfig>();
for (const chain of [...defaultDeployedChains, ...parseDeployedChains()]) {
  chainById.set(chain.chainId, {
    ...chain,
    explorerUrl: chain.explorerUrl.replace(/\/$/, ''),
  });
}

export const DEPLOYED_CHAINS = Array.from(chainById.values());

export const DEPLOYED_CHAIN_IDS = DEPLOYED_CHAINS.map((chain) => chain.chainId);

export const DEFAULT_DEPLOYED_CHAIN =
  chainById.get(DEFAULT_CHAIN_ID) || DEPLOYED_CHAINS[0];

export const isDeployedChainId = (chainId: number) => chainById.has(chainId);

export const getDeployedChain = (chainId: number) =>
  chainById.get(chainId) || DEFAULT_DEPLOYED_CHAIN;

export const toViemChain = (chain: DeployedChainConfig): Chain =>
  defineChain({
    id: chain.chainId,
    name: chain.name,
    nativeCurrency: chain.nativeCurrency,
    rpcUrls: {
      default: {
        http: [chain.rpcUrl],
      },
    },
    blockExplorers: {
      default: {
        name: chain.name,
        url: chain.explorerUrl,
      },
    },
  });

const viemChainById = new Map<number, Chain>();

export const getViemChain = (chainId: number) => {
  const deployedChain = getDeployedChain(chainId);
  const existing = viemChainById.get(deployedChain.chainId);
  if (existing) return existing;
  const next = toViemChain(deployedChain);
  viemChainById.set(deployedChain.chainId, next);
  return next;
};

export const getExplorerBaseUrl = (chainId: number) =>
  getDeployedChain(chainId).explorerUrl;

export const getExplorerTxUrl = (chainId: number, txHash: string) =>
  `${getExplorerBaseUrl(chainId)}/tx/${txHash}`;
