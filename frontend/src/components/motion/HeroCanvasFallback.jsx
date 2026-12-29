import { memo, useCallback, useEffect, useRef } from "react";
import { cn } from "@/lib/utils.js";
import { useWeather } from "../../context/WeatherContext";

const DOUBLE_TAP_MS = 320;
const TOUCH_PAN_Y_STYLE = { touchAction: "pan-y" };
const BADGE_INTERACTIVE_CLASS =
  "select-none bg-transparent transition-transform duration-150 ease-out active:scale-95 motion-reduce:transition-none pointer-events-auto cursor-pointer";
const BADGE_INACTIVE_CLASS =
  "select-none bg-transparent transition-transform duration-150 ease-out active:scale-95 motion-reduce:transition-none pointer-events-none";

const ORNAMENT_FX = {
  knot: {
    balloonColor: "#eacbf9",
    palette: ["#eacbf9", "#dfb4f3", "#ffffef", "#b68fd0", "#d4e6c3"],
  },
  sphere: {
    balloonColor: "#b8cca2",
    palette: ["#dbe2d1", "#b8cca2", "#ffffef", "#eacbf9", "#8fa382"],
  },
  creamBox: {
    balloonColor: "#f6ebd4",
    palette: ["#ffffef", "#f4ecd8", "#eacbf9", "#cdd4e6", "#d9c89e"],
  },
  bead: {
    balloonColor: "#dfb4f3",
    palette: ["#dfb4f3", "#eacbf9", "#cdd4e6", "#ffffef", "#a97fc4"],
  },
};

function isBlockingOverlayOpen() {
  if (typeof document === "undefined") return false;
  const root = document.documentElement;
  return (
    root.getAttribute("data-nav-menu-open") === "true" ||
    root.getAttribute("data-chatbot-open") === "true"
  );
}

/**
 * Lightweight, zero-Three.js interactive CSS/SVG corner ornaments.
 * Serves as the primary mobile (<768px) playful layer and desktop fallback
 * while Three.js hydrates or after WebGL fallback. Styled strictly with brand
 * CSS tokens so light (#ffffef) and dark modes stay crisp with zero JS loops.
 */
