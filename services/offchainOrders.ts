import { Address, getAddress, hashTypedData } from 'viem';

const SIGNED_ORDER_TYPE_FIELDS = [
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

const normalizeTypedDataValue = (value: unknown): unknown => {
  if (typeof value === 'bigint') return value.toString();
  if (Array.isArray(value)) return value.map((item) => normalizeTypedDataValue(item));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    Object.entries(value as Record<string, unknown>).forEach(([key, entry]) => {
      out[key] = normalizeTypedDataValue(entry);
    });
    return out;
  }
  return value;
};

const serializeTypedDataV4 = (typed: {
  domain: Record<string, unknown>;
  types: Record<string, readonly { name: string; type: string }[]>;
  primaryType: string;
  message: Record<string, unknown>;
}) =>
  JSON.stringify({
    types: typed.types,
    primaryType: typed.primaryType,
    domain: normalizeTypedDataValue(typed.domain),
    message: normalizeTypedDataValue(typed.message),
  });

export type OffchainOrderInput = {
  maker: Address;
  tokenIn: Address;
  tokenOut: Address;
  amountIn: bigint;
  amountOut: bigint;
  expiry: bigint;
  nonce: bigint;
  chainId: bigint | number;
  ownerProvider: {
    request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  };
};

export const signOffchainOrder = async ({
  maker,
  tokenIn,
  tokenOut,
  amountIn,
  amountOut,
  expiry,
  nonce,
  chainId,
  ownerProvider,
}: OffchainOrderInput) => {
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
      verifyingContract: maker,
    },
    types: SIGNED_ORDER_TYPES,
    primaryType: SIGNED_ORDER_PRIMARY_TYPE,
    message: {
      tokenIn,
      tokenOut,
      amountIn,
      amountOut,
      expiry,
      nonce,
    },
  };
  const payload = serializeTypedDataV4(typedData);
  const rawSignature = (await ownerProvider.request({
    method: 'eth_signTypedData_v4',
    params: [owner, payload],
  })) as `0x${string}`;
  const hash = hashTypedData({
    domain: typedData.domain,
    types: { SignedOrder: SIGNED_ORDER_TYPE_FIELDS } as const,
    primaryType: typedData.primaryType,
    message: typedData.message,
  });

  return { signature: rawSignature, rawSignature, hash, typedData };
};
