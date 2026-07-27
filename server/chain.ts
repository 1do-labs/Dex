import { createPublicClient, http, type Chain } from 'viem';
import {
  getDeployedChain,
  getViemChain,
  isDeployedChainId,
  readPublicEnv,
} from '@/deployedChains';

const resolveAlchemyRpcUrl = (chainId: number) => {
  if (isDeployedChainId(chainId)) {
    return getDeployedChain(chainId).rpcUrl;
  }

  const explicitUrl = readPublicEnv('ALCHEMY_RPC_URL') || readPublicEnv('ALCHEMY_URL');
  if (explicitUrl) return explicitUrl;

  return '';
};

export const getChainClient = (chainId: number) => {
  const rpcUrl = resolveAlchemyRpcUrl(chainId);
  if (!rpcUrl) {
    throw new Error(`Missing RPC URL for chain ${chainId}`);
  }
  return createPublicClient({
    chain: getViemChain(chainId) as Chain,
    transport: http(rpcUrl),
  });
};
