import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import clsx from 'clsx';

export default function AppToastViewport() {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());

  useEffect(() => {
    const handleToast = (event) => {
      const toast = event.detail;
      if (!toast?.id || !toast.message) return;
      setToasts((current) => [...current, toast]);
      timersRef.current.set(toast.id, window.setTimeout(() => {
        setToasts((current) => current.filter((item) => item.id !== toast.id));
        timersRef.current.delete(toast.id);
      }, 4500));
    };
    window.addEventListener('taskpilot-toast', handleToast);
    return () => {
      window.removeEventListener('taskpilot-toast', handleToast);
      timersRef.current.forEach((timer) => window.clearTimeout(timer));
      timersRef.current.clear();
    };
  }, []);

  const dismiss = (id) => {
    window.clearTimeout(timersRef.current.get(id));
    timersRef.current.delete(id);
    setToasts((current) => current.filter((item) => item.id !== id));
  };

  return (
    <div className="fixed right-4 top-4 z-[200] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2" aria-live="polite">
      {toasts.map((item) => (
        <div
          key={item.id}
          role={item.type === 'error' ? 'alert' : 'status'}
          className={clsx(
            'flex items-start gap-3 rounded-xl border px-4 py-3 text-sm font-medium shadow-2xl backdrop-blur',
            item.type === 'error'
              ? 'border-red-500/40 bg-red-950/95 text-red-200'
              : 'border-emerald-500/40 bg-emerald-950/95 text-emerald-200'
          )}
        >
          <span className="min-w-0 flex-1">{item.message}</span>
          <button type="button" onClick={() => dismiss(item.id)} className="shrink-0 opacity-70 transition-opacity hover:opacity-100" aria-label="Dismiss notification">
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
