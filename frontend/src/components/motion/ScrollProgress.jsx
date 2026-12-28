import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { gsap, ScrollTrigger, useGSAP } from "@/animations/gsapSetup.js";
import { useReducedMotion } from "@/animations/useDeviceCapabilities.js";

/**
 * Hairline `2.5px` `--lilac` reading progress bar tucked directly beneath the Navbar.
 * - Uses a zero-height sticky wrapper synced to `<header>` height so it stays flush
 *   under the Navbar both with and without the AnnouncementBar above it.
 * - Scrubs `scaleX` via ScrollTrigger (compositor-only, `pointer-events: none`).
 * - Auto-hides on short pages (`scrollHeight <= innerHeight * 1.2`) and under reduced motion.
 */
export function ScrollProgress() {
  const reducedMotion = useReducedMotion();
  const { pathname } = useLocation();
  const barRef = useRef(null);
  const scrollableRef = useRef(false);
  const lastScrollHeightRef = useRef(0);
  const refreshTimerRef = useRef(null);
  const [headerHeight, setHeaderHeight] = useState(68);
  const [scrollable, setScrollable] = useState(false);

  useEffect(() => {
    scrollableRef.current = scrollable;
  }, [scrollable]);

  useEffect(() => {
    if (reducedMotion || typeof window === "undefined") {
      setScrollable(false);
      return undefined;
    }

    const scheduleRefresh = () => {
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
      }
      refreshTimerRef.current = window.setTimeout(() => {
        refreshTimerRef.current = null;
        ScrollTrigger.refresh();
      }, 150);
    };

    const getHeaderEl = () =>
      document.querySelector("[data-site-header]") ||
      document.querySelector("header");

    const measure = () => {
      const header = getHeaderEl();
      if (header) {
        const nextHeight = Math.round(header.getBoundingClientRect().height);
        if (nextHeight > 0) setHeaderHeight(nextHeight);
      }

      const nextScrollHeight = document.documentElement.scrollHeight;
      const isLongPage = nextScrollHeight > window.innerHeight * 1.2;
      const heightChanged =
        lastScrollHeightRef.current > 0 &&
        nextScrollHeight !== lastScrollHeightRef.current;

      lastScrollHeightRef.current = nextScrollHeight;
      setScrollable(isLongPage);

      if (isLongPage && scrollableRef.current && heightChanged) {
        scheduleRefresh();
      }
    };

    measure();
    const rafId = window.requestAnimationFrame(measure);
    window.addEventListener("resize", measure, { passive: true });

    let ro = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(measure);
      ro.observe(document.documentElement);
      const header = getHeaderEl();
      if (header) ro.observe(header);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      if (refreshTimerRef.current !== null) {
        window.clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
      window.removeEventListener("resize", measure);
      if (ro) ro.disconnect();
    };
  }, [reducedMotion, pathname]);

  useGSAP(
    () => {
      const bar = barRef.current;
      if (!bar || reducedMotion || !scrollable) return undefined;

      gsap.set(bar, { scaleX: 0 });

      const tween = gsap.to(bar, {
        scaleX: 1,
        ease: "none",
        scrollTrigger: {
          trigger: document.documentElement,
          start: "top top",
          end: "bottom bottom",
          scrub: true,
          invalidateOnRefresh: true,
        },
      });

      return () => {
        tween.scrollTrigger?.kill();
        tween.kill();
      };
    },
    {
      dependencies: [reducedMotion, scrollable],
      revertOnUpdate: true,
    }
  );

  if (reducedMotion) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none sticky z-30 h-0 w-full overflow-visible"
      style={{ top: `${headerHeight}px` }}
    >
      <div
        ref={barRef}
        className="h-[2.5px] w-full origin-left bg-[var(--lilac)] transition-opacity duration-200"
        style={{ opacity: scrollable ? 1 : 0 }}
      />
    </div>
  );
}
