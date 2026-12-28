import { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "motion/react";
import { X, ArrowUpRight } from "lucide-react";
import { useReducedMotion } from "@/animations/useDeviceCapabilities.js";
import { ScrollTrigger } from "@/animations/gsapSetup.js";

const STORAGE_KEY = "buykaro-announcement-dismissed";

export function AnnouncementBar() {
  const reducedMotion = useReducedMotion();
  const [visible, setVisible] = useState(() => {
    try {
      return !sessionStorage.getItem(STORAGE_KEY);
    } catch {
      return true;
    }
  });

  const dismiss = useCallback(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, "1");
    } catch {
      // Ignore storage failures (private browsing / restricted context)
    }
    setVisible(false);
  }, []);

  const handleExitComplete = useCallback(() => {
    if (typeof window !== "undefined") {
      ScrollTrigger.refresh();
    }
  }, []);

  return (
    <AnimatePresence initial={false} onExitComplete={handleExitComplete}>
      {visible && (
        <motion.div
          key="announcement-bar"
          initial={{ height: "auto", opacity: 1 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
          transition={
            reducedMotion
              ? { duration: 0.14 }
              : { duration: 0.28, ease: [0.22, 1, 0.36, 1] }
          }
          className="relative overflow-hidden bg-[#292923] text-[11px] uppercase leading-snug tracking-[0.12em] text-[#ffffef] dark:border-b dark:border-[var(--border)]"
        >
          <div className="relative mx-auto flex min-h-[36px] max-w-[1288px] items-center justify-center px-11 py-2 text-center">
            <p className="inline-flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
              <span>Everyday essentials, extraordinary finds.</span>
              <Link
                to="/shop"
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-sm font-medium text-[#ecd0fc] underline underline-offset-4 transition-colors hover:text-[#ffffef] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ecd0fc]"
              >
                <span>Explore the collection</span>
                <ArrowUpRight className="h-3 w-3 shrink-0" aria-hidden="true" />
              </Link>
            </p>
            <button
              type="button"
              onClick={dismiss}
              aria-label="Dismiss announcement"
              className="absolute right-1.5 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-[#ffffef]/85 transition-colors hover:text-[#ffffef] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#ecd0fc]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
