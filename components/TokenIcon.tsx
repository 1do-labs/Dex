"use client";

import React, { useMemo, useState } from 'react';
import { getAddress } from 'viem';

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

const normalizeLogo = (logo?: string) => {
  if (!logo) return '';
  if (!logo.startsWith('http') && !logo.startsWith('ipfs://') && !logo.startsWith('data:') && !logo.startsWith('/')) {
    return '';
  }
  if (logo.startsWith('ipfs://')) {
    return `https://ipfs.io/ipfs/${logo.slice('ipfs://'.length)}`;
  }
  return logo;
};

const buildTrustWalletLogo = (address?: string) => {
  if (!address || address.toLowerCase() === ZERO_ADDRESS) return '';
  try {
    const checksum = getAddress(address);
    return `https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/${checksum}/logo.png`;
  } catch {
    return '';
  }
};

const TokenIcon = ({
  logo,
  label,
  address,
  className = 'w-6 h-6 md:w-8 md:h-8',
  size,
}: {
  logo?: string;
  label?: string;
  address?: string;
  className?: string;
  size?: number;
}) => {
  const [error, setError] = useState(false);

  const isGlyph = Boolean(
    logo &&
      !logo.startsWith('http') &&
      !logo.startsWith('ipfs://') &&
      !logo.startsWith('data:') &&
      !logo.startsWith('/'),
  );

  if (isGlyph) {
    return (
      <span
        className={`inline-flex items-center justify-center ${className}`}
        style={size ? { width: size, height: size, fontSize: size * 0.9 } : undefined}
      >
        {logo}
      </span>
    );
  }

  const resolvedLogo = useMemo(() => {
    const normalized = normalizeLogo(logo);
    if (normalized) return normalized;
    return buildTrustWalletLogo(address);
  }, [logo, address]);

  const isOnedoLogo = resolvedLogo === '/icon.svg';
  const imgClassName = isOnedoLogo
    ? 'rounded-full object-contain bg-white p-0.5 box-border shadow-sm ring-1 ring-black/5'
    : 'rounded-full object-cover bg-white shadow-sm ring-1 ring-black/5';

  if (!resolvedLogo || error) {
    const fallbackLabel = label ? label.slice(0, 1) : '?';
    return (
      <span
        className={`inline-flex items-center justify-center rounded-full bg-indigo-800/60 text-indigo-100 font-black ${className}`}
        style={size ? { width: size, height: size, fontSize: size * 0.5 } : undefined}
      >
        {fallbackLabel}
      </span>
    );
  }

  return (
    <img
      src={resolvedLogo}
      alt={label || 'Token'}
      className={`${imgClassName} ${className}`}
      style={size ? { width: size, height: size } : undefined}
      onError={() => setError(true)}
    />
  );
};

export default TokenIcon;
