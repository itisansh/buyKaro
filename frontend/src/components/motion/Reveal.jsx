import { motion } from "motion/react";
import { useReducedMotion } from "@/animations/useDeviceCapabilities.js";

const MOTION_TAGS = {
  div: motion.div,
  section: motion.section,
  article: motion.article,
  li: motion.li,
};

/**
 * Scroll-into-view reveal wrapper using Motion (`whileInView`, compositor-only).
 * Keeps the subtree mounted across `prefers-reduced-motion` toggles.
 */
export function Reveal({
  children,
  className = "",
  delay = 0,
  y = 24,
  duration = 0.55,
  once = true,
  as = "div",
  ref,
  ...rest
}) {
  const reducedMotion = useReducedMotion();
  const safeTag = typeof as === "string" && Object.hasOwn(MOTION_TAGS, as) ? as : "div";
  const MotionTag = MOTION_TAGS[safeTag];

  return (
    <MotionTag
      ref={ref}
      className={className}
      initial={reducedMotion ? false : { opacity: 0, y }}
      whileInView={reducedMotion ? undefined : { opacity: 1, y: 0 }}
      animate={reducedMotion ? { opacity: 1, y: 0 } : undefined}
      viewport={reducedMotion ? undefined : { once, amount: "some" }}
      transition={
        reducedMotion
          ? { duration: 0 }
          : {
              duration,
              delay,
              ease: [0.22, 1, 0.36, 1],
            }
      }
      {...rest}
    >
      {children}
    </MotionTag>
  );
}
