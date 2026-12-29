import { memo, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { useLocation, useNavigationType, useOutlet } from "react-router-dom";
import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { AnnouncementBar } from "./AnnouncementBar.jsx";
import { Navbar } from "./Navbar.jsx";
import { Footer } from "./Footer.jsx";
import { ChatbotWidget } from "./chatbot/ChatbotWidget.jsx";
import { LenisProvider, useLenis } from "@/animations/LenisProvider.jsx";
import { ScrollTrigger } from "@/animations/gsapSetup.js";
import { useReducedMotion } from "@/animations/useDeviceCapabilities.js";
import { ScrollProgress } from "@/components/motion/ScrollProgress.jsx";
import { CustomCursor } from "@/components/motion/CustomCursor.jsx";

const HIDE_CHATBOT_PATHS = new Set(["/login", "/signup", "/admin"]);
const CATALOG_PATHS = new Set(["/", "/home", "/shop"]);

const REDUCED_PAGE_VARIANTS = {
  initial: { opacity: 0 },
  enter: { opacity: 1, transition: { duration: 0.1 } },
  exit: { opacity: 0, transition: { duration: 0.06 } },
};

const PAGE_VARIANTS = {
  initial: { opacity: 0, y: 6 },
  enter: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] },
  },
  exit: {
    opacity: 0,
    transition: { duration: 0.1, ease: "easeIn" },
  },
};

function scrollToY(lenis, top) {
  if (lenis) {
    lenis.scrollTo(top, { immediate: true });
  } else {
    window.scrollTo({ top, behavior: "instant" });
  }
}

/**
 * Freezes the outgoing React Router v7 outlet element while exiting so
 * AnimatePresence exit transitions animate the departing route instead of
 * snapping immediately to the incoming route. While present (e.g. switching
 * between /home and /shop under the shared catalog routeKey), returns the live outlet.
 */
function FrozenOutletContent() {
  const outlet = useOutlet();
  const isPresent = useIsPresent();
  const snapshotRef = useRef(outlet);
  if (isPresent) {
    snapshotRef.current = outlet;
  }
  return isPresent ? outlet : snapshotRef.current;
}

const FrozenOutlet = memo(function FrozenOutlet({
  routeKey,
  pathname,
  locationKey,
  navigationType,
}) {
  const lenis = useLenis();
  const reducedMotion = useReducedMotion();
  const lenisRef = useRef(lenis);
  const navigationTypeRef = useRef(navigationType);
  const scrollPositionsRef = useRef(new Map());
  const prevLocationKeyRef = useRef(locationKey);
  const prevRouteKeyRef = useRef(routeKey);
  const prevPathnameRef = useRef(pathname);
  const pendingRestoreYRef = useRef(null);
  const refreshRafRef = useRef(null);

  useEffect(() => {
    lenisRef.current = lenis;
  }, [lenis]);

  useEffect(() => {
    navigationTypeRef.current = navigationType;
  }, [navigationType]);

  useEffect(() => {
    return () => {
      if (refreshRafRef.current !== null && typeof window !== "undefined") {
        window.cancelAnimationFrame(refreshRafRef.current);
        refreshRafRef.current = null;
      }
    };
  }, []);

  // Save departing scroll position before exit/scroll reset and queue POP restoration.
  useLayoutEffect(() => {
    const prevKey = prevLocationKeyRef.current;
    const prevRouteKey = prevRouteKeyRef.current;
    const prevPathname = prevPathnameRef.current;
    if (prevKey === locationKey) return;

    scrollPositionsRef.current.set(prevKey, window.scrollY);
    prevLocationKeyRef.current = locationKey;
    prevRouteKeyRef.current = routeKey;
    prevPathnameRef.current = pathname;

    if (navigationType === "POP") {
      const savedY = scrollPositionsRef.current.get(locationKey);
      if (typeof savedY === "number") {
        if (routeKey === prevRouteKey) {
          pendingRestoreYRef.current = null;
          scrollToY(lenisRef.current, savedY);
        } else {
          pendingRestoreYRef.current = savedY;
        }
      } else {
        pendingRestoreYRef.current = null;
      }
    } else {
      pendingRestoreYRef.current = null;
      if (routeKey === prevRouteKey && pathname !== prevPathname) {
        scrollToY(lenisRef.current, 0);
      }
    }
  }, [locationKey, routeKey, pathname, navigationType]);

  const handleExitComplete = useCallback(() => {
    if (navigationTypeRef.current === "POP") {
      return;
    }
    scrollToY(lenisRef.current, 0);
  }, []);

  const handleAnimationComplete = useCallback((definition) => {
    if (definition === "enter") {
      if (pendingRestoreYRef.current !== null) {
        const targetY = pendingRestoreYRef.current;
        pendingRestoreYRef.current = null;
        scrollToY(lenisRef.current, targetY);
      }
      if (refreshRafRef.current !== null) {
        window.cancelAnimationFrame(refreshRafRef.current);
      }
      refreshRafRef.current = window.requestAnimationFrame(() => {
        refreshRafRef.current = null;
        ScrollTrigger.refresh();
      });
    }
  }, []);

  const variants = reducedMotion ? REDUCED_PAGE_VARIANTS : PAGE_VARIANTS;

  return (
    <AnimatePresence
      mode="wait"
      initial={false}
      onExitComplete={handleExitComplete}
    >
      <motion.div
        key={routeKey}
        variants={variants}
        initial="initial"
        animate="enter"
        exit="exit"
        onAnimationComplete={handleAnimationComplete}
      >
        <FrozenOutletContent />
      </motion.div>
    </AnimatePresence>
  );
});

export function Layout() {
  const { pathname, key: locationKey } = useLocation();
  const navigationType = useNavigationType();
  const normalized = pathname.toLowerCase().replace(/\/+$/, "") || "/";
  const routeKey = CATALOG_PATHS.has(normalized) ? "/__catalog" : normalized;
  const showChatbot = !HIDE_CHATBOT_PATHS.has(normalized);
  const isAuthPage = normalized === "/login" || normalized === "/signup";

  return (
    <LenisProvider>
      <div className="flex min-h-screen flex-col overflow-x-clip">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:border-[1.5px] focus:border-[var(--text)] focus:bg-[var(--lilac)] focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-[#23231f] focus:shadow-[4px_4px_0_var(--text)]"
        >
          Skip to main content
        </a>
        <div className="bg-editorial-grain" aria-hidden="true" />
        <div className="relative flex flex-1 flex-col">
          {!isAuthPage && <AnnouncementBar />}
          <Navbar />
          <ScrollProgress />
          <main
            id="main-content"
            tabIndex={-1}
            className="mx-auto w-full max-w-[1288px] flex-1 overflow-x-clip px-4 pb-24 pt-4 focus:outline-none sm:px-6 sm:pb-20 sm:pt-8"
          >
            <FrozenOutlet
              routeKey={routeKey}
              pathname={normalized}
              locationKey={locationKey}
              navigationType={navigationType}
            />
          </main>
          <Footer />
        </div>
        {showChatbot && <ChatbotWidget />}
        <CustomCursor />
      </div>
    </LenisProvider>
  );
}
