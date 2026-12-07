import React from 'react';
import clsx from 'clsx';
import { RefreshCw } from 'lucide-react';

export default function RefreshButton({ onClick, disabled = false, ariaLabel = 'Refresh', className = '' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      title="Refresh"
      className={clsx(
        'inline-flex h-8 w-auto shrink-0 items-center justify-center gap-2 rounded-md border border-slate-700 bg-slate-800 px-2.5 text-xs font-semibold text-slate-300 transition-colors hover:bg-slate-700 hover:text-white disabled:cursor-not-allowed disabled:opacity-60',
        className
      )}
    >
      <RefreshCw className={clsx('h-3 w-3', disabled && 'animate-spin')} />
      <span>Refresh</span>
    </button>
  );
}
