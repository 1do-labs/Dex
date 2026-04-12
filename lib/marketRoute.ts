import { getAddress, isAddress } from 'viem';
import { TOKENS, resolvePair } from '../constants';
import type { Token } from '../types';

const normalizeSymbol = (value: string) => value.trim().toUpperCase();

const normalizedTokenAddress = (token?: Token | null) => {
  if (!token?.address || !isAddress(token.address)) return null;
  return getAddress(token.address);
};

export const hasUniqueTokenSymbol = (token: Token) => {
  const symbol = normalizeSymbol(token.symbol);
  return TOKENS.filter((entry) => normalizeSymbol(entry.symbol) === symbol).length === 1;
};

export const resolveTokenRef = (value?: string | null): Token | null => {
  if (!value) return null;

  if (isAddress(value)) {
    const checksum = getAddress(value);
    return TOKENS.find((token) => normalizedTokenAddress(token) === checksum) ?? null;
  }

  const symbol = normalizeSymbol(value);
  return TOKENS.find((token) => normalizeSymbol(token.symbol) === symbol) ?? null;
};

export const buildTradeMarketId = (baseToken: Token, quoteToken: Token) => {
  const readable = hasUniqueTokenSymbol(baseToken) && hasUniqueTokenSymbol(quoteToken);
  if (readable) {
    return `${baseToken.symbol}-${quoteToken.symbol}`;
  }

  const baseRef = normalizedTokenAddress(baseToken) ?? baseToken.symbol;
  const quoteRef = normalizedTokenAddress(quoteToken) ?? quoteToken.symbol;
  return `${baseRef}-${quoteRef}`;
};

export const buildTradeHref = (baseToken: Token, quoteToken: Token) => {
  return `/trade/${buildTradeMarketId(baseToken, quoteToken)}`;
};

export const parseMarketId = (marketId: string) => {
  const [left, right, ...rest] = marketId.split('-');
  if (!left || !right || rest.length > 0) {
    return null;
  }

  const leftToken = resolveTokenRef(left);
  const rightToken = resolveTokenRef(right);
  if (!leftToken || !rightToken) {
    return null;
  }

  const resolved = resolvePair(leftToken, rightToken);
  return {
    baseToken: resolved.base,
    quoteToken: resolved.quote,
    inverted: resolved.inverted,
    canonicalMarketId: buildTradeMarketId(resolved.base, resolved.quote),
    canonicalHref: buildTradeHref(resolved.base, resolved.quote),
  };
};
