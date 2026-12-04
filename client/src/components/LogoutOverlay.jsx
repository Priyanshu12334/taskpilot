import React from 'react';
import { Loader2, AlertCircle } from 'lucide-react';

export default function LogoutOverlay({ show, error }) {
  if (show) {
    return (
      <div
        className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 backdrop-blur-sm"
        role="status"
        aria-live="polite"
        aria-busy="true"
      >
        <div className="flex flex-col items-center gap-3 rounded-2xl bg-slate-900/90 px-6 py-5 shadow-xl">
          <Loader2 className="h-7 w-7 animate-spin text-emerald-500 motion-reduce:animate-none" />
          <p className="text-sm font-medium text-white">Logging out...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div
        className="fixed top-5 left-1/2 -translate-x-1/2 z-[200] flex items-center gap-2 rounded-xl border border-red-500/30 bg-slate-900/95 px-4 py-3 text-sm font-medium text-red-300 shadow-xl"
        role="alert"
      >
        <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
        <span>{error}</span>
      </div>
    );
  }

  return null;
}