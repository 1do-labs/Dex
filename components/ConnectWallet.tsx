"use client";

import React from 'react';
import { ConnectButton } from '@rainbow-me/rainbowkit';
import Activate7702Button from './Activate7702Button';

export default function ConnectWallet({ className }: { className?: string }) {
  return (
    <div className={className}>
      <div className="flex items-center gap-2">
        <Activate7702Button />
        <ConnectButton
          chainStatus={{ smallScreen: 'icon', largeScreen: 'full' }}
          accountStatus={{ smallScreen: 'avatar', largeScreen: 'full' }}
          showBalance={{ smallScreen: false, largeScreen: true }}
        />
      </div>
    </div>
  );
}
