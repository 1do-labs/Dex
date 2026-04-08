export interface Token {
  symbol: string;
  name: string;
  address?: string;
  decimals?: number;
  color: string;
  textColor: string;
  icon?: string;
}

export interface Market {
  id: string;
  base: Token;
  quote: Token;
  price: number;
  change: number;
}

export interface Order {
  id: string;
  maker: string;
  orderHash?: string;
  price: number;
  amount: number;
  total: number;
  type: 'bid' | 'ask';
  signature?: string | { signature?: string };
  raw?: {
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
