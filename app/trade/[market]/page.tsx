import React from 'react';
import TradingView from '../../../views/TradingView';

interface PageProps {
  params: Promise<{ market: string }>;
}

export default async function TradePage({ params }: PageProps) {
  const { market } = await params;
  return <TradingView marketId={market} />;
}
