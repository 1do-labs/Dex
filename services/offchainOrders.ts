import { Address, getAddress } from 'viem';
import { isPQ } from '../runtimeConfig';
import { buildDexTypedData, hashDexOrder } from '../lib/dexOrder';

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

  const typedData = buildDexTypedData({
    maker,
    chainId,
    tokenIn,
    tokenOut,
    amountIn,
    amountOut,
    expiry,
    nonce,
  });
  const payload = serializeTypedDataV4({
    domain: typedData.domain,
    types: typedData.rpcTypes,
    primaryType: typedData.primaryType,
    message: typedData.message,
  });
  const pq = isPQ(maker);
  if (Number(await ownerProvider.request({ method: 'eth_chainId' })) !== Number(chainId))
    throw new Error('Switch to the configured trading network');
  if (!pq && getAddress(maker) !== owner) throw new Error('Wallet account changed');
  const { types: { EIP712Domain: _domain, ...types }, ...details } = JSON.parse(payload);
  const rawSignature = await ownerProvider.request(pq ? {
    method: 'onedo_signApp',
    params: [{ kind: 'app', chainId: Number(chainId), wallet: maker, typedData: { ...details, types } }],
  } : {
    method: 'eth_signTypedData_v4',
    params: [owner, payload],
  }) as `0x${string}`;
  const hash = hashDexOrder({
    maker,
    chainId,
    tokenIn,
    tokenOut,
    amountIn,
    amountOut,
    expiry,
    nonce,
  });

  return { signature: rawSignature, rawSignature, hash, typedData };
};
