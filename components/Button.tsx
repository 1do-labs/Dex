import React from 'react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'success' | 'danger' | 'warning';
  size?: 'sm' | 'md' | 'lg';
  fullWidth?: boolean;
}

const Button: React.FC<ButtonProps> = ({ 
  children, 
  variant = 'primary', 
  size = 'md', 
  fullWidth = false,
  className = '',
  ...props 
}) => {
  
  const baseStyles = "relative font-black rounded-xl transition-all active:translate-y-1 active:border-b-0 focus:outline-none flex items-center justify-center gap-2";
  
  const variants = {
    primary: "bg-peer-pink border-b-4 border-pink-800 text-white hover:bg-pink-500",
    secondary: "bg-indigo-500 border-b-4 border-indigo-800 text-white hover:bg-indigo-400",
    success: "bg-peer-lime border-b-4 border-green-700 text-white hover:bg-green-400",
    danger: "bg-red-500 border-b-4 border-red-800 text-white hover:bg-red-400",
    warning: "bg-peer-yellow border-b-4 border-yellow-600 text-black hover:bg-yellow-300",
  };

  const sizes = {
    sm: "px-3 py-1 text-sm border-b-2",
    md: "px-6 py-3 text-base",
    lg: "px-8 py-4 text-xl",
  };

  return (
    <button 
      className={`
        ${baseStyles} 
        ${variants[variant]} 
        ${sizes[size]} 
        ${fullWidth ? 'w-full' : ''} 
        ${className}
      `}
      {...props}
    >
      {children}
    </button>
  );
};

export default Button;
