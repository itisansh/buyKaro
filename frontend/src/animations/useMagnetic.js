import { useEffect } from "react";
import { gsap, MOTION } from "./gsapSetup.js";
import { useDeviceCapabilities } from "./useDeviceCapabilities.js";

/**
 * Adds subtle cursor-magnetic pull to an element on desktop fine-pointer devices
 * using `gsap.quickTo`. Springs back smoothly on leave and cleans up listeners.
 * Automatically disabled on touch devices and when prefers-reduced-motion is active.
 */
export function useMagnetic(
  ref,
  { strength = 0.25, maxPull = 3.5, enabled = true } = {}
) {
  const { prefersReducedMotion, isFinePointer } = useDeviceCapabilities();
  const active = Boolean(enabled && !prefersReducedMotion && isFinePointer);

  useEffect(() => {
    const el = ref?.current;
    if (!el || !active) {
      return undefined;
    }

    const xTo = gsap.quickTo(el, "x", {
      duration: 0.35,
      ease: MOTION.easeOut,
    });
    const yTo = gsap.quickTo(el, "y", {
      duration: 0.35,
      ease: MOTION.easeOut,
    });

    const clamp = (value) => Math.max(-maxPull, Math.min(maxPull, value));

    let cachedRect = null;
    let listening = false;

    const invalidateRect = () => {
      cachedRect = null;
    };

    const startTracking = () => {
      cachedRect = el.getBoundingClientRect();
      if (!listening) {
        window.addEventListener("scroll", invalidateRect, {
          passive: true,
          capture: true,
        });
        window.addEventListener("resize", invalidateRect, { passive: true });
        listening = true;
      }
    };

    const stopTracking = () => {
      cachedRect = null;
      if (listening) {
        window.removeEventListener("scroll", invalidateRect, { capture: true });
        window.removeEventListener("resize", invalidateRect);
        listening = false;
      }
    };

    const handlePointerEnter = (event) => {
      if (event.pointerType === "touch") return;
      startTracking();
    };

    const handlePointerMove = (event) => {
      if (event.pointerType === "touch") return;
      if (!listening) {
        startTracking();
      } else if (!cachedRect) {
        cachedRect = el.getBoundingClientRect();
      }
      if (!cachedRect || cachedRect.width <= 0 || cachedRect.height <= 0) {
        return;
      }

      const relX = event.clientX - (cachedRect.left + cachedRect.width / 2);
      const relY = event.clientY - (cachedRect.top + cachedRect.height / 2);
      xTo(clamp(relX * strength));
      yTo(clamp(relY * strength));
    };

    const handleReset = () => {
      stopTracking();
      xTo(0);
      yTo(0);
    };

    el.addEventListener("pointerenter", handlePointerEnter);
    el.addEventListener("pointermove", handlePointerMove);
    el.addEventListener("pointerleave", handleReset);
    el.addEventListener("pointercancel", handleReset);
    window.addEventListener("blur", handleReset);

    return () => {
      el.removeEventListener("pointerenter", handlePointerEnter);
      el.removeEventListener("pointermove", handlePointerMove);
      el.removeEventListener("pointerleave", handleReset);
      el.removeEventListener("pointercancel", handleReset);
      window.removeEventListener("blur", handleReset);
      stopTracking();
      gsap.killTweensOf(el, "x,y");
      gsap.set(el, { clearProps: "x,y" });
    };
  }, [ref, strength, maxPull, active]);
}
