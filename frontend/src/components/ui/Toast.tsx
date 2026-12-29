import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import { X } from 'lucide-react';

type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastData {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
  duration?: number;
}

export interface ToastContextValue {
  toast: (data: Omit<ToastData, 'id'>) => string;
  dismiss: (id: string) => void;
  dismissAll: () => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export const useToast = (): ToastContextValue => {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within a ToastProvider');
  return ctx;
};

const ToastItem: React.FC<{
  data: ToastData;
  onDismiss: (id: string) => void;
}> = ({ data, onDismiss }) => {
  const timerRef = useRef<ReturnType<typeof setTimeout>>();
  const startTimeRef = useRef<number>(Date.now());
  const remainingRef = useRef<number>(data.duration ?? 5000);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = undefined;
    }
  }, []);

  const startTimer = useCallback((duration: number) => {
    clearTimer();
    if (duration > 0) {
      startTimeRef.current = Date.now();
      timerRef.current = setTimeout(() => onDismiss(data.id), duration);
    }
  }, [data.id, onDismiss, clearTimer]);

  useEffect(() => {
    if (data.duration !== 0) {
      remainingRef.current = data.duration ?? 5000;
      startTimer(remainingRef.current);
    }
    return clearTimer;
  }, [data.duration, startTimer, clearTimer]);

  const handleMouseEnter = useCallback(() => {
    if (timerRef.current) {
      const elapsed = Date.now() - startTimeRef.current;
      remainingRef.current = Math.max(0, remainingRef.current - elapsed);
      clearTimer();
    }
  }, [clearTimer]);

  const handleMouseLeave = useCallback(() => {
    if (remainingRef.current > 0 && data.duration !== 0) {
      startTimer(remainingRef.current);
    }
  }, [startTimer, data.duration]);

  return (
    <div
      role="alert"
      aria-live="polite"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className="on-forest flex animate-rise items-start gap-3 rounded-xl bg-ink p-4 text-paper shadow-float"
    >
      {/* Pink for something to act on, sage for good news. */}
      <span aria-hidden="true" className={`mt-1.5 h-3 w-3 shrink-0 rounded-full ${data.type === 'error' || data.type === 'warning' ? 'bg-petal' : 'bg-sage'}`} />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{data.title}</p>
        {data.message && <p className="text-sm text-mist">{data.message}</p>}
      </div>
      <button type="button" onClick={() => onDismiss(data.id)} className="-m-1 rounded p-1 text-mist hover:text-paper" aria-label="Dismiss notification">
        <X size={18} />
      </button>
    </div>
  );
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastData[]>([]);
  const counterRef = useRef(0);

  const dismiss = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const dismissAll = useCallback(() => {
    setToasts([]);
  }, []);

  const toast = useCallback((data: Omit<ToastData, 'id'>): string => {
    const id = `toast-${++counterRef.current}-${Date.now()}`;
    setToasts(prev => [...prev, { ...data, id }]);
    return id;
  }, []);

  return (
    <ToastContext.Provider value={{ toast, dismiss, dismissAll }}>
      {children}
      <div
        className="fixed bottom-4 right-4 z-[100] flex flex-col-reverse gap-2 max-w-sm w-full pointer-events-none"
        role="region"
        aria-label="Notifications"
      >
        {toasts.map(t => (
          <div key={t.id} className="pointer-events-auto">
            <ToastItem data={t} onDismiss={dismiss} />
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};
