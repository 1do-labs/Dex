import {
  Address,
  encodeAbiParameters,
  getAddress,
  hashTypedData,
  keccak256,
  stringToHex,
} from 'viem';

export const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000' as const;

export type DexOrderKind =
  | 'token_for_token'
  | 'native_for_token'
  | 'token_for_native';

export type NormalizedDexOrder = {
  tokenIn: Address;
  tokenOut: Address;
  amountIn: bigint;
  amountOut: bigint;
  expiry: bigint;
  nonce: bigint;
};

type DexTypedDataInput = NormalizedDexOrder & {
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

const NATIVE_FOR_TOKEN_ORDER_TYPEHASH = keccak256(
  stringToHex(
    'NativeForTokenOrder(address erc20,uint256 nativeAmount,uint256 tokenAmount,uint256 expiry,uint256 nonce)',
  ),
);

const TOKEN_FOR_NATIVE_ORDER_TYPEHASH = keccak256(
  stringToHex(
    'TokenForNativeOrder(address erc20,uint256 nativeAmount,uint256 tokenAmount,uint256 expiry,uint256 nonce)',
  ),
);

export const isNativeAsset = (value?: string | null): boolean => {
  if (!value) return false;
  return getAddress(value as Address) === ZERO_ADDRESS;
};

export const getDexOrderKind = (tokenIn: string, tokenOut: string): DexOrderKind => {
  const nativeIn = isNativeAsset(tokenIn);
  const nativeOut = isNativeAsset(tokenOut);
  if (nativeIn && nativeOut) {
    throw new Error('Dex does not support native/native orders');
  }
  if (nativeIn) return 'native_for_token';
  if (nativeOut) return 'token_for_native';
  return 'token_for_token';
};

export const getDexFillFunctionName = (kind: DexOrderKind) => {
  switch (kind) {
    case 'token_for_token':
      return 'fillSignedTokenForTokenOrderAsBuyer';
    case 'native_for_token':
      return 'fillSignedNativeForTokenOrderAsBuyer';
    case 'token_for_native':
      return 'fillSignedTokenForNativeOrderAsBuyer';
  }
};

export const getDexCancelFunctionName = (kind: DexOrderKind) => {
  switch (kind) {
    case 'token_for_token':
      return 'cancelSignedTokenForTokenOrder';
    case 'native_for_token':
      return 'cancelSignedNativeForTokenOrder';
    case 'token_for_native':
      return 'cancelSignedTokenForNativeOrder';
  }
};

export const buildDexContractOrder = (order: NormalizedDexOrder) => {
  const kind = getDexOrderKind(order.tokenIn, order.tokenOut);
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

export const buildDexTypedData = (input: DexTypedDataInput) => {
  const maker = getAddress(input.maker);
  const chainId = typeof input.chainId === 'bigint' ? input.chainId : BigInt(input.chainId);
  const contractOrder = buildDexContractOrder(input);
  const domain = {
    name: 'Dex Order on 1Do',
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

export const hashDexOrder = (input: DexTypedDataInput) => {
  const typedData = buildDexTypedData(input);
  return hashTypedData({
    domain: typedData.domain,
    types: typedData.viemTypes as any,
    primaryType: typedData.primaryType as any,
    message: typedData.message as any,
  });
};

/**
 * Returns the key stored in OneDoDex.consumedOrders and emitted in settlement
 * events. Token/token orders use the EIP-712 digest, while native order paths
 * use their struct hash in the deployed contract.
 */
export const hashDexSettlementOrder = (input: DexTypedDataInput) => {
  const contractOrder = buildDexContractOrder(input);
  if (contractOrder.kind === 'token_for_token') {
    return hashDexOrder(input);
  }

  const typehash =
    contractOrder.kind === 'native_for_token'
      ? NATIVE_FOR_TOKEN_ORDER_TYPEHASH
      : TOKEN_FOR_NATIVE_ORDER_TYPEHASH;
  return keccak256(
    encodeAbiParameters(
      [
        { type: 'bytes32' },
        { type: 'address' },
        { type: 'uint256' },
        { type: 'uint256' },
        { type: 'uint256' },
        { type: 'uint256' },
      ],
      [
        typehash,
        contractOrder.order.erc20,
        contractOrder.order.nativeAmount,
        contractOrder.order.tokenAmount,
        contractOrder.order.expiry,
        contractOrder.order.nonce,
      ],
    ),
  );
};
