const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

const sepoliaDeployments = {
  chainId: 11155111,
  contracts: {
    Moss7702Implementation: '0xc7E9B9A22E5c1D5Ddf14c080BafA37AEFA88EbaE',
    LogicRegistry: '0xfBCBEA83d7F6668Be4bbBD61fE821f64CF164484',
    PeerDex: '0xa6519E8690EbF1631552b9174b48d2429d24C3aB',
    TestUSDC: '0x9d4b951592c31dc042efDC4E1F8aE00718b96fe1',
    TestUSDT: '0xdd7468f993c52fcF43Cef80c9a4e042de4920F2d',
    TestWETH: '0x7b79995e5f793A07Bc00c21412e50Ecae098E7f9',
  },
} as const;

const readEnv = (key: string) => {
  const nextVal = process.env[`NEXT_PUBLIC_${key}`];
  const viteVal = process.env[`VITE_${key}`];
  return (nextVal || viteVal || '') as string;
};

const pick = (keys: string[], fallback?: string) => {
  for (const key of keys) {
    const value = readEnv(key);
    if (typeof value === 'string' && value.trim() && value !== ZERO_ADDRESS) {
      return value as `0x${string}`;
    }
  }
  if (fallback) return fallback as `0x${string}`;
  return ZERO_ADDRESS as `0x${string}`;
};

export const MOSS_CONFIG = {
  RPC_URL: readEnv('SEPOLIA_RPC_URL') || 'https://eth-sepolia.g.alchemy.com/v2/demo',
  CHAIN_ID: Number(readEnv('CHAIN_ID')) || sepoliaDeployments.chainId,
  OFFCHAIN_API: readEnv('OFFCHAIN_API') || '/api/peerdex/orders',
  CONTRACTS: {
    moss7702Implementation: pick(
      ['MOSS_7702_IMPLEMENTATION', 'ERC7702_IMPLEMENTATION_CONTRACT'],
      sepoliaDeployments.contracts.Moss7702Implementation,
    ),
    registry: pick(['REGISTRY', 'REGISTRY_CONTRACT'], sepoliaDeployments.contracts.LogicRegistry),
    peerDex: pick(['PEERDEX', 'PEERDEX_LOGIC', 'PEERSWAP'], sepoliaDeployments.contracts.PeerDex),
    usdc: pick(['USDC_CONTRACT', 'USDC_ADDRESS'], sepoliaDeployments.contracts.TestUSDC),
    usdt: pick(['USDT_CONTRACT', 'USDT_ADDRESS'], sepoliaDeployments.contracts.TestUSDT),
    weth: pick(['WETH_CONTRACT', 'WETH_ADDRESS'], sepoliaDeployments.contracts.TestWETH),
  },
} as const;

export type MossContracts = typeof MOSS_CONFIG.CONTRACTS;
