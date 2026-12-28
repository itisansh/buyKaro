import { createContext, useContext, useEffect, useState } from "react";
import Lenis from "lenis";
import { gsap, ScrollTrigger } from "./gsapSetup.js";
import { useDeviceCapabilities } from "./useDeviceCapabilities.js";

const LenisContext = createContext(null);

/**
 * Returns the active Lenis instance on desktop fine-pointer devices,
 * or `null` when smooth scrolling is disabled (touch / reduced motion).
 */
export function useLenis() {
  return useContext(LenisContext);
}

/**
 * Synchronizes a single Lenis RAF loop with GSAP's ticker and ScrollTrigger.
 * Disabled automatically on touch devices (!isFinePointer) and prefers-reduced-motion.
 * Route-change scroll reset and post-transition ScrollTrigger.refresh() are handled
 * by Layout's FrozenOutlet after the exiting route finishes.
 */
export function LenisProvider({ children }) {
  const { prefersReducedMotion, isFinePointer } = useDeviceCapabilities();
  const enabled = !prefersReducedMotion && isFinePointer;

  const [lenisInstance, setLenisInstance] = useState(null);

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }

    const html = document.documentElement;
    const lenis = new Lenis({
      autoRaf: false,
      lerp: 0.12,
      wheelMultiplier: 1.0,
      smoothWheel: true,
      allowNestedScroll: true,
    });

    setLenisInstance((prev) => (prev === lenis ? prev : lenis));
    html.classList.add("lenis", "lenis-smooth");

    lenis.on("scroll", ScrollTrigger.update);

    const update = (time) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(update);
    gsap.ticker.lagSmoothing(0);

    let resizeTimer = null;
    const handleResize = () => {
      if (resizeTimer !== null) {
        window.clearTimeout(resizeTimer);
      }
      resizeTimer = window.setTimeout(() => {
        resizeTimer = null;
        ScrollTrigger.refresh();
      }, 150);
    };
    window.addEventListener("resize", handleResize, { passive: true });

    return () => {
      if (resizeTimer !== null) {
        window.clearTimeout(resizeTimer);
        resizeTimer = null;
      }
      window.removeEventListener("resize", handleResize);
      gsap.ticker.remove(update);
      gsap.ticker.lagSmoothing(500, 33);
      lenis.off("scroll", ScrollTrigger.update);
      lenis.start();
      lenis.destroy();
      setLenisInstance((prev) => (prev === null ? prev : null));
      html.classList.remove("lenis", "lenis-smooth");
    };
  }, [enabled]);

  // Refresh ScrollTrigger measurements once web fonts finish loading
  useEffect(() => {
    if (typeof document === "undefined" || !document.fonts?.ready) {
      return undefined;
    }

    let cancelled = false;
    document.fonts.ready.then(() => {
      if (!cancelled) {
        ScrollTrigger.refresh();
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <LenisContext.Provider value={lenisInstance}>
      {children}
    </LenisContext.Provider>
  );
}
