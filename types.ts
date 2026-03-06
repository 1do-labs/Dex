export interface Token {
  symbol: string;
  name: string;
  address?: string;
  decimals?: number;
  color: string; // Tailwind bg color class
  textColor: string; // Tailwind text color
  icon?: string; // Emoji or URL
}

export interface Market {
  id: string;
  base: Token;
  quote: Token;
  price: number;
  change: number; // Percentage change
}

export interface Order {
  id: string;
  maker: string; // Wallet address
  price: number;
  amount: number;
  total: number;
  type: 'bid' | 'ask';
  signature?: string;
  raw?: {
    makerWallet: string;
    tokenIn: string;
    tokenOut: string;
    amountIn: string;
    amountOut: string;
    expiry: string;
    nonce: string;
  };
}

export interface ChartDataPoint {
  time: string;
  value: number;
}
