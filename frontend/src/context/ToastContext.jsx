import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, animate, motion, useIsPresent } from "motion/react";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";
import { SPRING_POP } from "@/animations/motionTokens.js";
import { useReducedMotion } from "@/animations/useDeviceCapabilities.js";

const ToastContext = createContext(null);

const STYLES = {
  success: "bg-[var(--success-bg)] text-[var(--success-text)] border-[var(--border)]",
  error: "bg-[var(--danger-bg)] text-[var(--danger-text)] border-[var(--danger-border)]",
  info: "bg-[var(--surface)] text-[var(--text)] border-[var(--border)]",
};

const BAR_STYLES = {
  success: "bg-[var(--success-text)]/50",
  error: "bg-[var(--danger-text)]/50",
  info: "bg-[var(--lilac-hover)]",
};

const ICONS = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
};

const TOAST_INITIAL = { opacity: 0, y: 14, scale: 0.94 };
const TOAST_ANIMATE = { opacity: 1, y: 0, scale: 1 };
const TOAST_EXIT = { opacity: 0, y: 8, scale: 0.94, transition: { duration: 0.16, ease: "easeIn" } };
const TOAST_REDUCED_INITIAL = { opacity: 0 };
const TOAST_REDUCED_ANIMATE = { opacity: 1 };
const TOAST_REDUCED_EXIT = { opacity: 0, transition: { duration: 0.12 } };
const TOAST_REDUCED_TRANSITION = { duration: 0.12 };

function ToastItem({ toast, onDismiss, reducedMotion, ref }) {
  const Icon = ICONS[toast.type];
  const isPresent = useIsPresent();
  const safeDuration = Number.isFinite(Number(toast.duration)) && Number(toast.duration) > 0
    ? Number(toast.duration)
    : 3400;

  const progressRef = useRef(null);
  const controlsRef = useRef(null);
  const timerRef = useRef(null);
  const remainingRef = useRef(safeDuration);
  const startedAtRef = useRef(0);
  const hoveredRef = useRef(false);
  const focusedRef = useRef(false);
  const dismissedRef = useRef(false);
  const isPresentRef = useRef(isPresent);
  isPresentRef.current = isPresent;

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const triggerDismiss = useCallback(() => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    clearTimer();
    onDismiss(toast.id);
  }, [clearTimer, onDismiss, toast.id]);

  const scheduleTimer = useCallback(() => {
    clearTimer();
    if (dismissedRef.current || !isPresentRef.current) return;
    const ms = remainingRef.current;
    if (ms <= 0) {
      triggerDismiss();
      return;
    }
    startedAtRef.current = Date.now();
    timerRef.current = setTimeout(triggerDismiss, ms);
  }, [clearTimer, triggerDismiss]);

  const pauseCountdown = useCallback(() => {
    if (timerRef.current) {
      const elapsed = Date.now() - startedAtRef.current;
      remainingRef.current = Math.max(0, remainingRef.current - elapsed);
      clearTimer();
    }
    controlsRef.current?.pause?.();
  }, [clearTimer]);

  const resumeCountdown = useCallback(() => {
    if (hoveredRef.current || focusedRef.current || dismissedRef.current || !isPresentRef.current) {
      return;
    }
    if (remainingRef.current <= 0) {
      triggerDismiss();
      return;
    }
    scheduleTimer();
    controlsRef.current?.play?.();
  }, [scheduleTimer, triggerDismiss]);

  useEffect(() => {
    const barEl = progressRef.current;
    if (barEl) {
      barEl.style.transform = "scaleX(1)";
      controlsRef.current = animate(
        barEl,
        { scaleX: [1, 0] },
        { duration: safeDuration / 1000, ease: "linear" },
      );
    }
    scheduleTimer();

    return () => {
      clearTimer();
      controlsRef.current?.stop?.();
      controlsRef.current = null;
    };
  }, [safeDuration, scheduleTimer, clearTimer]);

  useEffect(() => {
    if (!isPresent) {
      clearTimer();
      controlsRef.current?.pause?.();
    }
  }, [isPresent, clearTimer]);

  const handleMouseEnter = () => {
    hoveredRef.current = true;
    pauseCountdown();
  };

  const handleMouseLeave = () => {
    hoveredRef.current = false;
    resumeCountdown();
  };

  const handleFocus = () => {
    focusedRef.current = true;
    pauseCountdown();
  };

  const handleBlur = (event) => {
    if (event.currentTarget.contains(event.relatedTarget)) return;
    focusedRef.current = false;
    resumeCountdown();
  };

  return (
    <motion.div
      ref={ref}
      layout={!reducedMotion}
      role="status"
      initial={reducedMotion ? TOAST_REDUCED_INITIAL : TOAST_INITIAL}
      animate={reducedMotion ? TOAST_REDUCED_ANIMATE : TOAST_ANIMATE}
      exit={reducedMotion ? TOAST_REDUCED_EXIT : TOAST_EXIT}
      transition={reducedMotion ? TOAST_REDUCED_TRANSITION : SPRING_POP}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onFocus={handleFocus}
      onBlur={handleBlur}
      className={`pointer-events-auto relative flex w-full items-center gap-2.5 overflow-hidden rounded-lg border px-4 py-3 text-sm leading-tight shadow-md ${STYLES[toast.type]}`}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="flex-1 leading-snug">{toast.message}</span>
      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={triggerDismiss}
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded opacity-70 hover:opacity-100"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      <span
        ref={progressRef}
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 bottom-0 h-[2px] origin-left ${BAR_STYLES[toast.type]}`}
      />
    </motion.div>
  );
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const reducedMotion = useReducedMotion();

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback((message, type = "info", duration = 3400) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const safeType = STYLES[type] ? type : "info";
    const safeDuration = Number.isFinite(Number(duration)) && Number(duration) > 0
      ? Number(duration)
      : 3400;
    setToasts((prev) => [
      ...prev.slice(-3),
      { id, message: String(message ?? ""), type: safeType, duration: safeDuration },
    ]);
  }, []);

  const contextValue = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      <div className="bk-toast-slot fixed top-[4.75rem] left-1/2 z-[70] flex w-full max-w-md -translate-x-1/2 flex-col items-center gap-2 px-4 pointer-events-none sm:top-auto sm:bottom-[max(1.25rem,env(safe-area-inset-bottom))]">
        <AnimatePresence mode="popLayout" initial={false}>
          {toasts.map((t) => (
            <ToastItem
              key={t.id}
              toast={t}
              onDismiss={dismiss}
              reducedMotion={reducedMotion}
            />
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
