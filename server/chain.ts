import { createPublicClient, http, type Chain } from 'viem';
import { mainnet, sepolia } from 'viem/chains';

const CHAIN_MAP: Record<number, Chain> = {
  1: mainnet,
  11155111: sepolia,
};

const resolveAlchemyRpcUrl = (chainId: number) => {
  const chainRpc =
    process.env.SEPOLIA_RPC_URL ||
    process.env.NEXT_PUBLIC_SEPOLIA_RPC_URL ||
    '';
  if (chainId === 11155111 && chainRpc) {
    return chainRpc;
  }

  const key =
    process.env.NEXT_PUBLIC_ALCHEMY_KEY ||
    process.env.ALCHEMY_KEY ||
    '';
  if (key) {
    const host = chainId === 1 ? 'eth-mainnet' : 'eth-sepolia';
    return `https://${host}.g.alchemy.com/v2/${key}`;
  }

  const explicitUrl =
    process.env.ALCHEMY_RPC_URL ||
    process.env.NEXT_PUBLIC_ALCHEMY_RPC_URL ||
    process.env.ALCHEMY_URL ||
    '';
  if (explicitUrl) return explicitUrl;

  return '';
};

export const getChainClient = (chainId: number) => {
  const rpcUrl = resolveAlchemyRpcUrl(chainId);
  if (!rpcUrl) {
    throw new Error('Missing Alchemy RPC URL or key');
  }
  return createPublicClient({
    chain: CHAIN_MAP[chainId] ?? sepolia,
    transport: http(rpcUrl),
  });
};
