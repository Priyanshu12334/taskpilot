import React from 'react';
import { Loader2 } from 'lucide-react';

export default function Loader({ message }) {
  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-slate-900 absolute inset-0 z-50">
      <Loader2 className="w-6 h-6 text-blue-500 animate-spin" />
      {message && (
        <p className="text-slate-300 font-medium animate-pulse mt-4">{message}</p>
      )}
    </div>
  );
}
