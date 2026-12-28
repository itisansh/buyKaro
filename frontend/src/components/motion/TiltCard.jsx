import { useCallback, useRef } from "react";
import { useTiltEffect } from "@/animations/useTilt.js";
import { useDeviceCapabilities } from "@/animations/useDeviceCapabilities.js";
import { cn } from "@/lib/utils.js";

/**
 * Desktop `(pointer: fine)` 3D tilt card with cursor-tracking glare overlay,
 * subtle hover lift, neo-brutalist offset shadow, and crisp ink border transition.
 * Renders as a completely inert flat wrapper on touch or `prefers-reduced-motion`.
 */
export function TiltCard({
  children,
  className = "",
  maxTilt = 4.5,
  perspective = 900,
  lift = -6,
  disabled = false,
  style,
  ref,
  ...rest
}) {
  const cardRef = useRef(null);
  const { prefersReducedMotion, isFinePointer } = useDeviceCapabilities();
  const active = !disabled && isFinePointer && !prefersReducedMotion;

  const setRef = useCallback(
    (node) => {
      cardRef.current = node;
      if (typeof ref === "function") {
        ref(node);
      } else if (ref && typeof ref === "object") {
        ref.current = node;
      }
    },
    [ref]
  );

  useTiltEffect(cardRef, { maxTilt, perspective, lift }, active);

  return (
    <div
      ref={setRef}
      className={cn(
        "relative",
        active &&
          "transition-[box-shadow,border-color] duration-200 hover:z-10 hover:border-[var(--text)] hover:shadow-[6px_6px_0_var(--lilac)] focus-within:z-10",
        className
      )}
      style={style}
      {...rest}
    >
      {children}

      {active && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[1] rounded-[inherit] transition-opacity duration-200"
          style={{
            opacity: "var(--glare-opacity, 0)",
            background:
              "radial-gradient(circle 180px at var(--glare-x, 50%) var(--glare-y, 50%), color-mix(in srgb, var(--lilac) 28%, rgba(255,255,255,0.22)), transparent 68%)",
          }}
        />
      )}
    </div>
  );
}
