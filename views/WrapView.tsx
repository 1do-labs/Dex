"use client";

import React, { useEffect, useMemo, useState } from 'react';
import { useAccount, usePublicClient, useWriteContract } from 'wagmi';
import { formatUnits, getAddress, parseUnits } from 'viem';
import Button from '../components/Button';
import Card from '../components/Card';
import { RUNTIME_CONFIG } from '../runtimeConfig';
import { compactUiText } from '../uiFeedback';
import { useWalletBalance } from '../hooks/useWalletBalance';

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';
const EXPLORER_BASE =
  RUNTIME_CONFIG.CHAIN_ID === 11155111
    ? 'https://sepolia.etherscan.io'
    : RUNTIME_CONFIG.CHAIN_ID === 1
      ? 'https://etherscan.io'
      : null;

const WETH_ABI = [
  {
    type: 'function',
    name: 'deposit',
    stateMutability: 'payable',
    inputs: [],
    outputs: [],
  },
  {
    type: 'function',
    name: 'withdraw',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'wad', type: 'uint256' }],
    outputs: [],
  },
] as const;

const trimDecimals = (value: string, maxDecimals = 6) => {
  if (!value.includes('.')) return value;
  const [whole, fraction = ''] = value.split('.');
  const trimmed = fraction.slice(0, maxDecimals);
  return trimmed ? `${whole}.${trimmed}` : whole;
};

const formatBalance = (value?: bigint, decimals = 18) => {
  if (value === undefined || value === null) return '--';
  const parsed = Number.parseFloat(formatUnits(value, decimals));
  if (Number.isNaN(parsed)) return '--';
  return parsed.toFixed(6);
};

