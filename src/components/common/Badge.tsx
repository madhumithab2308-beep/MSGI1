import React from 'react';

interface BadgeProps {
  children: React.ReactNode;
  variant?: 'navy' | 'blue' | 'gold' | 'emerald' | 'slate' | 'outline';
  size?: 'sm' | 'md';
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({
  children,
  variant = 'blue',
  size = 'md',
  className = '',
}) => {
  const sizeStyles = size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs';

  const variantStyles = {
    navy: 'bg-[#09285C] text-white',
    blue: 'bg-blue-50 text-blue-800 border border-blue-200/80 font-medium',
    gold: 'bg-amber-50 text-amber-900 border border-amber-300 font-semibold',
    emerald: 'bg-emerald-50 text-emerald-800 border border-emerald-200 font-medium',
    slate: 'bg-slate-100 text-slate-700 border border-slate-200 font-medium',
    outline: 'border border-slate-300 text-slate-600 bg-white font-medium',
  }[variant];

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full font-sans tracking-wide transition-colors ${sizeStyles} ${variantStyles} ${className}`}
    >
      {children}
    </span>
  );
};
