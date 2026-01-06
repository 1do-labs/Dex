import {
  Address,
  encodeAbiParameters,
  getAddress,
  hashTypedData,
} from 'viem';

const SIGNED_ORDER_TYPE_FIELDS = [
  { name: 'makerWallet', type: 'address' },
  { name: 'tokenIn', type: 'address' },
  { name: 'tokenOut', type: 'address' },
  { name: 'amountIn', type: 'uint256' },
  { name: 'amountOut', type: 'uint256' },
  { name: 'expiry', type: 'uint256' },
  { name: 'nonce', type: 'uint256' },
] as const;

export const SIGNED_ORDER_TYPES = {
  EIP712Domain: [
    { name: 'name', type: 'string' },
    { name: 'version', type: 'string' },
    { name: 'chainId', type: 'uint256' },
    { name: 'verifyingContract', type: 'address' },
  ] as const,
  SignedOrder: SIGNED_ORDER_TYPE_FIELDS,
} as const;

const SIGNED_ORDER_PRIMARY_TYPE = 'SignedOrder' as const;

const normalizeTypedDataValue = (val: unknown): unknown => {
  if (typeof val === 'bigint') return val.toString();
  if (Array.isArray(val)) return val.map((item) => normalizeTypedDataValue(item));
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    Object.entries(val as Record<string, unknown>).forEach(([key, value]) => {
      out[key] = normalizeTypedDataValue(value);
    });
    return out;
  }
  return val;
};

const serializeTypedDataV4 = (typed: {
  domain: Record<string, unknown>;
  types: Record<string, readonly { name: string; type: string }[]>;
  primaryType: string;
  message: Record<string, unknown>;
}) => {
  const domain = normalizeTypedDataValue({ ...typed.domain }) as Record<string, unknown>;
  if (domain.chainId !== undefined) {
    if (typeof domain.chainId === 'bigint') {
      domain.chainId = Number(domain.chainId);
    } else if (typeof domain.chainId === 'string') {
      domain.chainId = domain.chainId.startsWith('0x')
        ? Number.parseInt(domain.chainId, 16)
        : Number.parseInt(domain.chainId, 10);
    }
  }

  return JSON.stringify({
    types: typed.types,
    primaryType: typed.primaryType,
    domain,
    message: normalizeTypedDataValue(typed.message),
  });
};

export const wrapMossSignature = (signature: `0x${string}`, ownerIndex = 0n) =>
  encodeAbiParameters(
    [
      {
        name: 'wrapper',
        type: 'tuple',
        components: [
          { name: 'ownerIndex', type: 'uint256' },
          { name: 'signatureData', type: 'bytes' },
        ],
      },
    ],
    [{ ownerIndex, signatureData: signature }],
  ) as `0x${string}`;

export type OffchainOrderInput = {
  makerWallet: Address;
  tokenIn: Address;
  tokenOut: Address;
  amountIn: bigint;
  amountOut: bigint;
  expiry: bigint;
  nonce: bigint;
  chainId: bigint | number;
  ownerProvider: any;
};

export const signOffchainOrder = async ({
  makerWallet,
  tokenIn,
  tokenOut,
  amountIn,
  amountOut,
  expiry,
  nonce,
  chainId,
  ownerProvider,
}: OffchainOrderInput) => {
  if (!ownerProvider || typeof ownerProvider.request !== 'function') {
    throw new Error('Browser wallet not detected. Please install or enable it.');
  }
  const accounts = (await ownerProvider.request({
    method: 'eth_accounts',
  })) as string[];
  const owner = accounts?.[0]
    ? getAddress(accounts[0])
    : getAddress(
        ((await ownerProvider.request({
          method: 'eth_requestAccounts',
        })) as string[])[0],
      );

  const typedData = {
    domain: {
      name: 'PeerDex Order',
      version: '1',
      chainId,
      verifyingContract: makerWallet,
    },
    types: SIGNED_ORDER_TYPES,
    primaryType: SIGNED_ORDER_PRIMARY_TYPE,
    message: {
      makerWallet,
      tokenIn,
      tokenOut,
      amountIn,
      amountOut,
      expiry,
      nonce,
    },
  };
  const payload = serializeTypedDataV4(typedData);
  let rawSignature: `0x${string}`;
  try {
    rawSignature = (await ownerProvider.request({
      method: 'eth_signTypedData_v4',
      params: [owner, payload],
    })) as `0x${string}`;
  } catch (error) {
    const hash = hashTypedData({
      domain: typedData.domain,
      types: typedData.types as any,
      primaryType: typedData.primaryType as any,
      message: typedData.message,
    });
    rawSignature = (await ownerProvider.request({
      method: 'eth_sign',
      params: [owner, hash],
    })) as `0x${string}`;
  }
  const signature = wrapMossSignature(rawSignature);
  const hash = hashTypedData({
    domain: typedData.domain,
    types: typedData.types as any,
    primaryType: typedData.primaryType as any,
    message: typedData.message,
  });
  return { signature, rawSignature, hash, typedData };
};
