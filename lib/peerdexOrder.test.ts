import { describe, expect, it } from 'vitest';
import { getAddress } from 'viem';

import {
  ZERO_ADDRESS,
  buildPeerDexContractOrder,
  buildPeerDexTypedData,
  getPeerDexCancelFunctionName,
  getPeerDexFillFunctionName,
  getPeerDexOrderKind,
  hashPeerDexOrder,
} from './peerdexOrder';

const MAKER = getAddress('0xe6538f3931543d1561d0495d0f4a35f63e4cff67');
const USDC = getAddress('0x9d4b951592c31dc042efdc4e1f8ae00718b96fe1');
const USDT = getAddress('0xdd7468f993c52fcf43cef80c9a4e042de4920f2d');

describe('peerdexOrder', () => {
  it('classifies the three supported order kinds', () => {
    expect(getPeerDexOrderKind(USDC, USDT)).toBe('token_for_token');
    expect(getPeerDexOrderKind(ZERO_ADDRESS, USDT)).toBe('native_for_token');
    expect(getPeerDexOrderKind(USDT, ZERO_ADDRESS)).toBe('token_for_native');
  });

  it('rejects native/native orders', () => {
    expect(() => getPeerDexOrderKind(ZERO_ADDRESS, ZERO_ADDRESS)).toThrow(
      'PeerDex does not support native/native orders',
    );
  });

  it('maps fill and cancel selectors to the specialized contract entrypoints', () => {
    expect(getPeerDexFillFunctionName('token_for_token')).toBe('fillSignedTokenForTokenOrderAsBuyer');
    expect(getPeerDexFillFunctionName('native_for_token')).toBe('fillSignedNativeForTokenOrderAsBuyer');
    expect(getPeerDexFillFunctionName('token_for_native')).toBe('fillSignedTokenForNativeOrderAsBuyer');

    expect(getPeerDexCancelFunctionName('token_for_token')).toBe('cancelSignedTokenForTokenOrder');
    expect(getPeerDexCancelFunctionName('native_for_token')).toBe('cancelSignedNativeForTokenOrder');
    expect(getPeerDexCancelFunctionName('token_for_native')).toBe('cancelSignedTokenForNativeOrder');
  });

  it('builds the current token/native contract order shape', () => {
    const contractOrder = buildPeerDexContractOrder({
      tokenIn: USDT,
      tokenOut: ZERO_ADDRESS,
      amountIn: 1_000_000n,
      amountOut: 2_000_000_000_000_000n,
      expiry: 0n,
      nonce: 7n,
    });

    expect(contractOrder.kind).toBe('token_for_native');
    expect(contractOrder.order).toEqual({
      erc20: USDT,
      nativeAmount: 2_000_000_000_000_000n,
      tokenAmount: 1_000_000n,
      expiry: 0n,
      nonce: 7n,
    });
  });

  it('hashes orders against the maker wallet domain', () => {
    const typed = buildPeerDexTypedData({
      maker: MAKER,
      chainId: 11155111,
      tokenIn: USDC,
      tokenOut: USDT,
      amountIn: 2_500_000n,
      amountOut: 3_000_000n,
      expiry: 1_900_000_000n,
      nonce: 42n,
    });

    expect(typed.domain.verifyingContract).toBe(MAKER);
    expect(typed.primaryType).toBe('TokenForTokenOrder');
    expect(hashPeerDexOrder({
      maker: MAKER,
      chainId: 11155111,
      tokenIn: USDC,
      tokenOut: USDT,
      amountIn: 2_500_000n,
      amountOut: 3_000_000n,
      expiry: 1_900_000_000n,
      nonce: 42n,
    })).toBe('0x0e8017ac6ce4aa018060b73de9668b2537ab1c35e6ff2663141978356307ea67');
  });
});
