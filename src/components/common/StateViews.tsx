import React from 'react';
import { AlertCircle, Inbox, RotateCcw } from 'lucide-react';

interface LoadingStateProps {
  label?: string;
  compact?: boolean;
}

export const LoadingState: React.FC<LoadingStateProps> = ({
  label = 'Loading MSGI One view...',
  compact = false,
}) => (
  <div
    className={`bg-white rounded-3xl border border-slate-200/90 shadow-xs flex flex-col items-center justify-center gap-3 ${
      compact ? 'p-8' : 'p-14'
    }`}
  >
    <div className="w-9 h-9 rounded-full border-3 border-[#E9B52E] border-t-[#09285C] animate-spin" />
    <p className="text-xs font-semibold text-slate-500 tracking-wide">{label}</p>
  </div>
);

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  title = 'Unable to load content',
  message,
  onRetry,
}) => (
  <div className="bg-white rounded-3xl p-8 border border-rose-200 shadow-xs text-center space-y-3">
    <div className="w-11 h-11 rounded-2xl bg-rose-50 text-rose-600 border border-rose-100 flex items-center justify-center mx-auto">
      <AlertCircle className="w-5 h-5" />
    </div>
    <h3 className="text-sm font-bold text-slate-900">{title}</h3>
    <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">{message}</p>
    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-xs font-bold transition-colors cursor-pointer"
      >
        <RotateCcw className="w-3.5 h-3.5 text-[#E9B52E]" />
        <span>Try Again</span>
      </button>
    )}
  </div>
);

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  actionLabel,
  onAction,
}) => (
  <div className="bg-white rounded-3xl p-10 border border-dashed border-slate-200 text-center space-y-3">
    <div className="w-12 h-12 rounded-2xl bg-slate-50 border border-slate-200 text-[#164B91] flex items-center justify-center mx-auto">
      {icon ?? <Inbox className="w-6 h-6" />}
    </div>
    <h3 className="text-sm font-bold text-slate-900">{title}</h3>
    <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">{description}</p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-xs font-bold transition-colors cursor-pointer"
      >
        <span>{actionLabel}</span>
      </button>
    )}
  </div>
);