export const HeroCanvasFallback = memo(function HeroCanvasFallback({
  interactive = true,
  className = "",
}) {
  const { emitBurst, launchBalloon, reducedMotion } = useWeather();
  const lastTapRef = useRef({});
  const animRefs = useRef({});

  useEffect(() => {
    const anims = animRefs.current;
    return () => {
      Object.values(anims).forEach((anim) => anim?.cancel?.());
    };
  }, []);

  const triggerBounce = useCallback(
    (id, el, isDoubleTap) => {
      if (reducedMotion || !el || typeof el.animate !== "function") return;
      try {
        animRefs.current[id]?.cancel();
        const peakY = isDoubleTap ? -14 : -9;
        const peakScale = isDoubleTap ? 1.24 : 1.15;
        const spin = isDoubleTap ? 28 : 14;
        animRefs.current[id] = el.animate(
          [
            { transform: "translate3d(0, 0, 0) scale(1) rotate(0deg)" },
            {
              transform: `translate3d(0, ${peakY}px, 0) scale(${peakScale}) rotate(${spin}deg)`,
              offset: 0.35,
            },
            {
              transform: "translate3d(0, 2px, 0) scale(0.96) rotate(-6deg)",
              offset: 0.68,
            },
            { transform: "translate3d(0, 0, 0) scale(1) rotate(0deg)" },
          ],
          {
            duration: isDoubleTap ? 540 : 420,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          }
        );
      } catch {
        // Ignore WAAPI errors in restricted environments
      }
    },
    [reducedMotion]
  );

  const handleOrnamentPointerDown = useCallback(
    (event) => {
      if (!interactive || isBlockingOverlayOpen()) return;
      if (
        event.button !== undefined &&
        event.button !== 0 &&
        event.pointerType === "mouse"
      ) {
        return;
      }

      // Stop HeroSection's hero-box tap handler from doubling up on the same tap
      event.stopPropagation();

      const target = event.currentTarget;
      const id = target.dataset.heroOrnament || "knot";
      const now =
        typeof performance !== "undefined" ? performance.now() : Date.now();
      const prevTime = lastTapRef.current[id] || 0;
      const isDoubleTap = prevTime > 0 && now - prevTime <= DOUBLE_TAP_MS;
      lastTapRef.current[id] = isDoubleTap ? 0 : now;

      const rect = target.getBoundingClientRect();
      const screenX =
        Number.isFinite(event.clientX) && event.clientX > 0
          ? event.clientX
          : rect.left + rect.width / 2;
      const screenY =
        Number.isFinite(event.clientY) && event.clientY > 0
          ? event.clientY
          : rect.top + rect.height / 2;

      const fx = ORNAMENT_FX[id] || ORNAMENT_FX.knot;
      triggerBounce(id, target.firstElementChild, isDoubleTap);

      if (isDoubleTap) {
        launchBalloon?.(screenX, screenY, {
          color: fx.balloonColor,
          kind: "ornament",
        });
        emitBurst?.(screenX, screenY, {
          kind: "sparkle",
          count: 10,
          spread: 0.9,
          palette: fx.palette,
        });
      } else {
        emitBurst?.(screenX, screenY, {
          kind: "confetti",
          count: 16,
          spread: 0.95,
          palette: fx.palette,
        });
      }
    },
    [interactive, emitBurst, launchBalloon, triggerBounce]
  );

  const badgeClass = interactive ? BADGE_INTERACTIVE_CLASS : BADGE_INACTIVE_CLASS;

  return (
    <div
      aria-hidden="true"
      style={TOUCH_PAN_Y_STYLE}
      className={cn(
        "pointer-events-none absolute inset-0 select-none overflow-hidden",
        className
      )}
    >
      {/* 1. Lavender ring — upper-left corner (clear of mobile/desktop lamp & sm chips) */}
      <div
        data-hero-ornament="knot"
        onPointerDown={handleOrnamentPointerDown}
        style={TOUCH_PAN_Y_STYLE}
        className={cn(
          badgeClass,
          "absolute left-2 top-2 h-11 w-11 sm:-left-3 sm:-top-3 sm:h-14 sm:w-14 md:-left-6 md:-top-6 md:h-24 md:w-24"
        )}
      >
        <div className="h-full w-full drop-shadow-[0_2px_4px_rgba(41,41,35,0.18)] dark:drop-shadow-[0_2px_6px_rgba(0,0,0,0.4)]">
          <svg viewBox="0 0 112 112" fill="none" className="h-full w-full -rotate-12 opacity-90 md:opacity-75">
            <ellipse
              cx="56"
              cy="56"
              rx="34"
              ry="26"
              stroke="var(--lilac)"
              strokeWidth="15"
            />
            <ellipse
              cx="56"
              cy="56"
              rx="42"
              ry="34"
              stroke="var(--text)"
              strokeOpacity="0.34"
              strokeWidth="1.6"
            />
            <ellipse
              cx="56"
              cy="56"
              rx="26"
              ry="18"
              stroke="var(--color-ring)"
              strokeOpacity="0.4"
              strokeWidth="1.4"
            />
          </svg>
        </div>
      </div>

      {/* 2. Soft sage pebble — mid-left on mobile (above caption), outer lower-left on md+ */}
      <div
        data-hero-ornament="sphere"
        onPointerDown={handleOrnamentPointerDown}
        style={TOUCH_PAN_Y_STYLE}
        className={cn(
          badgeClass,
          "absolute bottom-11 left-2.5 h-8 w-8 sm:bottom-14 sm:left-1.5 sm:h-9 sm:w-9 md:-bottom-4 md:-left-3 md:h-14 md:w-14"
        )}
      >
        <div className="h-full w-full drop-shadow-[0_2px_4px_rgba(41,41,35,0.18)] dark:drop-shadow-[0_2px_6px_rgba(0,0,0,0.4)]">
          <svg viewBox="0 0 72 72" fill="none" className="h-full w-full opacity-90 md:opacity-75">
            <circle
              cx="36"
              cy="36"
              r="27"
              fill="var(--surface-alt)"
              stroke="var(--text)"
              strokeOpacity="0.32"
              strokeWidth="1.6"
            />
            <path
              d="M17 31C20 20 29 14 40 16"
              stroke="var(--bg)"
              strokeOpacity="0.85"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>

      {/* 3. Cream rounded pill — open lower-right corner on mobile, right edge on sm/md+ */}
      <div
        data-hero-ornament="creamBox"
        onPointerDown={handleOrnamentPointerDown}
        style={TOUCH_PAN_Y_STYLE}
        className={cn(
          badgeClass,
          "absolute bottom-2.5 right-2.5 h-8 w-12 sm:right-2 sm:top-[44%] sm:bottom-auto sm:h-9 sm:w-14 md:-right-3 md:bottom-4 md:top-auto md:h-12 md:w-[4.5rem]"
        )}
      >
        <div className="h-full w-full drop-shadow-[0_2px_4px_rgba(41,41,35,0.18)] dark:drop-shadow-[0_2px_6px_rgba(0,0,0,0.4)]">
          <svg viewBox="0 0 88 56" fill="none" className="h-full w-full -rotate-[12deg] opacity-90 md:opacity-75">
            <rect
              x="8"
              y="8"
              width="72"
              height="40"
              rx="20"
              fill="var(--bg)"
              stroke="var(--text)"
              strokeOpacity="0.36"
              strokeWidth="1.75"
            />
            <rect
              x="20"
              y="16"
              width="32"
              height="9"
              rx="4.5"
              fill="var(--surface-alt)"
              fillOpacity="0.95"
            />
          </svg>
        </div>
      </div>

      {/* 4. Small lilac accent capsule — mid-right edge on mobile, bottom-center edge on sm/md+ */}
      <div
        data-hero-ornament="bead"
        onPointerDown={handleOrnamentPointerDown}
        style={TOUCH_PAN_Y_STYLE}
        className={cn(
          badgeClass,
          "absolute right-2 top-[48%] h-5 w-8 sm:bottom-2.5 sm:left-[50%] sm:right-auto sm:top-auto sm:h-5 sm:w-8 md:bottom-2 md:left-[46%]"
        )}
      >
        <div className="h-full w-full drop-shadow-[0_2px_4px_rgba(41,41,35,0.18)] dark:drop-shadow-[0_2px_6px_rgba(0,0,0,0.4)]">
          <svg viewBox="0 0 40 24" fill="none" className="h-full w-full rotate-[24deg] opacity-90 md:opacity-75">
            <rect
              x="3"
              y="4"
              width="34"
              height="16"
              rx="8"
              fill="var(--lilac)"
              stroke="var(--text)"
              strokeOpacity="0.36"
              strokeWidth="1.5"
            />
          </svg>
        </div>
      </div>
    </div>
  );
});
