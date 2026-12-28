import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { gsap } from "@/animations/gsapSetup.js";
import { useDeviceCapabilities } from "@/animations/useDeviceCapabilities.js";

const HIDE_SELECTOR = [
  "input",
  "textarea",
  "select",
  '[contenteditable]:not([contenteditable="false"])',
  '[data-cursor="input"]',
  "iframe",
  ".razorpay-container",
  ".razorpay-checkout-frame",
  '[role="dialog"]',
  "[data-radix-select-viewport]",
  '[role="listbox"]',
  '[role="option"]',
].join(", ");

function isElementHidden(el) {
  if (!el || typeof window === "undefined") return false;
  const style = window.getComputedStyle(el);
  return (
    style.display === "none" ||
    style.visibility === "hidden" ||
    Number(style.opacity) === 0
  );
}

function shouldHideForElement(el) {
  if (!el || typeof el.closest !== "function") {
    return false;
  }
  const match = el.tagName === "IFRAME" ? el : el.closest(HIDE_SELECTOR);
  if (!match) {
    return false;
  }
  return !isElementHidden(match);
}

function resolveCursorMode(target, clientX, clientY, skipDirectHideCheck = false) {
  // Fast-path check on direct event target
  if (!skipDirectHideCheck && shouldHideForElement(target)) {
    return "hidden";
  }

  // Only inspect element stack under pointer when direct target wasn't matched by HIDE_SELECTOR
  if (
    typeof document !== "undefined" &&
    typeof document.elementsFromPoint === "function" &&
    Number.isFinite(clientX) &&
    Number.isFinite(clientY)
  ) {
    const stack = document.elementsFromPoint(clientX, clientY);
    for (let i = 0; i < stack.length; i += 1) {
      const el = stack[i];
      if (el === target || el === document.documentElement || el === document.body) {
        continue;
      }
      if (shouldHideForElement(el)) {
        return "hidden";
      }
    }
  }

  if (!target || typeof target.closest !== "function") {
    return "default";
  }

  if (target.closest('[data-cursor="product"]')) {
    return "product";
  }

  if (
    target.closest('a, button:not(:disabled), [role="button"], [data-cursor="button"]')
  ) {
    return "button";
  }

  return "default";
}

/**
 * Desktop `(pointer: fine)` Hybrid Precision trailing ring cursor.
 * - Keeps the native OS pointer visible at all times (instant clicks, drag-select, Razorpay safety).
 * - Ring-only lavender halo trails via `gsap.quickTo` with zero React state updates on `mousemove`.
 * - Morphs into a bold `"VIEW ↗"` pill on `[data-cursor="product"]` and squishes softly on buttons/links.
 * - Auto-fades over inputs, iframes, Razorpay containers, dialogs, Radix select lists, blur, or hidden tabs.
 * - Never renders on touch devices or under `prefers-reduced-motion`.
 */
