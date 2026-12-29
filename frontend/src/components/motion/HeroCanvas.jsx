import {
  Component,
  Suspense,
  lazy,
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useDeviceCapabilities } from "@/animations/useDeviceCapabilities.js";
import { HeroCanvasFallback } from "./HeroCanvasFallback.jsx";
import { cn } from "@/lib/utils.js";

// Dynamic-only import so mobile, reduced-motion, and low-core devices download 0 KB of Three.js
const LazyHeroScene = lazy(() => import("./HeroScene.jsx"));
const TOUCH_PAN_Y_STYLE = { touchAction: "pan-y" };

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch() {
    // Gracefully fall back to the outer static SVG layer on WebGL or chunk failure
    this.props.onError?.();
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback ?? null;
    }
    return this.props.children;
  }
}

/**
 * Capability-gated wrapper around the lazy-loaded Three.js HeroScene.
 * Contains ZERO static imports of three or @react-three/fiber.
 */
export const HeroCanvas = memo(function HeroCanvas({
  scrollProgressRef,
  pointerRef,
  interactionRef,
  inView: inViewProp,
  tabHidden: tabHiddenProp,
  className = "",
}) {
  const { prefersReducedMotion } = useDeviceCapabilities();
  const wrapperRef = useRef(null);
  const restoreRafRef = useRef(null);

  const [contextLost, setContextLost] = useState(false);
  const [downgraded, setDowngraded] = useState(false);
  const [idleReady, setIdleReady] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [internalInView, setInternalInView] = useState(true);
  const [internalTabHidden, setInternalTabHidden] = useState(() =>
    typeof document !== "undefined"
      ? document.visibilityState === "hidden"
      : false
  );
  const [overlayBlocked, setOverlayBlocked] = useState(() => {
    if (typeof document === "undefined") return false;
    const root = document.documentElement;
    return (
      root.getAttribute("data-nav-menu-open") === "true" ||
      root.getAttribute("data-chatbot-open") === "true" ||
      root.getAttribute("data-sticky-buy-bar") === "true"
    );
  });

  const coresOk =
    typeof navigator !== "undefined" &&
    (navigator.hardwareConcurrency ?? 4) >= 4;
  // Mount real 3D Three.js on both desktop and mobile (falling back only on reduced-motion, low-core, FPS downgrade, or WebGL loss)
  const canMount3D =
    !prefersReducedMotion &&
    coresOk &&
    !downgraded;
  const canRun3D = canMount3D && !contextLost;

  // Reset readiness whenever 3D is gated off so resizing back >= 768px waits for first WebGL frame
  useEffect(() => {
    if (!canRun3D) {
      setSceneReady(false);
    }
  }, [canRun3D]);

  // Cancel any pending restore animation frame on unmount
  useEffect(() => {
    return () => {
      if (restoreRafRef.current !== null && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(restoreRafRef.current);
        restoreRafRef.current = null;
      }
    };
  }, []);

  // Pause 3D frameloop while blocking root overlays are active
  useEffect(() => {
    if (
      typeof document === "undefined" ||
      typeof MutationObserver === "undefined"
    ) {
      return undefined;
    }

    const root = document.documentElement;
    const syncOverlay = () => {
      setOverlayBlocked(
        root.getAttribute("data-nav-menu-open") === "true" ||
          root.getAttribute("data-chatbot-open") === "true" ||
          root.getAttribute("data-sticky-buy-bar") === "true"
      );
    };

    syncOverlay();

    const observer = new MutationObserver(syncOverlay);
    observer.observe(root, {
      attributes: true,
      attributeFilter: [
        "data-nav-menu-open",
        "data-chatbot-open",
        "data-sticky-buy-bar",
      ],
    });

    return () => observer.disconnect();
  }, []);

  // Defer 3D chunk hydration until browser is idle (650ms fallback) so hero LCP/entrance stays 60 FPS
  useEffect(() => {
    if (!canRun3D || idleReady) return undefined;

    let cancelled = false;
    let idleId = null;
    let timerId = null;

    const activate = () => {
      if (!cancelled) setIdleReady(true);
    };

    if (
      typeof window !== "undefined" &&
      typeof window.requestIdleCallback === "function"
    ) {
      idleId = window.requestIdleCallback(activate, { timeout: 650 });
    } else if (typeof window !== "undefined") {
      timerId = window.setTimeout(activate, 650);
    }

    return () => {
      cancelled = true;
      if (idleId !== null && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleId);
      }
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    };
  }, [canRun3D, idleReady]);

  // Internal IntersectionObserver fallback only when parent does not provide inView
  useEffect(() => {
    if (inViewProp !== undefined) return undefined;
    const el = wrapperRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return undefined;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setInternalInView(entry.isIntersecting);
      },
      { threshold: 0 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [inViewProp]);

  // Internal visibilitychange fallback only when parent does not provide tabHidden
  useEffect(() => {
    if (tabHiddenProp !== undefined || typeof document === "undefined") {
      return undefined;
    }

    const handleVisibilityChange = () => {
      setInternalTabHidden(document.visibilityState === "hidden");
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [tabHiddenProp]);

  const handleContextLost = useCallback(() => {
    if (restoreRafRef.current !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(restoreRafRef.current);
      restoreRafRef.current = null;
    }
    setContextLost(true);
    setSceneReady(false);
  }, []);

  const handleContextRestored = useCallback(() => {
    setContextLost(false);
    if (typeof requestAnimationFrame === "function") {
      restoreRafRef.current = requestAnimationFrame(() => {
        restoreRafRef.current = null;
        setSceneReady(true);
      });
    } else {
      setSceneReady(true);
    }
  }, []);

  const handleDowngrade = useCallback(() => {
    setDowngraded(true);
    setSceneReady(false);
  }, []);

  const handleReady = useCallback(() => {
    setSceneReady(true);
  }, []);

  const inView = inViewProp !== undefined ? inViewProp : internalInView;
  const tabHidden =
    tabHiddenProp !== undefined ? tabHiddenProp : internalTabHidden;
  const shouldMountScene = canMount3D && idleReady;
  const sceneVisible = shouldMountScene && sceneReady && !contextLost;
  const active = inView && !tabHidden && !overlayBlocked;
  const frameloop = active && canRun3D ? "always" : "never";

  return (
    <div
      ref={wrapperRef}
      aria-hidden="true"
      style={TOUCH_PAN_Y_STYLE}
      className={cn(
        "pointer-events-none absolute inset-0 overflow-hidden",
        className
      )}
    >
      {/* Lightweight SVG fallback shown while Three.js hydrates, on reduced-motion/low-core devices, or if WebGL downgrades */}
      <HeroCanvasFallback
        interactive={!sceneVisible}
        className={cn(
          "transition-opacity duration-[600ms] ease-out motion-reduce:transition-none",
          sceneVisible ? "opacity-0" : "opacity-100"
        )}
      />
      {shouldMountScene && (
        <div
          style={TOUCH_PAN_Y_STYLE}
          className={cn(
            "pointer-events-none absolute inset-0 transition-opacity duration-[600ms] ease-out motion-reduce:transition-none",
            sceneVisible ? "opacity-100" : "opacity-0"
          )}
        >
          <ErrorBoundary fallback={null} onError={handleDowngrade}>
            <Suspense fallback={null}>
              <LazyHeroScene
                scrollProgressRef={scrollProgressRef}
                pointerRef={pointerRef}
                interactionRef={interactionRef}
                frameloop={frameloop}
                onContextLost={handleContextLost}
                onContextRestored={handleContextRestored}
                onReady={handleReady}
                onDowngrade={handleDowngrade}
              />
            </Suspense>
          </ErrorBoundary>
        </div>
      )}
    </div>
  );
});
