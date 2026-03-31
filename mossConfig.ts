const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

const sepoliaDeployments = {
  chainId: 11155111,
  contracts: {
    MossAccountImplementation: '0xa47677Db3c4d4CB49842AB7978386d872ae1fAac',
    MossAccountFactory: '0x57797b9D0F26816615d479d041167125692033BB',
    LogicRegistry: '0xc3a7515953E9e9519edcBb2FBdb60530946AD2Eb',
    PeerDex: '0x05FB210034AeB365665E19522174EE6963Dcd7a0',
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

const pick = (key: string, fallback?: string) => {
  const value = readEnv(key);
  if (typeof value === 'string' && value.trim() && value !== ZERO_ADDRESS) {
    return value as `0x${string}`;
  }
  if (fallback) return fallback as `0x${string}`;
  return ZERO_ADDRESS as `0x${string}`;
};

export const MOSS_CONFIG = {
  RPC_URL: readEnv('SEPOLIA_RPC_URL') || 'https://eth-sepolia.g.alchemy.com/v2/uAlC23O2CH4VMTx_rDYfJumdPPrMvsCi',
  CHAIN_ID: Number(readEnv('CHAIN_ID')) || sepoliaDeployments.chainId,
  OFFCHAIN_API:
    readEnv('OFFCHAIN_API') ||
    '/api/peerdex/orders',
  CONTRACTS: {
    factory: pick('FACTORY_CONTRACT', sepoliaDeployments.contracts.MossAccountFactory),
    implementation: pick('IMPLEMENTATION_CONTRACT', sepoliaDeployments.contracts.MossAccountImplementation),
    registry: pick('REGISTRY_CONTRACT', sepoliaDeployments.contracts.LogicRegistry),
    peerDex: pick('PEERDEX_LOGIC', sepoliaDeployments.contracts.PeerDex),
    usdc: pick('USDC_ADDRESS', sepoliaDeployments.contracts.TestUSDC),
    usdt: pick('USDT_ADDRESS', sepoliaDeployments.contracts.TestUSDT),
    weth: pick('WETH_ADDRESS', sepoliaDeployments.contracts.TestWETH),
  },
} as const;

export type MossContracts = typeof MOSS_CONFIG.CONTRACTS;
