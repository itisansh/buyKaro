import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import { gsap } from "./gsapSetup.js";
import { useDeviceCapabilities } from "./useDeviceCapabilities.js";

const DEFAULT_CONTEXT = {
  triggerFly: () => {},
  lastLandingAt: 0,
};

const MAX_CONCURRENT_FLIGHTS = 3;
const FLIGHT_FAILSAFE_MS = 1100;
const MIN_ARC_APEX_Y = 12;

const FlyToCartContext = createContext(DEFAULT_CONTEXT);

/**
 * Returns `{ triggerFly(sourceEl, imageSrc), lastLandingAt }`.
 * Safe no-op outside provider, under reduced motion, or when no visible cart target exists.
 */
export function useFlyToCart() {
  return useContext(FlyToCartContext);
}

function findVisibleCartTarget() {
  if (typeof document === "undefined" || typeof window === "undefined") {
    return null;
  }

  const candidates = [
    ...document.querySelectorAll('[data-cart-target="desktop"]'),
    ...document.querySelectorAll('[data-cart-target="mobile"]'),
  ];

  for (const el of candidates) {

    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;

    const style = window.getComputedStyle(el);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      Number(style.opacity) === 0
    ) {
      continue;
    }

    return rect;
  }

  return null;
}

function FlyingClone({ flight, onLand }) {
  const elRef = useRef(null);

  useLayoutEffect(() => {
    const el = elRef.current;
    if (!el) return undefined;

    const { startX, startY, endX, endY, controlX, controlY, rotate } = flight;
    const progress = { t: 0 };

    gsap.set(el, {
      left: 0,
      top: 0,
      x: startX,
      y: startY,
      xPercent: -50,
      yPercent: -50,
      scale: 1,
      rotation: 0,
      opacity: 1,
      willChange: "transform, opacity",
    });

    let landed = false;
    const finish = () => {
      if (landed) return;
      landed = true;
      window.clearTimeout(failsafeTimer);
      el.style.removeProperty("will-change");
      onLand(flight.id);
    };

    const failsafeTimer = window.setTimeout(finish, FLIGHT_FAILSAFE_MS);

    const tween = gsap.to(progress, {
      t: 1,
      duration: 0.72,
      ease: "power2.inOut",
      onUpdate: () => {
        const t = progress.t;
        const u = 1 - t;
        const x = u * u * startX + 2 * u * t * controlX + t * t * endX;
        const y = u * u * startY + 2 * u * t * controlY + t * t * endY;
        const scale = 1 - 0.78 * t; // 1 -> 0.22
        const rotation = rotate * t;
        const opacity = t < 0.85 ? 1 : 1 - ((t - 0.85) / 0.15) * 0.3;

        gsap.set(el, { x, y, scale, rotation, opacity });
      },
      onComplete: finish,
    });

    return () => {
      landed = true;
      window.clearTimeout(failsafeTimer);
      tween.kill();
      el.style.removeProperty("will-change");
    };
  }, [flight, onLand]);

  return (
    <div
      ref={elRef}
      aria-hidden="true"
      className="pointer-events-none fixed left-0 top-0 z-[80] overflow-hidden rounded-lg border-[1.5px] border-[var(--text)] bg-[var(--surface)] opacity-0 shadow-[4px_4px_0_var(--lilac)]"
      style={{
        width: `${flight.width}px`,
        height: `${flight.height}px`,
      }}
    >
      <img
        src={flight.imageSrc}
        alt=""
        draggable={false}
        className="h-full w-full object-cover"
      />
    </div>
  );
}

/**
 * Portal-based parabolic arc animation from a product thumbnail to the visible
 * Navbar cart target (`[data-cart-target="desktop|mobile"]`).
 */
export function FlyToCartProvider({ children }) {
  const { prefersReducedMotion } = useDeviceCapabilities();
  const { pathname } = useLocation();
  const [flights, setFlights] = useState([]);
  const [lastLandingAt, setLastLandingAt] = useState(0);
  const nextIdRef = useRef(1);

  // Immediately clear any in-flight clones when navigating to another route
  useEffect(() => {
    setFlights((prev) => (prev.length === 0 ? prev : []));
  }, [pathname]);

  // Clear flights if reduced motion is turned on mid-flight
  useEffect(() => {
    if (prefersReducedMotion) {
      setFlights((prev) => (prev.length === 0 ? prev : []));
    }
  }, [prefersReducedMotion]);

  const handleLand = useCallback((flightId) => {
    setFlights((prev) => prev.filter((item) => item.id !== flightId));
    setLastLandingAt((prev) => Math.max(Date.now(), prev + 1));
  }, []);

  const triggerFly = useCallback(
    (sourceEl, imageSrc) => {
      if (prefersReducedMotion || !sourceEl || !imageSrc) return;
      if (typeof sourceEl.getBoundingClientRect !== "function") return;

      const sourceRect = sourceEl.getBoundingClientRect();
      if (sourceRect.width <= 0 || sourceRect.height <= 0) return;

      const targetRect = findVisibleCartTarget();
      if (!targetRect) return;

      const maxDim = 150;
      const ratio = sourceRect.height / sourceRect.width;
      const width = Math.min(sourceRect.width, maxDim);
      const height = Math.max(48, Math.min(maxDim, width * ratio));

      const startX = sourceRect.left + sourceRect.width / 2;
      const startY = sourceRect.top + sourceRect.height / 2;
      const endX = targetRect.left + targetRect.width / 2;
      const endY = targetRect.top + targetRect.height / 2;

      const dx = endX - startX;
      const arcLift = Math.min(180, Math.max(70, Math.abs(dx) * 0.25));
      const controlX = startX + dx * 0.45;
      const controlY = Math.max(
        MIN_ARC_APEX_Y,
        Math.min(startY, endY) - arcLift
      );
      const rotate = dx >= 0 ? 14 : -14;

      const id = nextIdRef.current++;
      setFlights((prev) => {
        const next = [
          ...prev,
          {
            id,
            imageSrc,
            width,
            height,
            startX,
            startY,
            endX,
            endY,
            controlX,
            controlY,
            rotate,
          },
        ];
        return next.length > MAX_CONCURRENT_FLIGHTS
          ? next.slice(next.length - MAX_CONCURRENT_FLIGHTS)
          : next;
      });
    },
    [prefersReducedMotion]
  );

  const value = useMemo(
    () => ({ triggerFly, lastLandingAt }),
    [triggerFly, lastLandingAt]
  );

  return (
    <FlyToCartContext.Provider value={value}>
      {children}
      {typeof document !== "undefined" &&
        flights.length > 0 &&
        createPortal(
          <>
            {flights.map((flight) => (
              <FlyingClone
                key={flight.id}
                flight={flight}
                onLand={handleLand}
              />
            ))}
          </>,
          document.body
        )}
    </FlyToCartContext.Provider>
  );
}
