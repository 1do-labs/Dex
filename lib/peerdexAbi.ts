export const PEER_DEX_ABI = [
  {
    type: 'function',
    name: 'fillSignedTokenForTokenOrderAsBuyer',
    inputs: [
      {
        name: 'order',
        type: 'tuple',
        components: [
          { name: 'tokenIn', type: 'address' },
          { name: 'tokenOut', type: 'address' },
          { name: 'amountIn', type: 'uint256' },
          { name: 'amountOut', type: 'uint256' },
          { name: 'expiry', type: 'uint256' },
          { name: 'nonce', type: 'uint256' },
        ],
      },
      { name: 'makerSignature', type: 'bytes' },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'fillSignedNativeForTokenOrderAsBuyer',
    inputs: [
      {
        name: 'order',
        type: 'tuple',
        components: [
          { name: 'erc20', type: 'address' },
          { name: 'nativeAmount', type: 'uint256' },
          { name: 'tokenAmount', type: 'uint256' },
          { name: 'expiry', type: 'uint256' },
          { name: 'nonce', type: 'uint256' },
        ],
      },
      { name: 'makerSignature', type: 'bytes' },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'fillSignedTokenForNativeOrderAsBuyer',
    inputs: [
      {
        name: 'order',
        type: 'tuple',
        components: [
          { name: 'erc20', type: 'address' },
          { name: 'nativeAmount', type: 'uint256' },
          { name: 'tokenAmount', type: 'uint256' },
          { name: 'expiry', type: 'uint256' },
          { name: 'nonce', type: 'uint256' },
        ],
      },
      { name: 'makerSignature', type: 'bytes' },
    ],
    outputs: [],
    stateMutability: 'payable',
  },
  {
    type: 'function',
    name: 'cancelSignedTokenForTokenOrder',
    inputs: [
      {
        name: 'order',
        type: 'tuple',
        components: [
          { name: 'tokenIn', type: 'address' },
          { name: 'tokenOut', type: 'address' },
          { name: 'amountIn', type: 'uint256' },
          { name: 'amountOut', type: 'uint256' },
          { name: 'expiry', type: 'uint256' },
          { name: 'nonce', type: 'uint256' },
        ],
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'cancelSignedNativeForTokenOrder',
    inputs: [
      {
        name: 'order',
        type: 'tuple',
        components: [
          { name: 'erc20', type: 'address' },
          { name: 'nativeAmount', type: 'uint256' },
          { name: 'tokenAmount', type: 'uint256' },
          { name: 'expiry', type: 'uint256' },
          { name: 'nonce', type: 'uint256' },
        ],
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
  {
    type: 'function',
    name: 'cancelSignedTokenForNativeOrder',
    inputs: [
      {
        name: 'order',
        type: 'tuple',
        components: [
          { name: 'erc20', type: 'address' },
          { name: 'nativeAmount', type: 'uint256' },
          { name: 'tokenAmount', type: 'uint256' },
          { name: 'expiry', type: 'uint256' },
          { name: 'nonce', type: 'uint256' },
        ],
      },
    ],
    outputs: [],
    stateMutability: 'nonpayable',
  },
] as const;
