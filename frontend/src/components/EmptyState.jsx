import { motion } from "motion/react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { SPRING_POP } from "@/animations/motionTokens.js";
import { useDeviceCapabilities } from "@/animations/useDeviceCapabilities.js";

export function EmptyState({ icon: Icon, message, action = null, className = "" }) {
  const { prefersReducedMotion } = useDeviceCapabilities();

  return (
    <motion.div
      initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96, y: 12 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={prefersReducedMotion ? { duration: 0 } : SPRING_POP}
    >
      <Card
        className={cn(
          "flex flex-col items-center justify-center gap-4 border-dashed px-6 py-14 text-center text-muted-foreground",
          className,
        )}
      >
        {Icon && (
          <motion.span
            className="inline-flex"
            aria-hidden="true"
            animate={prefersReducedMotion ? undefined : { y: [0, -5, 0] }}
            transition={
              prefersReducedMotion
                ? undefined
                : { duration: 3.2, ease: "easeInOut", repeat: Infinity }
            }
          >
            <Icon className="h-9 w-9 shrink-0 opacity-60" strokeWidth={1.5} />
          </motion.span>
        )}
        <p className="max-w-sm text-sm">{message}</p>
        {action}
      </Card>
    </motion.div>
  );
}
