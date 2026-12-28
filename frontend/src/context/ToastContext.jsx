import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";

const ToastContext = createContext(null);

const STYLES = {
  success: "bg-[var(--success-bg)] text-[var(--success-text)] border-[var(--border)]",
  error: "bg-[var(--danger-bg)] text-[var(--danger-text)] border-[var(--danger-border)]",
  info: "bg-[var(--surface)] text-[var(--text)] border-[var(--border)]",
};

const ICONS = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());

  const dismiss = useCallback((id) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message, type = "info", duration = 3400) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const safeType = STYLES[type] ? type : "info";
      setToasts((prev) => [...prev.slice(-3), { id, message: String(message ?? ""), type: safeType }]);
      const timer = setTimeout(() => dismiss(id), duration);
      timersRef.current.set(id, timer);
    },
    [dismiss],
  );

  // Clear timers for toasts evicted when the queue truncates to 4 items.
  useEffect(() => {
    const activeIds = new Set(toasts.map((t) => t.id));
    for (const [id, timer] of timersRef.current.entries()) {
      if (!activeIds.has(id)) {
        clearTimeout(timer);
        timersRef.current.delete(id);
      }
    }
  }, [toasts]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const contextValue = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      <div className="bk-toast-slot fixed top-[4.75rem] left-1/2 z-[70] flex w-full max-w-md -translate-x-1/2 flex-col items-center gap-2 px-4 pointer-events-none sm:top-auto sm:bottom-[max(1.25rem,env(safe-area-inset-bottom))]">
        {toasts.map((t) => {
          const Icon = ICONS[t.type];
          return (
            <div
              key={t.id}
              role="status"
              className={`pointer-events-auto flex w-full items-center gap-2.5 rounded-lg border px-4 py-3 text-sm leading-tight shadow-md ${STYLES[t.type]}`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="flex-1 leading-snug">{t.message}</span>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismiss(t.id)}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded opacity-70 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
