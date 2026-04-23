'use client';

import React, { ReactNode, useMemo, useState } from 'react';
import { WagmiProvider } from 'wagmi';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RainbowKitProvider, lightTheme } from '@rainbow-me/rainbowkit';
import { sepolia } from 'wagmi/chains';
import { wagmiConfig } from '../web3';
import { WalletAvatar } from '../components/web3/WalletAvatar';

export default function Web3Provider({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  const theme = useMemo(
    () =>
      lightTheme({
        accentColor: '#00f0ff',
        accentColorForeground: '#0b1224',
      }),
    [],
  );

  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider initialChain={sepolia} theme={theme} avatar={WalletAvatar}>
          {children}
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
