import { Token, Order, ChartDataPoint, Market } from './types';
import { MOSS_CONFIG } from './mossConfig';

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

export const TOKENS: Token[] = [
  {
    symbol: 'WETH',
    name: 'Wrapped Ether',
    address: MOSS_CONFIG.CONTRACTS.weth !== ZERO_ADDRESS ? MOSS_CONFIG.CONTRACTS.weth : undefined,
    decimals: 18,
    color: 'bg-purple-500',
    textColor: 'text-purple-100',
    icon: 'https://cryptologos.cc/logos/ethereum-eth-logo.png?v=035',
  },
  {
    symbol: 'USDC',
    name: 'USD Coin',
    address: MOSS_CONFIG.CONTRACTS.usdc,
    decimals: 6,
    color: 'bg-green-500',
    textColor: 'text-green-100',
    icon: 'https://cryptologos.cc/logos/usd-coin-usdc-logo.png?v=035',
  },
  {
    symbol: 'USDT',
    name: 'Tether USDt',
    address: MOSS_CONFIG.CONTRACTS.usdt,
    decimals: 6,
    color: 'bg-blue-500',
    textColor: 'text-blue-100',
    icon: 'https://cryptologos.cc/logos/tether-usdt-logo.png?v=035',
  },
];

export const POPULAR_PAIRS = [
  { base: 'WETH', quote: 'USDC' },
  { base: 'WETH', quote: 'USDT' },
  { base: 'USDC', quote: 'USDT' },
  { base: 'USDT', quote: 'USDC' },
];

// Helper to determine Base/Quote priority
const QUOTE_PRIORITY = ['USDC', 'USDT'];

export const resolvePair = (t1: Token, t2: Token) => {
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
};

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
