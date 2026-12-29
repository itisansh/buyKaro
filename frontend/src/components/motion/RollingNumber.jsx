import { memo, useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useReducedMotion } from "@/animations/useDeviceCapabilities.js";

const DIGIT_TRANSITION = {
  duration: 0.22,
  ease: [0.22, 1, 0.36, 1],
};

/**
 * Lightweight rolling odometer display for integer counters (e.g., Cart badge).
 * Uses GPU-only translateY + opacity and renders statically under reduced motion.
 */
export const RollingNumber = memo(function RollingNumber({
  value,
  className = "",
}) {
  const reducedMotion = useReducedMotion();
  const num = Number.isFinite(Number(value)) ? Number(value) : 0;
  const prevRef = useRef(num);
  const direction = num >= prevRef.current ? 1 : -1;

  useEffect(() => {
    prevRef.current = num;
  }, [num]);

  if (reducedMotion) {
    return <span className={`tabular-nums ${className}`}>{num}</span>;
  }

  return (
    <span
      className={`relative inline-flex overflow-hidden align-middle leading-none tabular-nums ${className}`}
      aria-live="polite"
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={num}
          initial={{ y: direction * 10, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -direction * 10, opacity: 0 }}
          transition={DIGIT_TRANSITION}
          className="inline-block"
        >
          {num}
        </motion.span>
      </AnimatePresence>
    </span>
  );
});

export default RollingNumber;
