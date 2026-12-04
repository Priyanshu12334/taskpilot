import React from 'react';
import { AlertCircle } from 'lucide-react';

export default function LogoutOverlay({ show, error }) {
  if (show) {
    return (
      <div
        className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 backdrop-blur-sm"
        role="status"
        aria-live="polite"
        aria-busy="true"
      >
        <div className="flex flex-row items-center gap-3 px-5 py-3 w-auto whitespace-nowrap rounded-lg bg-slate-900/90">
          <div className="w-5 h-5 rounded-full border-2 border-white/30 border-t-white animate-spin motion-reduce:animate-none" />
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