const WrapView: React.FC = () => {
  const { address: account, chainId, isConnected, connector } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const [mounted, setMounted] = useState(false);
  const [mode, setMode] = useState<'wrap' | 'unwrap'>('wrap');
  const [amount, setAmount] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [status, setStatus] = useState<{ type: 'success' | 'error' | 'info'; text: string; txHash?: `0x${string}` } | null>(null);

  const wethAddress = RUNTIME_CONFIG.CONTRACTS.weth;
  const hasWeth = Boolean(wethAddress && wethAddress !== ZERO_ADDRESS);
  const normalizedAccount = account ? getAddress(account) : undefined;

  const ethBalanceQuery = useWalletBalance({
    account: normalizedAccount,
    connector,
    publicClient: publicClient ?? undefined,
    enabled: Boolean(normalizedAccount),
  });

  const wethBalanceQuery = useWalletBalance({
    account: normalizedAccount,
    tokenAddress: hasWeth ? wethAddress : undefined,
    decimals: 18,
    connector,
    publicClient: publicClient ?? undefined,
    enabled: Boolean(normalizedAccount && hasWeth),
  });

  const ethBalanceDisplay = useMemo(
    () => formatBalance(ethBalanceQuery.data?.value, ethBalanceQuery.data?.decimals ?? 18),
    [ethBalanceQuery.data]
  );

  const wethBalanceDisplay = useMemo(
    () => formatBalance(wethBalanceQuery.data?.value, wethBalanceQuery.data?.decimals ?? 18),
    [wethBalanceQuery.data]
  );

  const receiveAmount = amount && Number.parseFloat(amount) > 0 ? amount : '0.00';
  const isReady = mounted;
  const isConnectedReady = isReady && isConnected;
  const actionLabel = !isConnectedReady
    ? 'Connect Wallet'
    : mode === 'wrap'
      ? 'Wrap ETH'
      : 'Unwrap WETH';

  const balanceLabel = isReady
    ? mode === 'wrap'
      ? ethBalanceDisplay
      : wethBalanceDisplay
    : '--';
  const balanceToken = mode === 'wrap' ? 'ETH' : 'WETH';
  const receiveToken = mode === 'wrap' ? 'WETH' : 'ETH';

  const parsedAmountWei = useMemo(() => {
    if (!amount) return null;
    try {
      return parseUnits(amount, 18);
    } catch {
      return null;
    }
  }, [amount]);

  const availableBalance = mode === 'wrap' ? ethBalanceQuery.data?.value : wethBalanceQuery.data?.value;
  const hasEnoughBalance = parsedAmountWei && availableBalance !== undefined
    ? parsedAmountWei <= availableBalance
    : true;
  const balanceError = amount && parsedAmountWei && availableBalance !== undefined && !hasEnoughBalance
    ? `Insufficient ${balanceToken} balance.`
    : null;

  useEffect(() => {
    setMounted(true);
  }, []);

  const handleMax = () => {
    const balance = mode === 'wrap' ? ethBalanceQuery.data : wethBalanceQuery.data;
    if (!balance) return;
    const trimmed = trimDecimals(formatUnits(balance.value, balance.decimals ?? 18));
    setAmount(trimmed);
    setStatus(null);
  };

  const handleSubmit = async () => {
    if (!isConnected || !normalizedAccount) {
      setStatus({ type: 'error', text: 'Connect wallet to continue.' });
      return;
    }
    if (!hasWeth) {
      setStatus({ type: 'error', text: 'WETH contract not configured.' });
      return;
    }
    if (!publicClient) {
      setStatus({ type: 'error', text: 'RPC not initialized.' });
      return;
    }

    if (!parsedAmountWei || parsedAmountWei <= 0n) {
      setStatus({ type: 'error', text: 'Enter a valid amount.' });
      return;
    }
    if (availableBalance !== undefined && parsedAmountWei > availableBalance) {
      setStatus({ type: 'error', text: `Insufficient ${balanceToken} balance.` });
      return;
    }

    setIsProcessing(true);
    setStatus({ type: 'info', text: mode === 'wrap' ? 'Wrapping ETH...' : 'Unwrapping WETH...' });
    try {
      const txHash = await writeContractAsync({
        account: normalizedAccount,
        address: wethAddress,
        abi: WETH_ABI,
        chainId: chainId ?? RUNTIME_CONFIG.CHAIN_ID,
        functionName: mode === 'wrap' ? 'deposit' : 'withdraw',
        args: mode === 'wrap' ? [] : [parsedAmountWei],
        value: mode === 'wrap' ? parsedAmountWei : undefined,
      } as any);

      const receipt = await publicClient.waitForTransactionReceipt({
        hash: txHash as `0x${string}`,
      });

      setStatus({
        type: 'success',
        text: `Confirmed in block ${receipt.blockNumber.toString()}.`,
        txHash: txHash as `0x${string}`,
      });
      setAmount('');
      ethBalanceQuery.refetch();
      wethBalanceQuery.refetch();
    } catch (err: any) {
      setStatus({
        type: 'error',
        text: err?.shortMessage || err?.message || 'Transaction failed.',
      });
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <main className="max-w-5xl mx-auto px-4 py-10 md:py-14 space-y-8">
      <div className="text-center space-y-3">
        <div className="inline-flex items-center gap-2 px-4 py-1.5 bg-indigo-900/50 border-2 border-indigo-700 rounded-full text-peer-cyan font-black text-xs md:text-sm uppercase tracking-widest animate-fade-in">
          🔁 ETH ⇄ WETH
        </div>
        <h1 className="text-3xl sm:text-5xl font-black tracking-tight">Wrap ETH for PeerDex</h1>
        <p className="text-indigo-300 font-bold text-sm sm:text-base max-w-2xl mx-auto">
          1:1 conversion with instant settlement. Use WETH to place orders and trade without custody.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card title="Wrap / Unwrap" icon="🧱" color="bg-peer-cyan" className="min-h-[420px]">
          <div className="flex gap-2">
            <button
              onClick={() => {
                setMode('wrap');
                setStatus(null);
              }}
              className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-widest border-b-4 active:border-b-0 active:translate-y-1 transition-all ${
                mode === 'wrap'
                  ? 'bg-peer-cyan border-cyan-700 text-indigo-900'
                  : 'bg-indigo-800 border-indigo-950 text-indigo-300 hover:bg-indigo-700 hover:text-white'
              }`}
            >
              Wrap ETH
            </button>
            <button
              onClick={() => {
                setMode('unwrap');
                setStatus(null);
              }}
              className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-widest border-b-4 active:border-b-0 active:translate-y-1 transition-all ${
                mode === 'unwrap'
                  ? 'bg-peer-pink border-pink-800 text-white'
                  : 'bg-indigo-800 border-indigo-950 text-indigo-300 hover:bg-indigo-700 hover:text-white'
              }`}
            >
              Unwrap WETH
            </button>
          </div>

          <div className="mt-6 bg-indigo-900/40 p-4 rounded-2xl border-4 border-indigo-800">
            <div className="flex justify-between text-[10px] text-indigo-300 font-black uppercase tracking-widest mb-2">
              <span>You send</span>
              <button
                onClick={handleMax}
                className="text-indigo-400 hover:text-peer-cyan underline decoration-dotted"
              >
                Bal: {balanceLabel} {balanceToken}
              </button>
            </div>
            <div className="flex items-center gap-3">
              <input
                value={amount}
                onChange={(e) => {
                  const next = e.target.value;
                  if (/^\d*\.?\d*$/.test(next)) {
                    setAmount(next);
                    setStatus(null);
                  }
                }}
                placeholder="0.00"
                className="w-full bg-transparent text-white font-mono text-2xl font-black focus:outline-none placeholder-indigo-700"
              />
              <span className="px-3 py-2 rounded-xl text-xs font-black bg-indigo-800 border-2 border-indigo-700">
                {balanceToken}
              </span>
            </div>
          </div>

          <div className="mt-4 bg-indigo-950/30 p-4 rounded-2xl border-2 border-dashed border-indigo-800/50">
            <div className="flex justify-between text-[10px] text-indigo-400 uppercase font-black tracking-widest mb-1">
              <span>You receive</span>
              <span>{receiveToken}</span>
            </div>
            <div className="text-right font-mono text-3xl font-black text-peer-lime drop-shadow-md">
              {receiveAmount}
            </div>
          </div>

          <div className="mt-4 text-xs text-indigo-400 font-bold flex items-center justify-between">
            <span>Rate</span>
            <span>1 ETH = 1 WETH</span>
          </div>

          <div className="mt-6 flex flex-col gap-3">
            {isConnectedReady && balanceLabel !== '--' ? (
              <div className="text-[11px] text-indigo-400 font-bold">
                Wrapping uses your 1do wallet balance. Make sure your wallet has ETH.
              </div>
            ) : null}
            {balanceError && (
              <div className="text-[11px] text-peer-pink font-bold">
                {compactUiText(balanceError, 120)}
              </div>
            )}
            {status && (
              <div className="p-3 bg-indigo-900/80 rounded-xl text-xs font-bold border-2 border-indigo-700 shadow-lg animate-fade-in break-words">
                <div className="flex items-center justify-between gap-3">
                  <div
                    className={
                      status.type === 'success'
                        ? 'min-w-0 text-peer-lime'
                        : status.type === 'error'
                          ? 'min-w-0 text-peer-pink'
                          : 'min-w-0 text-indigo-200'
                    }
                  >
                    {compactUiText(status.text, 140)}
                  </div>
                  {status.txHash && EXPLORER_BASE ? (
                    <button
                      type="button"
                      onClick={() => window.open(`${EXPLORER_BASE}/tx/${status.txHash}`, '_blank', 'noopener,noreferrer')}
                      className="shrink-0 rounded-full bg-white px-3 py-1 text-[10px] font-black uppercase tracking-widest text-indigo-900 hover:bg-indigo-100"
                    >
                      View
                    </button>
                  ) : null}
                </div>
              </div>
            )}

            <Button
              fullWidth
              size="lg"
              variant={mode === 'wrap' ? 'primary' : 'secondary'}
              onClick={handleSubmit}
              disabled={
                !mounted
                || isProcessing
                || !hasWeth
                || !isConnected
                || !parsedAmountWei
                || !hasEnoughBalance
              }
              className="py-4 shadow-xl uppercase tracking-widest font-black text-base border-b-8 active:border-b-0 active:translate-y-2 rounded-2xl"
            >
              {isProcessing ? 'Processing...' : actionLabel}
            </Button>
          </div>
        </Card>

        <Card title="Notes" icon="📌" color="bg-peer-pink" className="min-h-[420px]">
          <div className="space-y-4 text-sm text-indigo-200 font-bold leading-relaxed">
            <div className="bg-indigo-900/40 p-4 rounded-2xl border-2 border-indigo-800">
              WETH is just wrapped ETH. Wrapping and unwrapping are always 1:1.
            </div>
            <div className="bg-indigo-900/40 p-4 rounded-2xl border-2 border-indigo-800">
              You stay in control of funds with self-custody. Gas fees apply for on-chain actions.
            </div>
            <div className="bg-indigo-900/40 p-4 rounded-2xl border-2 border-indigo-800">
              Contract: {hasWeth ? `${wethAddress.slice(0, 6)}...${wethAddress.slice(-4)}` : 'Not configured'}
            </div>
          </div>
        </Card>
      </div>
    </main>
  );
};

export default WrapView;
