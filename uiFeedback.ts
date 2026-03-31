export const compactUiText = (value: string | null | undefined, maxLength = 160): string => {
  if (!value) return '';
  const normalized = value.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, Math.max(0, maxLength - 3))}...`;
};

export const normalizeUiError = (
  value: unknown,
  fallback = 'Action failed',
  maxLength = 120,
): string => {
  const text = typeof value === 'string' ? value : fallback;
  const normalized = text.replace(/\s+/g, ' ').trim();
  const lowered = normalized.toLowerCase();

  if (!normalized) return fallback;
  if (lowered.includes('user rejected') || lowered.includes('user denied') || lowered.includes('rejected the request')) {
    return 'Request rejected';
  }
  if (lowered.includes('insufficient')) {
    return 'Insufficient balance';
  }
  if (lowered.includes('deadline')) {
    return 'Deadline invalid';
  }
  if (lowered.includes('connect wallet')) {
    return 'Connect wallet first';
  }
  if (lowered.includes('no wallet found')) {
    return 'Wallet not found';
  }
  if (lowered.includes('rpc not initialized')) {
    return 'RPC not initialized';
  }
  if (lowered.startsWith('http ')) {
    return 'Request failed';
  }

  return compactUiText(normalized, maxLength);
};
