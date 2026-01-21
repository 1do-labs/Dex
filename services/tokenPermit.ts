import {
  Address,
  decodeFunctionResult,
  encodeFunctionData,
  getAddress,
  hashTypedData,
  toHex,
} from 'viem';
import { wrapMossSignature } from './offchainOrders';

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

const RUN_LOGIC_ABI = [
  {
    type: 'function',
    name: 'runLogic',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'logic', type: 'address' },
      { name: 'data', type: 'bytes' },
    ],
    outputs: [
      { name: 'success', type: 'bool' },
      { name: 'result', type: 'bytes' },
    ],
  },
] as const;

const TOKEN_MANAGE_ABI = [
  {
    type: 'function',
    name: 'tokenPermitNonce',
    stateMutability: 'view',
    inputs: [
      { name: 'asset', type: 'address' },
      { name: 'spender', type: 'address' },
    ],
    outputs: [{ name: '', type: 'uint256' }],
  },
] as const;

const PERMIT_TYPE_FIELDS = [
  { name: 'wallet', type: 'address' },
  { name: 'asset', type: 'address' },
  { name: 'spender', type: 'address' },
  { name: 'value', type: 'uint256' },
  { name: 'nonce', type: 'uint256' },
  { name: 'deadline', type: 'uint256' },
] as const;

const EIP712_DOMAIN_FIELDS = [
  { name: 'name', type: 'string' },
  { name: 'version', type: 'string' },
  { name: 'chainId', type: 'uint256' },
  { name: 'verifyingContract', type: 'address' },
] as const;

const PERMIT_PRIMARY_TYPE = 'Permit' as const;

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

const readModuleView = async ({
  publicClient,
  wallet,
  logic,
  data,
}: {
  publicClient: any;
  wallet: Address;
  logic: Address;
  data: `0x${string}`;
}): Promise<`0x${string}`> => {
  const payload = encodeFunctionData({
    abi: RUN_LOGIC_ABI,
    functionName: 'runLogic',
    args: [logic, data],
  });
  const res = await publicClient.call({ to: wallet, data: payload });
  let rawHex: `0x${string}`;
  if (typeof res === 'string') {
    rawHex = res as `0x${string}`;
  } else if (res && typeof res === 'object' && 'data' in res && typeof res.data === 'string') {
    rawHex = res.data as `0x${string}`;
  } else if (res instanceof Uint8Array) {
    rawHex = toHex(res) as `0x${string}`;
  } else {
    throw new Error('Module call failed (unknown return type)');
  }
  if (!rawHex || rawHex === '0x') {
    throw new Error('Module call failed (empty return)');
  }
  const decoded = decodeFunctionResult({
    abi: RUN_LOGIC_ABI,
    functionName: 'runLogic',
    data: rawHex,
  }) as [boolean, `0x${string}`];
  if (!decoded[0]) throw new Error('Module call failed');
  return decoded[1];
};

export const signTokenPermit = async ({
  buyerWallet,
  asset,
  spender,
  value,
  nonceOverride,
  deadline,
  chainId,
  tokenManageLogic,
  publicClient,
  ownerProvider,
}: {
  buyerWallet: Address;
  asset: Address;
  spender: Address;
  value: bigint;
  nonceOverride?: bigint;
  deadline: bigint;
  chainId: number;
  tokenManageLogic: Address;
  publicClient: any;
  ownerProvider: any;
}): Promise<{ signature: `0x${string}`; digest: `0x${string}`; nonce: bigint }> => {
  if (!publicClient) throw new Error('RPC not initialized');
  if (!tokenManageLogic || tokenManageLogic === ZERO_ADDRESS) {
    throw new Error('TokenManage config missing');
  }
  if (!ownerProvider || typeof ownerProvider.request !== 'function') {
    throw new Error('Wallet does not support typed data signing');
  }

  const nonce =
    nonceOverride ??
    (await getTokenPermitNonce({
      buyerWallet,
      asset,
      spender,
      tokenManageLogic,
      publicClient,
    }));

  const domain = {
    name: 'Moss TokenManage Permit',
    version: '1',
    chainId,
    verifyingContract: buyerWallet,
  } as const;
  const message = {
    wallet: buyerWallet,
    asset,
    spender,
    value,
    nonce,
    deadline,
  } as const;
  const typedData = {
    domain,
    types: { EIP712Domain: EIP712_DOMAIN_FIELDS, Permit: PERMIT_TYPE_FIELDS } as const,
    primaryType: PERMIT_PRIMARY_TYPE,
    message,
  };

  const accounts = (await ownerProvider.request({
    method: 'eth_accounts',
  })) as string[];
  const signer = accounts?.[0]
    ? getAddress(accounts[0])
    : getAddress(
        ((await ownerProvider.request({
          method: 'eth_requestAccounts',
        })) as string[])[0],
      );

  const payload = serializeTypedDataV4(typedData);
  let signature: string;
  try {
    signature = (await ownerProvider.request({
      method: 'eth_signTypedData_v4',
      params: [signer, payload],
    })) as string;
  } catch (err) {
    const innerHash = hashTypedData({
      domain,
      types: typedData.types,
      primaryType: PERMIT_PRIMARY_TYPE,
      message,
    });
    const outerTypedData = {
      domain: {
        name: 'Moss Smart Wallet',
        version: '1',
        chainId,
        verifyingContract: buyerWallet,
      },
      types: {
        EIP712Domain: EIP712_DOMAIN_FIELDS,
        MossAccountOSMessage: [{ name: 'hash', type: 'bytes32' }],
      } as const,
      primaryType: 'MossAccountOSMessage' as const,
      message: { hash: innerHash },
    };
    const outerPayload = serializeTypedDataV4(outerTypedData);
    signature = (await ownerProvider.request({
      method: 'eth_signTypedData_v4',
      params: [signer, outerPayload],
    })) as string;
  }

  const digest = hashTypedData({
    domain,
    types: { Permit: PERMIT_TYPE_FIELDS } as const,
    primaryType: PERMIT_PRIMARY_TYPE,
    message,
  });

  const normalizedSig = signature.startsWith('0x')
    ? (signature as `0x${string}`)
    : (`0x${signature}` as `0x${string}`);
  const wrappedSignature =
    normalizedSig.length === 132 ? wrapMossSignature(normalizedSig) : normalizedSig;

  return {
    signature: wrappedSignature as `0x${string}`,
    digest: digest as `0x${string}`,
    nonce,
  };
};

export const getTokenPermitNonce = async ({
  buyerWallet,
  asset,
  spender,
  tokenManageLogic,
  publicClient,
}: {
  buyerWallet: Address;
  asset: Address;
  spender: Address;
  tokenManageLogic: Address;
  publicClient: any;
}): Promise<bigint> => {
  if (!publicClient) throw new Error('RPC not initialized');
  if (!tokenManageLogic || tokenManageLogic === ZERO_ADDRESS) {
    throw new Error('TokenManage config missing');
  }
  const nonceData = encodeFunctionData({
    abi: TOKEN_MANAGE_ABI,
    functionName: 'tokenPermitNonce',
    args: [asset, spender],
  });
  const rawNonce = await readModuleView({
    publicClient,
    wallet: buyerWallet,
    logic: tokenManageLogic,
    data: nonceData,
  });
  return decodeFunctionResult({
    abi: TOKEN_MANAGE_ABI,
    functionName: 'tokenPermitNonce',
    data: rawNonce,
  }) as bigint;
};
