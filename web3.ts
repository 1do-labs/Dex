import { createConfig, http } from 'wagmi';
import { injected } from 'wagmi/connectors';
import { RUNTIME_CONFIG } from './runtimeConfig';
import { DEPLOYED_CHAINS, getViemChain } from './deployedChains';

export const supportedChains = DEPLOYED_CHAINS.map((chain) => getViemChain(chain.chainId));
export const initialChain = getViemChain(RUNTIME_CONFIG.CHAIN_ID);

export const wagmiConfig = createConfig({
  chains: supportedChains as [typeof supportedChains[number], ...typeof supportedChains],
  connectors: [injected({ shimDisconnect: true })],
  transports: Object.fromEntries(
    DEPLOYED_CHAINS.map((chain) => [
      chain.chainId,
      http(chain.chainId === RUNTIME_CONFIG.CHAIN_ID ? RUNTIME_CONFIG.RPC_URL : chain.rpcUrl),
    ]),
  ),
});
