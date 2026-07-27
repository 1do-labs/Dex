import {
  DEFAULT_DEPLOYED_CHAIN,
  getDeployedChain,
  isDeployedChainId,
  readPublicEnv,
} from './deployedChains';

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

const deterministicDeployments = {
  contracts: {
    AccountImplementation: '0x90B7a4042238509789279546f4bB9886933Ae5a7',
    LogicRegistry: '0xC0916B7B043650665Cc7329D29e0d73Bf1758816',
    Dex: '0x3C7618FdAb069e8888E5587cA2766497B866afD5',
    TestUSDC: '0x78e8421FB1cB038bc63BC7450504eBe75d7d4725',
    TestUSDT: '0x15F758653dBD7E64e20ad0AddBb4d43d773d369E',
    TestWETH: '0x7b79995e5f793A07Bc00c21412e50Ecae098E7f9',
  },
} as const;

const pick = (keys: string[], fallback?: string) => {
  for (const key of keys) {
    const value = readPublicEnv(key);
    if (typeof value === 'string' && value.trim() && value !== ZERO_ADDRESS) {
      return value as `0x${string}`;
    }
  }
  if (fallback) return fallback as `0x${string}`;
  return ZERO_ADDRESS as `0x${string}`;
};

const requestedChainId = Number(readPublicEnv('CHAIN_ID'));
const selectedChain = Number.isInteger(requestedChainId) && isDeployedChainId(requestedChainId)
  ? getDeployedChain(requestedChainId)
  : DEFAULT_DEPLOYED_CHAIN;

export const RUNTIME_CONFIG = {
  RPC_URL: selectedChain.rpcUrl,
  CHAIN_ID: selectedChain.chainId,
  CHAIN_NAME: selectedChain.name,
  BLOCK_EXPLORER_URL: selectedChain.explorerUrl,
  OFFCHAIN_API: readPublicEnv('OFFCHAIN_API') || '/api/dex/orders',
  CONTRACTS: {
    accountImplementation: pick(
      ['1DO_ACCOUNT_IMPLEMENTATION'],
      deterministicDeployments.contracts.AccountImplementation,
    ),
    registry: pick(['REGISTRY', 'REGISTRY_CONTRACT'], deterministicDeployments.contracts.LogicRegistry),
    dex: pick(['DEX', 'DEX_LOGIC'], deterministicDeployments.contracts.Dex),
    usdc: pick(['USDC_CONTRACT', 'USDC_ADDRESS'], deterministicDeployments.contracts.TestUSDC),
    usdt: pick(['USDT_CONTRACT', 'USDT_ADDRESS'], deterministicDeployments.contracts.TestUSDT),
    weth: pick(['WETH_CONTRACT', 'WETH_ADDRESS'], deterministicDeployments.contracts.TestWETH),
  },
} as const;

export type RuntimeContracts = typeof RUNTIME_CONFIG.CONTRACTS;
