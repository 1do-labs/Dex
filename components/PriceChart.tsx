import React, { useMemo } from 'react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { generateChartData } from '../constants';
import { Market } from '../types';

interface PriceChartProps {
  market: Market;
}

const PriceChart: React.FC<PriceChartProps> = ({ market }) => {
  const data = useMemo(() => generateChartData(market.price), [market.price]);

  return (
    <div className="w-full h-full min-h-[250px] relative overflow-hidden rounded-xl bg-indigo-950/20 border-2 border-dashed border-indigo-800/50">
      <div className="absolute inset-0 opacity-10 pointer-events-none" 
           style={{ backgroundImage: 'radial-gradient(#6366f1 1px, transparent 1px)', backgroundSize: '20px 20px' }}>
      </div>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 0, left: -20, bottom: 0 }}>
          <defs>
            <linearGradient id="colorValue" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.3}/>
              <stop offset="95%" stopColor="#22d3ee" stopOpacity={0}/>
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#312e81" strokeDasharray="3 3" vertical={false} strokeWidth={1} />
          <XAxis 
            dataKey="time" 
            stroke="#6366f1" 
            fontSize={10} 
            tickLine={false}
            axisLine={false}
            dy={10}
            interval="preserveStartEnd"
            minTickGap={30}
          />
          <YAxis 
            domain={['auto', 'auto']} 
            stroke="#6366f1" 
            fontSize={10} 
            tickLine={false}
            axisLine={false}
            dx={0}
            orientation="right"
          />
          <Tooltip 
            contentStyle={{ 
              backgroundColor: '#1e1b4b', 
              border: '2px solid #4338ca', 
              borderRadius: '8px',
              color: '#fff',
              fontFamily: 'monospace',
              fontWeight: 'bold',
              boxShadow: '4px 4px 0px rgba(0,0,0,0.5)',
              fontSize: '12px'
            }}
            itemStyle={{ color: '#22d3ee' }}
            cursor={{ stroke: '#6366f1', strokeWidth: 1, strokeDasharray: '4 4' }}
          />
          <Area 
            type="monotone" 
            dataKey="value" 
            stroke="#22d3ee" 
            strokeWidth={3} 
            fillOpacity={1} 
            fill="url(#colorValue)" 
            activeDot={{ r: 6, fill: '#22d3ee', stroke: '#fff', strokeWidth: 2 }} 
            animationDuration={800}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};

export default React.memo(PriceChart, (prev, next) => prev.market.price === next.market.price);
