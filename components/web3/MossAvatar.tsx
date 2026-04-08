'use client';

import { useId, useMemo } from 'react';
import type { AvatarComponent } from '@rainbow-me/rainbowkit';
import { useMossWalletMode } from '../../hooks/useMossWalletMode';

const fallbackPalette = [
  { color: '#f4d35e', emoji: '🦊' },
  { color: '#f4b6c2', emoji: '🎈' },
  { color: '#c0e4ff', emoji: '🦄' },
  { color: '#d4f5dd', emoji: '🐸' },
  { color: '#fde2e4', emoji: '🐼' },
  { color: '#d1c5ff', emoji: '🐙' },
  { color: '#ffe1a8', emoji: '🐻' },
  { color: '#fff1c9', emoji: '🐱' },
  { color: '#f8d5a3', emoji: '🐧' },
  { color: '#e0f7fa', emoji: '🐙' },
] as const;

const hashCode = (text: string) => {
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash << 5) - hash + text.charCodeAt(i);
    hash |= 0;
  }
  return hash;
};

const DefaultEmojiAvatar = ({
  size,
  address,
  ensImage,
}: {
  size: number;
  address?: string;
  ensImage?: string | null;
}) => {
  const { color, emoji } = useMemo(() => {
    const idx = Math.abs(hashCode((address ?? '').toLowerCase())) % fallbackPalette.length;
    return fallbackPalette[idx];
  }, [address]);

  if (ensImage) {
    return (
      <div
        style={{
          width: size,
          height: size,
          borderRadius: '50%',
          backgroundSize: 'cover',
          backgroundImage: `url(${ensImage})`,
          backgroundPosition: 'center',
        }}
      />
    );
  }

  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        backgroundColor: color,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: Math.max(12, size * 0.45),
      }}
    >
      {emoji}
    </div>
  );
};

export const MossAvatar: AvatarComponent = (props) => {
  const { size, address, ensImage } = props;
  const { isMossWallet } = useMossWalletMode();
  const maskId = useId();

  if (!isMossWallet) {
    return <DefaultEmojiAvatar size={size} address={address} ensImage={ensImage} />;
  }

  const dim = size;

  return (
    <svg
      width={dim}
      height={dim}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ filter: 'drop-shadow(0 3px 6px rgba(219,143,169,0.4))' }}
    >
      <defs>
        <mask id={maskId}>
          <rect width="40" height="40" fill="white" />
          <circle cx="16" cy="12" r="2" fill="black" />
        </mask>
      </defs>
      <rect x="11" y="6" width="18" height="16" rx="5" fill="black" mask={`url(#${maskId})`} />
      <path d="M7 38 C7 29 12 23 20 23 C28 23 33 29 33 38" fill="url(#bodyGradient)" />
      <path d="M9.5 37.5 C9.5 29.8 13.8 24.5 20 24.5 C26.2 24.5 30.5 29.8 30.5 37.5" fill="url(#bodyGradientMid)" opacity="0.7" />
      <path d="M12 36 C12 31 14.8 27.5 20 27.5 C25.2 27.5 28 31 28 36" fill="url(#bodyGradientInner)" opacity="0.8" />
      <defs>
        <linearGradient id="bodyGradient" x1="7" y1="23" x2="33" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fde2e7" />
          <stop offset="55%" stopColor="#f7b5c9" />
          <stop offset="100%" stopColor="#db8fa9" />
        </linearGradient>
        <linearGradient id="bodyGradientMid" x1="9.5" y1="24.5" x2="30.5" y2="37.5" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fbe3ea" />
          <stop offset="65%" stopColor="#f3a3bd" />
          <stop offset="100%" stopColor="#db8fa9" />
        </linearGradient>
        <linearGradient id="bodyGradientInner" x1="12" y1="27.5" x2="28" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffd4e0" />
          <stop offset="60%" stopColor="#f58fb5" />
          <stop offset="100%" stopColor="#d36394" />
        </linearGradient>
      </defs>
    </svg>
  );
};
