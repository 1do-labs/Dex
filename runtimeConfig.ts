import {
  DEFAULT_DEPLOYED_CHAIN,
  getDeployedChain,
  isDeployedChainId,
  readPublicEnv,
} from './deployedChains';

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

import deployment from './lib/hegota.json';
import { getAddress } from 'viem';

export const pqAccounts = deployment.accounts.map((wallet) => getAddress(wallet));
export const isPQ = (wallet: string) => pqAccounts.some((a) => a.toLowerCase() === wallet.toLowerCase());

const requestedChainId = Number(readPublicEnv('CHAIN_ID'));
const selectedChain = Number.isInteger(requestedChainId) && isDeployedChainId(requestedChainId)
  ? getDeployedChain(requestedChainId)
  : DEFAULT_DEPLOYED_CHAIN;

export const RUNTIME_CONFIG = {
  RPC_URL: selectedChain.rpcUrl,
  CHAIN_ID: selectedChain.chainId,
  CHAIN_NAME: selectedChain.name,
  BLOCK_EXPLORER_URL: selectedChain.explorerUrl,
  OFFCHAIN_API: process.env.NEXT_PUBLIC_OFFCHAIN_API || '/api/dex/orders',
  CONTRACTS: {
    accountImplementation: getAddress(deployment.contracts.AccountImplementation),
    registry: getAddress(deployment.contracts.LogicRegistry),
    dex: getAddress(deployment.contracts.Dex),
    usdc: getAddress(deployment.contracts.TestUSDC),
    usdt: getAddress(deployment.contracts.TestUSDT),
    weth: ZERO_ADDRESS as `0x${string}`,
  },
} as const;

export type RuntimeContracts = typeof RUNTIME_CONFIG.CONTRACTS;
