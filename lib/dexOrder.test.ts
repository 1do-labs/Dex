import { describe, expect, it } from 'vitest';
import { getAddress } from 'viem';

import {
  ZERO_ADDRESS,
  buildDexContractOrder,
  buildDexTypedData,
  getDexCancelFunctionName,
  getDexFillFunctionName,
  getDexOrderKind,
  hashDexOrder,
  hashDexSettlementOrder,
} from './dexOrder';

const MAKER = getAddress('0xe6538f3931543d1561d0495d0f4a35f63e4cff67');
const USDC = getAddress('0x9d4b951592c31dc042efdc4e1f8ae00718b96fe1');
const USDT = getAddress('0xdd7468f993c52fcf43cef80c9a4e042de4920f2d');

describe('dexOrder', () => {
  it('classifies the three supported order kinds', () => {
    expect(getDexOrderKind(USDC, USDT)).toBe('token_for_token');
    expect(getDexOrderKind(ZERO_ADDRESS, USDT)).toBe('native_for_token');
    expect(getDexOrderKind(USDT, ZERO_ADDRESS)).toBe('token_for_native');
  });

  it('rejects native/native orders', () => {
    expect(() => getDexOrderKind(ZERO_ADDRESS, ZERO_ADDRESS)).toThrow(
      'Dex does not support native/native orders',
    );
  });

  it('maps fill and cancel selectors to the specialized contract entrypoints', () => {
    expect(getDexFillFunctionName('token_for_token')).toBe('fillSignedTokenForTokenOrderAsBuyer');
    expect(getDexFillFunctionName('native_for_token')).toBe('fillSignedNativeForTokenOrderAsBuyer');
    expect(getDexFillFunctionName('token_for_native')).toBe('fillSignedTokenForNativeOrderAsBuyer');

    expect(getDexCancelFunctionName('token_for_token')).toBe('cancelSignedTokenForTokenOrder');
    expect(getDexCancelFunctionName('native_for_token')).toBe('cancelSignedNativeForTokenOrder');
    expect(getDexCancelFunctionName('token_for_native')).toBe('cancelSignedTokenForNativeOrder');
  });

  it('builds the current token/native contract order shape', () => {
    const contractOrder = buildDexContractOrder({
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
    const typed = buildDexTypedData({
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
    expect(typed.domain.name).toBe('Dex Order on 1Do');
    expect(typed.primaryType).toBe('TokenForTokenOrder');
    expect(hashDexOrder({
      maker: MAKER,
      chainId: 11155111,
      tokenIn: USDC,
      tokenOut: USDT,
      amountIn: 2_500_000n,
      amountOut: 3_000_000n,
      expiry: 1_900_000_000n,
      nonce: 42n,
    })).toBe('0x27a2207fa7bbffe956414c16e8824d5cf96e9b427f466b7912a575be1fc49f30');
  });

  it('uses the EIP-712 digest as the token/token settlement hash', () => {
    const order = {
      maker: MAKER,
      chainId: 11155111,
      tokenIn: USDC,
      tokenOut: USDT,
      amountIn: 1_000_000n,
      amountOut: 1_000_000n,
      expiry: 0n,
      nonce: 7n,
    };

    expect(hashDexSettlementOrder(order)).toBe(hashDexOrder(order));
  });

  it('uses the contract struct hash for native settlement events', () => {
    const order = {
      maker: MAKER,
      chainId: 11155111,
      tokenIn: USDC,
      tokenOut: ZERO_ADDRESS,
      amountIn: 1_000_000n,
      amountOut: 1_000_000_000_000_000n,
      expiry: 0n,
      nonce: 7n,
    };

    expect(hashDexSettlementOrder(order)).not.toBe(hashDexOrder(order));
  });
});
