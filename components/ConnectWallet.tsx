"use client";

import React, { useEffect, useState } from 'react';
import { ConnectButton } from '@rainbow-me/rainbowkit';

export default function ConnectWallet({ className }: { className?: string }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  return (
    <div className={className}>
      <div className="flex items-center gap-2">
        <ConnectButton
          chainStatus={{ smallScreen: 'icon', largeScreen: 'full' }}
          accountStatus={{ smallScreen: 'avatar', largeScreen: 'full' }}
          showBalance={{ smallScreen: false, largeScreen: true }}
        />
        {!mounted ? null : null}
      </div>
    </div>
  );
}
