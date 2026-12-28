import { useEffect, useRef, useState } from "react";
import { gsap, ScrollTrigger, useGSAP } from "@/animations/gsapSetup.js";
import { useReducedMotion } from "@/animations/useDeviceCapabilities.js";
import { cn } from "@/lib/utils.js";

/**
 * Seamless infinite horizontal marquee powered by GSAP.
 * - Duplicated track (`copies >= 2`) with `aria-hidden` + `inert` on clones.
 * - Pauses automatically when off-screen (IntersectionObserver), when the tab
 *   is hidden (document.visibilityState), on hover (`pauseOnHover`), or when
 *   explicitly paused via `paused`.
 * - Optional ScrollTrigger scroll-velocity `timeScale` boost clamped to [1, 1.8].
 * - Renders a single static accessible copy under `prefers-reduced-motion`.
 */
export function Marquee({
  children,
  className = "",
  speed = 22,
  direction = "left",
  reverse = false,
  pauseOnHover = true,
  copies = 3,
  scrollVelocity = false,
  paused = false,
}) {
  const containerRef = useRef(null);
  const trackRef = useRef(null);
  const tweenRef = useRef(null);
  const isPausedRef = useRef(false);

  const reducedMotion = useReducedMotion();
  const [hovered, setHovered] = useState(false);
  const [inView, setInView] = useState(false);
  const [tabHidden, setTabHidden] = useState(() =>
    typeof document !== "undefined" ? document.visibilityState === "hidden" : false
  );

  const safeCopies = Math.max(2, Math.floor(Number(copies) || 3));
  const movesRight = direction === "right" || reverse === true;
  const shouldPause = paused || (pauseOnHover && hovered) || !inView || tabHidden;

  useEffect(() => {
    isPausedRef.current = shouldPause;
    const tween = tweenRef.current;
    if (!tween) return;
    if (shouldPause) {
      tween.pause();
    } else {
      tween.play();
    }
  }, [shouldPause]);

  useEffect(() => {
    if (typeof document === "undefined") return undefined;

    const handleVisibilityChange = () => {
      setTabHidden(document.visibilityState === "hidden");
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || reducedMotion) {
      return undefined;
    }
    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      return undefined;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        setInView(entry.isIntersecting);
      },
      { threshold: 0 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [reducedMotion]);

  useGSAP(
    () => {
      const track = trackRef.current;
      if (!track || reducedMotion) {
        tweenRef.current = null;
        return undefined;
      }

      const distancePercent = 100 / safeCopies;
      const fromX = movesRight ? -distancePercent : 0;
      const toX = movesRight ? 0 : -distancePercent;

      const tween = gsap.fromTo(
        track,
        { xPercent: fromX },
        {
          xPercent: toX,
          duration: Math.max(1, Number(speed) || 22),
          ease: "none",
          repeat: -1,
        }
      );

      tweenRef.current = tween;
      if (isPausedRef.current) {
        tween.pause();
      }

      let resetTimer = null;
      let scaleTo = null;
      let velocityTrigger = null;

      if (scrollVelocity) {
        scaleTo = gsap.quickTo(tween, "timeScale", {
          duration: 0.3,
          ease: "power3.out",
        });

        velocityTrigger = ScrollTrigger.create({
          onUpdate(self) {
            if (isPausedRef.current) return;
            const velocity = Math.abs(self.getVelocity());
            const boost = Math.min(0.8, velocity / 1125);
            const targetScale = Math.max(1, Math.min(1.8, 1 + boost));

            scaleTo(targetScale);

            if (resetTimer !== null) {
              clearTimeout(resetTimer);
            }
            resetTimer = setTimeout(() => {
              resetTimer = null;
              if (tweenRef.current === tween) {
                scaleTo(1);
              }
            }, 140);
          },
        });
      }

      return () => {
        if (resetTimer !== null) {
          clearTimeout(resetTimer);
          resetTimer = null;
        }
        if (velocityTrigger) velocityTrigger.kill();
        if (scaleTo?.tween) scaleTo.tween.kill();
        tween.kill();
        tweenRef.current = null;
      };
    },
    {
      scope: containerRef,
      dependencies: [reducedMotion, speed, movesRight, safeCopies, scrollVelocity],
      revertOnUpdate: true,
    }
  );

  if (reducedMotion) {
    return (
      <div
        ref={containerRef}
        className={cn("overflow-hidden", className)}
      >
        <div className="flex flex-wrap items-center justify-center">
          {children}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={cn("overflow-hidden", className)}
      onMouseEnter={pauseOnHover ? () => setHovered(true) : undefined}
      onMouseLeave={pauseOnHover ? () => setHovered(false) : undefined}
    >
      <div ref={trackRef} className="bk-marquee-track">
        {Array.from({ length: safeCopies }).map((_, index) => (
          <div
            key={index}
            aria-hidden={index > 0 || undefined}
            inert={index > 0 || undefined}
            className="flex shrink-0 items-center"
          >
            {children}
          </div>
        ))}
      </div>
    </div>
  );
}