export function CustomCursor() {
  const { prefersReducedMotion, isFinePointer } = useDeviceCapabilities();
  const active = isFinePointer && !prefersReducedMotion;

  const ringRef = useRef(null);
  const labelRef = useRef(null);
  const modeRef = useRef("default");
  const visibleRef = useRef(false);
  const lastTargetRef = useRef(null);
  const lastPointRef = useRef({ x: NaN, y: NaN });

  useEffect(() => {
    if (!active || typeof document === "undefined") {
      return undefined;
    }

    const ring = ringRef.current;
    const label = labelRef.current;
    if (!ring || !label) return undefined;

    // Center ring around pointer coordinate using xPercent/yPercent
    gsap.set(ring, { xPercent: -50, yPercent: -50, scale: 0.5, opacity: 0 });
    gsap.set(label, { opacity: 0, scale: 0.75 });
    ring.dataset.cursorMode = "default";

    const moveRingX = gsap.quickTo(ring, "x", { duration: 0.22, ease: "power3.out" });
    const moveRingY = gsap.quickTo(ring, "y", { duration: 0.22, ease: "power3.out" });

    const applyMode = (nextMode, isVisible) => {
      if (!isVisible || nextMode === "hidden") {
        gsap.to(ring, {
          opacity: 0,
          duration: 0.14,
          ease: "power2.out",
          overwrite: "auto",
        });
        gsap.to(label, {
          opacity: 0,
          scale: 0.75,
          duration: 0.12,
          ease: "power2.out",
          overwrite: "auto",
        });
        return;
      }

      ring.dataset.cursorMode = nextMode;

      if (nextMode === "product") {
        gsap.to(ring, {
          opacity: 1,
          scale: 1,
          duration: 0.22,
          ease: "back.out(1.4)",
          overwrite: "auto",
        });
        gsap.to(label, {
          opacity: 1,
          scale: 1,
          duration: 0.18,
          delay: 0.04,
          ease: "power2.out",
          overwrite: "auto",
        });
        return;
      }

      if (nextMode === "button") {
        gsap.to(ring, {
          opacity: 1,
          scale: 0.34,
          duration: 0.18,
          ease: "power3.out",
          overwrite: "auto",
        });
        gsap.to(label, {
          opacity: 0,
          scale: 0.75,
          duration: 0.1,
          ease: "power2.out",
          overwrite: "auto",
        });
        return;
      }

      gsap.to(ring, {
        opacity: 1,
        scale: 0.5,
        duration: 0.2,
        ease: "power3.out",
        overwrite: "auto",
      });
      gsap.to(label, {
        opacity: 0,
        scale: 0.75,
        duration: 0.1,
        ease: "power2.out",
        overwrite: "auto",
      });
    };

    const hideCursor = () => {
      lastTargetRef.current = null;
      if (!visibleRef.current && modeRef.current === "hidden") return;
      visibleRef.current = false;
      modeRef.current = "hidden";
      applyMode("hidden", false);
    };

    const syncFromTarget = (target, clientX, clientY, skipDirectHideCheck = false) => {
      const nextMode = resolveCursorMode(target, clientX, clientY, skipDirectHideCheck);
      if (nextMode === "hidden") {
        if (modeRef.current !== "hidden" || visibleRef.current) {
          modeRef.current = "hidden";
          visibleRef.current = false;
          applyMode("hidden", false);
        }
        return;
      }
      if (nextMode !== modeRef.current || !visibleRef.current) {
        modeRef.current = nextMode;
        visibleRef.current = true;
        applyMode(nextMode, true);
      }
    };

    const handlePointerMove = (event) => {
      if (event.pointerType && event.pointerType !== "mouse" && event.pointerType !== "pen") {
        return;
      }
      lastPointRef.current.x = event.clientX;
      lastPointRef.current.y = event.clientY;

      if (!visibleRef.current) {
        moveRingX(event.clientX, event.clientX);
        moveRingY(event.clientY, event.clientY);
      } else {
        moveRingX(event.clientX);
        moveRingY(event.clientY);
      }

      if (event.target !== lastTargetRef.current) {
        lastTargetRef.current = event.target;
        syncFromTarget(event.target, event.clientX, event.clientY);
      }
    };

    const handlePointerOver = (event) => {
      if (event.pointerType && event.pointerType !== "mouse" && event.pointerType !== "pen") {
        return;
      }
      lastPointRef.current.x = event.clientX;
      lastPointRef.current.y = event.clientY;

      if (shouldHideForElement(event.target)) {
        hideCursor();
        return;
      }
      if (!visibleRef.current) return;
      lastTargetRef.current = event.target;
      syncFromTarget(event.target, event.clientX, event.clientY, true);
    };

    const handlePointerOut = (event) => {
      if (!event.relatedTarget || shouldHideForElement(event.relatedTarget)) {
        hideCursor();
      }
    };

    let scrollRafId = null;
    const handleScroll = () => {
      if (!visibleRef.current || scrollRafId !== null) return;
      scrollRafId = window.requestAnimationFrame(() => {
        scrollRafId = null;
        if (!visibleRef.current) return;
        const { x, y } = lastPointRef.current;
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        const topEl = document.elementFromPoint(x, y);
        if (!topEl) {
          hideCursor();
          return;
        }
        if (topEl !== lastTargetRef.current) {
          lastTargetRef.current = topEl;
          syncFromTarget(topEl, x, y);
        }
      });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        hideCursor();
      }
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    document.addEventListener("pointerover", handlePointerOver, { passive: true });
    document.addEventListener("pointerout", handlePointerOut, { passive: true });
    window.addEventListener("scroll", handleScroll, { passive: true });
    document.addEventListener("mouseleave", hideCursor);
    window.addEventListener("blur", hideCursor);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      if (scrollRafId !== null) {
        window.cancelAnimationFrame(scrollRafId);
        scrollRafId = null;
      }
      window.removeEventListener("pointermove", handlePointerMove);
      document.removeEventListener("pointerover", handlePointerOver);
      document.removeEventListener("pointerout", handlePointerOut);
      window.removeEventListener("scroll", handleScroll);
      document.removeEventListener("mouseleave", hideCursor);
      window.removeEventListener("blur", hideCursor);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      gsap.killTweensOf([ring, label]);
      visibleRef.current = false;
      modeRef.current = "default";
      lastTargetRef.current = null;
    };
  }, [active]);

  if (!active || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      ref={ringRef}
      aria-hidden="true"
      data-cursor-mode="default"
      className="pointer-events-none fixed left-0 top-0 z-[90] flex h-16 w-16 items-center justify-center rounded-full border-2 border-[var(--lilac)] bg-[color-mix(in_srgb,var(--lilac)_16%,transparent)] opacity-0 transition-[background-color,border-color,border-width,box-shadow] duration-200 ease-out data-[cursor-mode=button]:border-[3px] data-[cursor-mode=button]:border-[var(--text)] data-[cursor-mode=button]:bg-[color-mix(in_srgb,var(--lilac)_40%,transparent)] data-[cursor-mode=button]:shadow-none data-[cursor-mode=default]:border-2 data-[cursor-mode=default]:border-[var(--lilac)] data-[cursor-mode=default]:bg-[color-mix(in_srgb,var(--lilac)_16%,transparent)] data-[cursor-mode=default]:shadow-none data-[cursor-mode=product]:border-[1.5px] data-[cursor-mode=product]:border-[var(--text)] data-[cursor-mode=product]:bg-[var(--lilac)] data-[cursor-mode=product]:shadow-[3px_3px_0_var(--text)]"
    >
      <span
        ref={labelRef}
        className="select-none whitespace-nowrap text-[10px] font-bold tracking-[0.08em] text-[#23231f] opacity-0"
      >
        VIEW ↗
      </span>
    </div>,
    document.body
  );
}
