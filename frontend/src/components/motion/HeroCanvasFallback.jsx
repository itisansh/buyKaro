import { cn } from "@/lib/utils.js";

/**
 * Lightweight, zero-Three.js static SVG fallback echoing the 4-piece hero
 * sculpture cluster on md+ viewports. Styled strictly with brand CSS tokens
 * so light and dark modes stay synchronized with zero JS loops or bundle tax.
 */
export function HeroCanvasFallback({ className = "" }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none hidden select-none md:block absolute inset-0 overflow-hidden",
        className
      )}
    >
      {/* 1. Lavender ring — outer upper-left edge */}
      <svg
        viewBox="0 0 112 112"
        fill="none"
        className="absolute -left-6 -top-6 h-24 w-24 -rotate-12 opacity-65"
      >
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
          strokeOpacity="0.22"
          strokeWidth="1.25"
        />
        <ellipse
          cx="56"
          cy="56"
          rx="26"
          ry="18"
          stroke="var(--color-ring)"
          strokeOpacity="0.28"
          strokeWidth="1.25"
        />
      </svg>

      {/* 2. Soft sage circle — outer lower-left edge */}
      <svg
        viewBox="0 0 72 72"
        fill="none"
        className="absolute -bottom-4 -left-3 h-14 w-14 opacity-65"
      >
        <circle
          cx="36"
          cy="36"
          r="27"
          fill="var(--surface-alt)"
          stroke="var(--text)"
          strokeOpacity="0.22"
          strokeWidth="1.25"
        />
        <path
          d="M17 31C20 20 29 14 40 16"
          stroke="var(--bg)"
          strokeOpacity="0.72"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>

      {/* 3. Cream rounded pill — outer lower-right edge */}
      <svg
        viewBox="0 0 88 56"
        fill="none"
        className="absolute -right-3 bottom-4 h-12 w-18 -rotate-[12deg] opacity-65"
      >
        <rect
          x="8"
          y="8"
          width="72"
          height="40"
          rx="20"
          fill="var(--bg)"
          stroke="var(--text)"
          strokeOpacity="0.25"
          strokeWidth="1.35"
        />
        <rect
          x="20"
          y="16"
          width="32"
          height="9"
          rx="4.5"
          fill="var(--surface-alt)"
          fillOpacity="0.9"
        />
      </svg>

      {/* 4. Small lilac accent bead/capsule — bottom-center edge */}
      <svg
        viewBox="0 0 40 24"
        fill="none"
        className="absolute bottom-2 left-[46%] h-5 w-8 rotate-[24deg] opacity-65"
      >
        <rect
          x="3"
          y="4"
          width="34"
          height="16"
          rx="8"
          fill="var(--lilac)"
          stroke="var(--text)"
          strokeOpacity="0.26"
          strokeWidth="1.2"
        />
      </svg>
    </div>
  );
}
