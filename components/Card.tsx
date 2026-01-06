import React from 'react';

interface CardProps {
  children: React.ReactNode;
  className?: string;
  title?: string;
  icon?: string;
  color?: string; // Tailwind bg class for the header/accent
}

const Card: React.FC<CardProps> = ({ children, className = '', title, icon, color = 'bg-peer-cyan' }) => {
  return (
    <div className={`bg-peer-card rounded-3xl border-4 border-indigo-900 overflow-hidden shadow-xl ${className}`}>
      {title && (
        <div className={`${color} p-4 border-b-4 border-indigo-900 flex justify-between items-center`}>
          <div className="flex items-center gap-2">
            <span className="text-2xl filter drop-shadow-md">{icon}</span>
            <h2 className="font-black text-white text-lg tracking-wide uppercase drop-shadow-md">{title}</h2>
          </div>
        </div>
      )}
      <div className="p-2 sm:p-4 h-full flex flex-col">
        {children}
      </div>
    </div>
  );
};

export default Card;