import { Token, Order, ChartDataPoint, Market } from './types';
import { RUNTIME_CONFIG } from './runtimeConfig';

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

export const TOKEN_LOGOS: Record<string, string> = {
  ETH: 'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/info/logo.png',
  WETH: 'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2/logo.png',
  USDC: 'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48/logo.png',
  USDT: 'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0xdAC17F958D2ee523a2206206994597C13D831ec7/logo.png',
  '1DO': '/icon.svg',
  ONEDO: '/icon.svg',
};

export const getTokenLogo = (symbol?: string) =>
  symbol ? TOKEN_LOGOS[symbol.toUpperCase()] : undefined;

export const TOKENS: Token[] = [
  {
    symbol: 'ETH',
    name: 'Ether',
    address: ZERO_ADDRESS,
    decimals: 18,
    color: 'bg-slate-500',
    textColor: 'text-slate-100',
    icon: getTokenLogo('ETH'),
  },
  {
    symbol: 'WETH',
    name: 'Wrapped Ether',
    address: RUNTIME_CONFIG.CONTRACTS.weth !== ZERO_ADDRESS ? RUNTIME_CONFIG.CONTRACTS.weth : undefined,
    decimals: 18,
    color: 'bg-purple-500',
    textColor: 'text-purple-100',
    icon: getTokenLogo('WETH'),
  },
  {
    symbol: 'USDC',
    name: 'USD Coin',
    address: RUNTIME_CONFIG.CONTRACTS.usdc,
    decimals: 6,
    color: 'bg-green-500',
    textColor: 'text-green-100',
    icon: getTokenLogo('USDC'),
  },
  {
    symbol: 'USDT',
    name: 'Tether USDt',
    address: RUNTIME_CONFIG.CONTRACTS.usdt,
    decimals: 6,
    color: 'bg-blue-500',
    textColor: 'text-blue-100',
    icon: getTokenLogo('USDT'),
  },
];

export const POPULAR_PAIRS = [
  { base: 'ETH', quote: 'USDC' },
  { base: 'ETH', quote: 'USDT' },
  { base: 'WETH', quote: 'USDC' },
  { base: 'USDC', quote: 'USDT' },
];

export type MarketPair = {
  base: string;
  quote: string;
};

// Helper to determine Base/Quote priority
const QUOTE_PRIORITY = ['USDC', 'USDT'];

const buildMarketPairs = () => {
  const seen = new Set<string>();
  const pairs: MarketPair[] = [];
  for (let i = 0; i < TOKENS.length; i += 1) {
    for (let j = i + 1; j < TOKENS.length; j += 1) {
      const resolved = resolvePair(TOKENS[i], TOKENS[j]);
      const key = `${resolved.base.symbol}-${resolved.quote.symbol}`;
      if (seen.has(key)) continue;
      seen.add(key);
      pairs.push({
        base: resolved.base.symbol,
        quote: resolved.quote.symbol,
      });
    }
  }
  return pairs;
};

export const ALL_MARKET_PAIRS = buildMarketPairs();

export function resolvePair(t1: Token, t2: Token) {
  const p1 = QUOTE_PRIORITY.indexOf(t1.symbol);
  const p2 = QUOTE_PRIORITY.indexOf(t2.symbol);
  
  // If both are not in priority list, alpha sort
  if (p1 === -1 && p2 === -1) {
    return t1.symbol < t2.symbol ? { base: t1, quote: t2, inverted: false } : { base: t2, quote: t1, inverted: true };
  }
  
  // If one is in priority list, it is likely the quote (higher index = better quote?)
  // Actually usually Stablecoins (USDC) are quotes. So index 0 (USDC) is best quote.
  // Let's say: If t1 is USDC, t1 is quote.
  if (t1.symbol === 'USDC') return { base: t2, quote: t1, inverted: true };
  if (t2.symbol === 'USDC') return { base: t1, quote: t2, inverted: false };

  // If t1 is WETH and t2 is BTC. BTC/WETH or WETH/BTC? Usually WETH/BTC. 
  // Let's just default to logic: 
  return { base: t1, quote: t2, inverted: false };
}

export const generateMockMarket = (base: Token, quote: Token): Market => {
  // Generate a deterministic pseudo-random price based on symbols
  const seed = base.symbol.length + quote.symbol.length;
  let basePrice = 1;
  
  if (base.symbol === 'USDC') basePrice = 1;
  else if (base.symbol === 'USDT') basePrice = 1.01; // slight spread vs USDC

  let quotePrice = 1;
  if (quote.symbol === 'USDC') quotePrice = 1;
  if (quote.symbol === 'USDT') quotePrice = 1.01;

  const price = basePrice / quotePrice;
  
  return {
    id: `${base.symbol}-${quote.symbol}`,
    base,
    quote,
    price: price,
    change: (seed % 10) - 5 // Random change between -5% and +5%
  };
};

const generateAddress = () => {
  const chars = '0123456789ABCDEF';
  let addr = '0x';
  for (let i = 0; i < 4; i++) addr += chars[Math.floor(Math.random() * 16)];
  addr += '...';
  for (let i = 0; i < 4; i++) addr += chars[Math.floor(Math.random() * 16)];
  return addr;
};

const generateId = () => {
  return '#' + Math.floor(1000 + Math.random() * 9000).toString();
};

export const generateOrderBook = (marketPrice: number): { asks: Order[], bids: Order[] } => {
  const asks: Order[] = [];
  const bids: Order[] = [];
  
  // Increased count to 60 to support maximum view settings
  for (let i = 1; i <= 60; i++) {
    const spread = marketPrice * 0.0005 * i; // Tighter spread for more orders
    const askPrice = marketPrice + spread;
    const bidPrice = marketPrice - spread;
    
    asks.push({
      id: generateId(),
      maker: generateAddress(),
      price: askPrice,
      amount: Math.random() * 5 + 0.1,
      total: askPrice * (Math.random() * 5 + 0.1),
      type: 'ask'
    });
    
    bids.push({
      id: generateId(),
      maker: generateAddress(),
      price: bidPrice,
      amount: Math.random() * 5 + 0.1,
      total: bidPrice * (Math.random() * 5 + 0.1),
      type: 'bid'
    });
  }
  
  return { asks: asks.reverse(), bids };
};

export const generateChartData = (basePrice: number): ChartDataPoint[] => {
  const data: ChartDataPoint[] = [];
  let price = basePrice;
  // Increased data points for smoother looking chart
  for (let i = 0; i < 50; i++) {
    price = price * (1 + (Math.random() * 0.06 - 0.03));
    data.push({
      time: `${10 + Math.floor(i/4)}:${(i%4)*15}`.replace(/:0$/, ':00'),
      value: price
    });
  }
  return data;
};
