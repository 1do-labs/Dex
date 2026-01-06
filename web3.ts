import { createConfig, http } from 'wagmi';
import { sepolia } from 'wagmi/chains';
import { injected } from 'wagmi/connectors';
import { createMossConnector } from '@moss-labs/scw-connector';
import { MOSS_CONFIG } from './mossConfig';

// Sepolia-only, prefer Moss SCW connector with fallback to injected wallet
export const wagmiConfig = createConfig({
  chains: [sepolia],
  connectors: [
    createMossConnector({
      getOwnerProvider: () => (typeof window !== 'undefined' ? (window as any).ethereum : undefined),
      sdkConfig: {
        rpcUrl: MOSS_CONFIG.RPC_URL,
        chainId: MOSS_CONFIG.CHAIN_ID,
        contracts: MOSS_CONFIG.CONTRACTS,
      },
    }) as any,
    injected({ shimDisconnect: true }),
  ],
  transports: {
    [sepolia.id]: http(MOSS_CONFIG.RPC_URL),
  },
});
