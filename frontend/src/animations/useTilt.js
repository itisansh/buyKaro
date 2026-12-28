import { useEffect } from "react";
import { gsap, MOTION } from "./gsapSetup.js";
import { useDeviceCapabilities } from "./useDeviceCapabilities.js";

/**
 * Core tilt effect hook driven by an explicit `active` flag (used directly by
 * `TiltCard` to avoid duplicate `useDeviceCapabilities()` calls).
 */
export function useTiltEffect(
  ref,
  { maxTilt = 4.5, perspective = 900, lift = -6 } = {},
  active = false
) {

  useEffect(() => {
    const el = ref?.current;
    if (!el || !active) {
      return undefined;
    }

    let willChangeTimer = null;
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

    const clearWillChange = () => {
      if (willChangeTimer !== null) {
        window.clearTimeout(willChangeTimer);
        willChangeTimer = null;
      }
      el.style.removeProperty("will-change");
    };

    const scheduleClearWillChange = () => {
      if (willChangeTimer !== null) {
        window.clearTimeout(willChangeTimer);
      }
      willChangeTimer = window.setTimeout(() => {
        el.style.removeProperty("will-change");
        willChangeTimer = null;
      }, 420);
    };

    gsap.set(el, { transformPerspective: perspective });
    el.style.setProperty("--glare-x", "50%");
    el.style.setProperty("--glare-y", "50%");
    el.style.setProperty("--glare-opacity", "0");

    const rotateXTo = gsap.quickTo(el, "rotateX", {
      duration: 0.35,
      ease: MOTION.easeOut,
    });
    const rotateYTo = gsap.quickTo(el, "rotateY", {
      duration: 0.35,
      ease: MOTION.easeOut,
    });
    const yTo = gsap.quickTo(el, "y", {
      duration: 0.35,
      ease: MOTION.easeOut,
    });

    const clamp = (val, min, max) => Math.max(min, Math.min(max, val));

    const handlePointerEnter = (event) => {
      if (event.pointerType === "touch") return;
      if (willChangeTimer !== null) {
        window.clearTimeout(willChangeTimer);
        willChangeTimer = null;
      }
      startTracking();
      if (cachedRect && cachedRect.width > 0 && cachedRect.height > 0) {
        const px = clamp(
          (event.clientX - cachedRect.left) / cachedRect.width,
          0,
          1
        );
        const py = clamp(
          (event.clientY - cachedRect.top) / cachedRect.height,
          0,
          1
        );
        el.style.setProperty("--glare-x", `${(px * 100).toFixed(2)}%`);
        el.style.setProperty("--glare-y", `${(py * 100).toFixed(2)}%`);
      }
      el.style.willChange = "transform";
      el.style.setProperty("--glare-opacity", "1");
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

      const px = clamp(
        (event.clientX - cachedRect.left) / cachedRect.width,
        0,
        1
      );
      const py = clamp(
        (event.clientY - cachedRect.top) / cachedRect.height,
        0,
        1
      );

      const nx = px * 2 - 1; // -1..1
      const ny = py * 2 - 1; // -1..1

      if (el.style.willChange !== "transform") {
        el.style.willChange = "transform";
      }

      rotateYTo(nx * maxTilt);
      rotateXTo(-ny * maxTilt);
      yTo(lift);

      el.style.setProperty("--glare-x", `${(px * 100).toFixed(2)}%`);
      el.style.setProperty("--glare-y", `${(py * 100).toFixed(2)}%`);
      el.style.setProperty("--glare-opacity", "1");
    };

    const handleReset = () => {
      stopTracking();
      rotateXTo(0);
      rotateYTo(0);
      yTo(0);
      el.style.setProperty("--glare-x", "50%");
      el.style.setProperty("--glare-y", "50%");
      el.style.setProperty("--glare-opacity", "0");
      scheduleClearWillChange();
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
      clearWillChange();
      gsap.killTweensOf(el, "rotateX,rotateY,y");
      gsap.set(el, { clearProps: "rotateX,rotateY,y,transformPerspective" });
      el.style.removeProperty("--glare-x");
      el.style.removeProperty("--glare-y");
      el.style.removeProperty("--glare-opacity");
    };
  }, [ref, maxTilt, perspective, lift, active]);
}

/**
 * Adds desktop-only `(pointer: fine)` 3D cursor tilt + lift + glare coordinates.
 * Sets `--glare-x`, `--glare-y` (%), and `--glare-opacity` (0|1) on the target element.
 * Disabled automatically on touch devices and when `prefers-reduced-motion` is active.
 */
export function useTilt(
  ref,
  { maxTilt = 4.5, perspective = 900, lift = -6, enabled = true } = {}
) {
  const { prefersReducedMotion, isFinePointer } = useDeviceCapabilities();
  const active = Boolean(enabled && !prefersReducedMotion && isFinePointer);
  useTiltEffect(ref, { maxTilt, perspective, lift }, active);
}
