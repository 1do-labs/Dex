import { defineChain, type Chain } from 'viem';
import deployment from './lib/hegota.json';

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

const DEFAULT_CHAIN_ID = deployment.chainId;

export const readPublicEnv = (key: string) => {
  const nextVal = process.env[`NEXT_PUBLIC_${key}`];
  const viteVal = process.env[`VITE_${key}`];
  const serverVal = process.env[key];
  return (nextVal || viteVal || serverVal || '').trim();
};

const defaultDeployedChains: DeployedChainConfig[] = [{
  chainId: deployment.chainId,
  name: deployment.name,
  rpcUrl: process.env.NEXT_PUBLIC_HEGOTA_RPC_URL || deployment.rpcUrl,
  explorerUrl: deployment.explorerUrl,
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  deploymentKey: 'hegota-devnet-0',
}];

const chainById = new Map<number, DeployedChainConfig>();
for (const chain of defaultDeployedChains) {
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
