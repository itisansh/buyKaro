import { useRef } from "react";
import { gsap, useGSAP } from "@/animations/gsapSetup.js";
import { useReducedMotion } from "@/animations/useDeviceCapabilities.js";
import { cn } from "@/lib/utils.js";

function StarburstSvg() {
  return (
    <svg
      width="56"
      height="56"
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="h-10 w-10 overflow-visible sm:h-14 sm:w-14"
    >
      <path
        d="M32 4 L38.5 18.5 L54 14 L46.5 28 L60 36 L44 39.5 L46 55 L32 45.5 L18 55 L20 39.5 L4 36 L17.5 28 L10 14 L25.5 18.5 Z"
        transform="translate(3 3)"
        fill="var(--text)"
      />
      <path
        d="M32 4 L38.5 18.5 L54 14 L46.5 28 L60 36 L44 39.5 L46 55 L32 45.5 L18 55 L20 39.5 L4 36 L17.5 28 L10 14 L25.5 18.5 Z"
        fill="var(--lilac)"
        stroke="var(--text)"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M32 20 L34.6 29.4 L44 32 L34.6 34.6 L32 44 L29.4 34.6 L20 32 L29.4 29.4 Z"
        fill="var(--bg)"
        stroke="var(--text)"
        strokeWidth="1.25"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function StampSvg() {
  return (
    <svg
      width="104"
      height="44"
      viewBox="0 0 116 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="h-10 w-[96px] overflow-visible sm:h-11 sm:w-[104px]"
    >
      <rect
        x="4"
        y="7"
        width="104"
        height="32"
        rx="16"
        transform="translate(3 3)"
        fill="var(--text)"
      />
      <rect
        x="4"
        y="7"
        width="104"
        height="32"
        rx="16"
        fill="var(--lilac)"
        stroke="var(--text)"
        strokeWidth="1.5"
      />
      <rect
        x="8"
        y="11"
        width="96"
        height="24"
        rx="12"
        fill="none"
        stroke="var(--text)"
        strokeWidth="1"
        strokeDasharray="3 2.5"
      />
      <text
        x="56"
        y="27"
        textAnchor="middle"
        fill="#23231f"
        fontSize="11"
        fontWeight="700"
        letterSpacing="0.18em"
        style={{ fontFamily: "var(--font-body)" }}
      >
        CURATED
      </text>
    </svg>
  );
}

const VARIANTS = {
  starburst: StarburstSvg,
  stamp: StampSvg,
};

/**
 * Playful neo-brutalist inline SVG sticker for section transitions.
 * Pops and rotates (`-14deg -> 0deg`, `back.out(1.5)`) once on scroll into view.
 */
export function DividerSticker({ variant = "starburst", className = "" }) {
  const stickerRef = useRef(null);
  const reducedMotion = useReducedMotion();
  const Svg = VARIANTS[variant] || StarburstSvg;

  useGSAP(
    () => {
      const el = stickerRef.current;
      if (!el || reducedMotion) return undefined;

      gsap.fromTo(
        el,
        { rotation: -14, scale: 0.72, opacity: 0 },
        {
          rotation: 0,
          scale: 1,
          opacity: 1,
          duration: 0.6,
          ease: "back.out(1.5)",
          clearProps: "opacity",
          scrollTrigger: {
            trigger: el,
            start: "top 90%",
            once: true,
          },
        }
      );

      return undefined;
    },
    {
      scope: stickerRef,
      dependencies: [reducedMotion, variant],
      revertOnUpdate: true,
    }
  );

  return (
    <span
      ref={stickerRef}
      aria-hidden="true"
      className={cn(
        "pointer-events-none inline-flex select-none items-center justify-center",
        className
      )}
    >
      <Svg />
    </span>
  );
}
