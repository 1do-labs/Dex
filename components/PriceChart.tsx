import React, { useMemo } from 'react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import Card from './Card';
import { generateChartData } from '../constants';
import { Market } from '../types';

interface PriceChartProps {
  market: Market;
}

const PriceChart: React.FC<PriceChartProps> = ({ market }) => {
  const data = useMemo(() => generateChartData(market.price), [market.price]);

  return (
    <Card 
      title={`${market.base.symbol}/${market.quote.symbol}`} 
      icon="📊" 
      color="bg-indigo-600" 
      className="w-full flex flex-col"
    >
      {/* Explicit height wrapper for ResponsiveContainer to prevent collapse on mobile */}
      <div className="w-full h-[250px] sm:h-[300px] md:h-[400px] bg-indigo-900/20 rounded-xl border-4 border-indigo-900/50 relative overflow-hidden">
        {/* Background Grid Pattern */}
        <div className="absolute inset-0 opacity-10 pointer-events-none" 
             style={{ backgroundImage: 'radial-gradient(#a5b4fc 1px, transparent 1px)', backgroundSize: '20px 20px' }}>
        </div>

        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
            <defs>
              <linearGradient id="colorValue" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#00bcd4" stopOpacity={0.4}/>
                <stop offset="95%" stopColor="#00bcd4" stopOpacity={0}/>
              </linearGradient>
            </defs>
            <CartesianGrid stroke="#4c2f9e" strokeDasharray="0" vertical={false} strokeWidth={1} />
            <XAxis 
              dataKey="time" 
              stroke="#a5b4fc" 
              fontSize={9} 
              tickLine={false}
              axisLine={false}
              dy={10}
              interval="preserveStartEnd"
              minTickGap={30}
            />
            <YAxis 
              domain={['auto', 'auto']} 
              stroke="#a5b4fc" 
              fontSize={9} 
              tickLine={false}
              axisLine={false}
              dx={10}
              orientation="right"
            />
            <Tooltip 
              contentStyle={{ 
                backgroundColor: '#2d1b69', 
                border: '3px solid #00bcd4', 
                borderRadius: '8px',
                color: '#fff',
                fontFamily: 'monospace',
                fontWeight: 'bold',
                boxShadow: '4px 4px 0px rgba(0,0,0,0.5)',
                fontSize: '12px'
              }}
              itemStyle={{ color: '#00bcd4' }}
              cursor={{ stroke: '#f3e5f5', strokeWidth: 1, strokeDasharray: '4 4' }}
            />
            <Area 
              type="stepAfter" 
              dataKey="value" 
              stroke="#00bcd4" 
              strokeWidth={2} 
              fillOpacity={1} 
              fill="url(#colorValue)" 
              activeDot={{ r: 5, fill: '#e91e63', stroke: '#fff', strokeWidth: 2 }} 
              animationDuration={800}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      
      {/* Price Summary for Mobile Context */}
      <div className="flex justify-between items-center mt-3 px-1 md:hidden">
         <div className="flex flex-col">
           <span className="text-[10px] text-indigo-400 font-black uppercase">Last Price</span>
           <span className="text-lg font-black text-white">{market.price.toFixed(4)}</span>
         </div>
         <div className="text-right flex flex-col">
           <span className="text-[10px] text-indigo-400 font-black uppercase">24h Change</span>
           <span className={`text-sm font-black ${market.change >= 0 ? 'text-peer-lime' : 'text-peer-pink'}`}>
             {market.change >= 0 ? '+' : ''}{market.change.toFixed(2)}%
           </span>
         </div>
      </div>
    </Card>
  );
};

export default PriceChart;
