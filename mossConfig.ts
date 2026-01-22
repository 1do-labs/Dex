const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

const sepoliaDeployments = {
  chainId: 11155111,
  contracts: {
    MossAccountOSImplementation: '0x65C4340E65144e2Da93dECfAFcb16a116C75C0d8',
    MossAccountOSFactory: '0xa3954a7688518acF3bB74BEC2330d5966e87960A',
    LogicRegistry: '0xec2242300B40E3272Df9F65738465aeD9f7f4298',
    TokenManage: '0xC2d2c2b8fffb4BFA2E609180363D3e41b855784E',
    PeerDex: '0xe4C8B151ABbFC485CC31f7d6E5e26F280E9C2dF7',
    PeerDexAppNFT: '0x44ac3D37ed34f9c97cCcE84D1B1Dd53a5DcD16Ed',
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
    factory: pick('FACTORY_CONTRACT', sepoliaDeployments.contracts.MossAccountOSFactory),
    implementation: pick('IMPLEMENTATION_CONTRACT', sepoliaDeployments.contracts.MossAccountOSImplementation),
    registry: pick('REGISTRY_CONTRACT', sepoliaDeployments.contracts.LogicRegistry),
    peerDex: pick('PEERDEX_LOGIC', sepoliaDeployments.contracts.PeerDex),
    peerDexAppNft: pick('PEERDEX_APP_NFT', sepoliaDeployments.contracts.PeerDexAppNFT),
    tokenManage: pick('TOKEN_MANAGE', sepoliaDeployments.contracts.TokenManage),
    usdc: pick('USDC_ADDRESS', sepoliaDeployments.contracts.TestUSDC),
    usdt: pick('USDT_ADDRESS', sepoliaDeployments.contracts.TestUSDT),
    weth: pick('WETH_ADDRESS', sepoliaDeployments.contracts.TestWETH),
  },
} as const;

export type MossContracts = typeof MOSS_CONFIG.CONTRACTS;
