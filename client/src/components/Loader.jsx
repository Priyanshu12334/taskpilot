import React from 'react';
import { Loader2 } from 'lucide-react';

export default function Loader({ message, overlay = false }) {
  return (
    <div className={overlay
      ? "fixed inset-0 z-[100] flex min-h-screen flex-col items-center justify-center bg-[#0b0b0b]"
      : "absolute inset-0 z-50 flex min-h-screen flex-col items-center justify-center bg-slate-900"}>
      <Loader2 className="w-6 h-6 animate-spin text-emerald-500" />
      {message && (
        <p className="text-slate-300 font-medium animate-pulse mt-4">{message}</p>
      )}
    </div>
  );
}
