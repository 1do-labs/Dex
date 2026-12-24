import { describe, expect, it } from 'vitest';
import { zeroAddress } from 'viem';
import { signOffchainOrder } from './offchainOrders';
import { pqAccounts, RUNTIME_CONFIG } from '../runtimeConfig';

const owner = '0x1111111111111111111111111111111111111111';
const order = {
  tokenIn: RUNTIME_CONFIG.CONTRACTS.usdc, tokenOut: zeroAddress,
  amountIn: 100n, amountOut: 20n, expiry: 123n, nonce: 999n,
  chainId: RUNTIME_CONFIG.CHAIN_ID,
};
describe('maker signatures', () => {
  it.each([owner, pqAccounts[0]] as const)('uses the correct wallet RPC for %s', async (maker) => {
    const calls: string[] = [];
    const ownerProvider = { async request({method}: {method: string}) {
      calls.push(method);
      if (method === 'eth_accounts') return [owner];
      if (method === 'eth_chainId') return order.chainId;
      return '0xab';
    } };
    const result = await signOffchainOrder({ ...order, maker, ownerProvider });
    expect(result.typedData.domain.verifyingContract).toBe(maker);
    expect(calls.at(-1)).toBe(maker === owner ? 'eth_signTypedData_v4' : 'onedo_signApp');
  });
  it('fails before signing on another chain', async () => {
    const ownerProvider = { async request({ method }: {method: string}) {
      if (method === 'eth_accounts') return [owner];
      if (method === 'eth_chainId') return 1;
      throw new Error('unexpected signing');
    }};
    await expect(signOffchainOrder({ ...order, ownerProvider, maker: pqAccounts[0] })).rejects.toThrow('Switch');
  });
});
