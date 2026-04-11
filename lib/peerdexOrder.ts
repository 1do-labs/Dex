import { Address, getAddress, hashTypedData } from 'viem';

export const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000' as const;

export type PeerDexOrderKind =
  | 'token_for_token'
  | 'native_for_token'
  | 'token_for_native';

export type NormalizedPeerDexOrder = {
  tokenIn: Address;
  tokenOut: Address;
  amountIn: bigint;
  amountOut: bigint;
  expiry: bigint;
  nonce: bigint;
};

type PeerDexTypedDataInput = NormalizedPeerDexOrder & {
  maker: Address;
  chainId: bigint | number;
};

const EIP712_DOMAIN_FIELDS = [
  { name: 'name', type: 'string' },
  { name: 'version', type: 'string' },
  { name: 'chainId', type: 'uint256' },
  { name: 'verifyingContract', type: 'address' },
] as const;

const TOKEN_FOR_TOKEN_ORDER_FIELDS = [
  { name: 'tokenIn', type: 'address' },
  { name: 'tokenOut', type: 'address' },
  { name: 'amountIn', type: 'uint256' },
  { name: 'amountOut', type: 'uint256' },
  { name: 'expiry', type: 'uint256' },
  { name: 'nonce', type: 'uint256' },
] as const;

const NATIVE_FOR_TOKEN_ORDER_FIELDS = [
  { name: 'erc20', type: 'address' },
  { name: 'nativeAmount', type: 'uint256' },
  { name: 'tokenAmount', type: 'uint256' },
  { name: 'expiry', type: 'uint256' },
  { name: 'nonce', type: 'uint256' },
] as const;

const TOKEN_FOR_NATIVE_ORDER_FIELDS = [
  { name: 'erc20', type: 'address' },
  { name: 'nativeAmount', type: 'uint256' },
  { name: 'tokenAmount', type: 'uint256' },
  { name: 'expiry', type: 'uint256' },
  { name: 'nonce', type: 'uint256' },
] as const;

export const isNativeAsset = (value?: string | null): boolean => {
  if (!value) return false;
  return getAddress(value as Address) === ZERO_ADDRESS;
};

export const getPeerDexOrderKind = (tokenIn: string, tokenOut: string): PeerDexOrderKind => {
  const nativeIn = isNativeAsset(tokenIn);
  const nativeOut = isNativeAsset(tokenOut);
  if (nativeIn && nativeOut) {
    throw new Error('PeerDex does not support native/native orders');
  }
  if (nativeIn) return 'native_for_token';
  if (nativeOut) return 'token_for_native';
  return 'token_for_token';
};

export const getPeerDexFillFunctionName = (kind: PeerDexOrderKind) => {
  switch (kind) {
    case 'token_for_token':
      return 'fillSignedTokenForTokenOrderAsBuyer';
    case 'native_for_token':
      return 'fillSignedNativeForTokenOrderAsBuyer';
    case 'token_for_native':
      return 'fillSignedTokenForNativeOrderAsBuyer';
  }
};

export const getPeerDexCancelFunctionName = (kind: PeerDexOrderKind) => {
  switch (kind) {
    case 'token_for_token':
      return 'cancelSignedTokenForTokenOrder';
    case 'native_for_token':
      return 'cancelSignedNativeForTokenOrder';
    case 'token_for_native':
      return 'cancelSignedTokenForNativeOrder';
  }
};

export const buildPeerDexContractOrder = (order: NormalizedPeerDexOrder) => {
  const kind = getPeerDexOrderKind(order.tokenIn, order.tokenOut);
  switch (kind) {
    case 'token_for_token':
      return {
        kind,
        order: {
          tokenIn: getAddress(order.tokenIn),
          tokenOut: getAddress(order.tokenOut),
          amountIn: order.amountIn,
          amountOut: order.amountOut,
          expiry: order.expiry,
          nonce: order.nonce,
        },
      };
    case 'native_for_token':
      return {
        kind,
        order: {
          erc20: getAddress(order.tokenOut),
          nativeAmount: order.amountIn,
          tokenAmount: order.amountOut,
          expiry: order.expiry,
          nonce: order.nonce,
        },
      };
    case 'token_for_native':
      return {
        kind,
        order: {
          erc20: getAddress(order.tokenIn),
          nativeAmount: order.amountOut,
          tokenAmount: order.amountIn,
          expiry: order.expiry,
          nonce: order.nonce,
        },
      };
  }
};

export const buildPeerDexTypedData = (input: PeerDexTypedDataInput) => {
  const maker = getAddress(input.maker);
  const chainId = typeof input.chainId === 'bigint' ? input.chainId : BigInt(input.chainId);
  const contractOrder = buildPeerDexContractOrder(input);
  const domain = {
    name: 'PeerDex Order',
    version: '1',
    chainId,
    verifyingContract: maker,
  };

  switch (contractOrder.kind) {
    case 'token_for_token':
      return {
        kind: contractOrder.kind,
        domain,
        primaryType: 'TokenForTokenOrder',
        rpcTypes: {
          EIP712Domain: EIP712_DOMAIN_FIELDS,
          TokenForTokenOrder: TOKEN_FOR_TOKEN_ORDER_FIELDS,
        },
        viemTypes: {
          TokenForTokenOrder: TOKEN_FOR_TOKEN_ORDER_FIELDS,
        },
        message: contractOrder.order,
      } as const;
    case 'native_for_token':
      return {
        kind: contractOrder.kind,
        domain,
        primaryType: 'NativeForTokenOrder',
        rpcTypes: {
          EIP712Domain: EIP712_DOMAIN_FIELDS,
          NativeForTokenOrder: NATIVE_FOR_TOKEN_ORDER_FIELDS,
        },
        viemTypes: {
          NativeForTokenOrder: NATIVE_FOR_TOKEN_ORDER_FIELDS,
        },
        message: contractOrder.order,
      } as const;
    case 'token_for_native':
      return {
        kind: contractOrder.kind,
        domain,
        primaryType: 'TokenForNativeOrder',
        rpcTypes: {
          EIP712Domain: EIP712_DOMAIN_FIELDS,
          TokenForNativeOrder: TOKEN_FOR_NATIVE_ORDER_FIELDS,
        },
        viemTypes: {
          TokenForNativeOrder: TOKEN_FOR_NATIVE_ORDER_FIELDS,
        },
        message: contractOrder.order,
      } as const;
  }
};

export const hashPeerDexOrder = (input: PeerDexTypedDataInput) => {
  const typedData = buildPeerDexTypedData(input);
  return hashTypedData({
    domain: typedData.domain,
    types: typedData.viemTypes as any,
    primaryType: typedData.primaryType as any,
    message: typedData.message as any,
  });
};
