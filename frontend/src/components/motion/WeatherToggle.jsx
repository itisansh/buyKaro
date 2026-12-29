import { useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CloudRain, Snowflake, Sun } from "lucide-react";
import { useWeather } from "../../context/WeatherContext.jsx";
import { SPRING_POP } from "@/animations/motionTokens.js";

const ICON_INITIAL = { opacity: 0, scale: 0.6, rotate: -35 };
const ICON_ANIMATE = { opacity: 1, scale: 1, rotate: 0 };
const ICON_EXIT = { opacity: 0, scale: 0.6, rotate: 35 };
const ICON_REDUCED_EXIT = { opacity: 0 };
const ICON_REDUCED_TRANSITION = { duration: 0.01 };

const WEATHER_META = {
  snow: {
    label: "Snow",
    nextLabel: "Rain",
    Icon: Snowflake,
    activeClass:
      "border-[#aeb8d4] bg-[#f4f6fc] text-[#23231f] hover:bg-[#e8ecf7] dark:border-[#6e7ca3] dark:bg-[#2d3240] dark:text-[#eef3ff] dark:hover:bg-[#383e50]",
  },
  rain: {
    label: "Rain",
    nextLabel: "Off",
    Icon: CloudRain,
    activeClass:
      "border-[#9fb0c8] bg-[#eef3f8] text-[#23231f] hover:bg-[#e2eaf2] dark:border-[#5f7694] dark:bg-[#26323e] dark:text-[#e6f0fb] dark:hover:bg-[#303f4e]",
  },
  off: {
    label: "Off",
    nextLabel: "Snow",
    Icon: Sun,
    activeClass:
      "border-border bg-card text-muted-foreground hover:bg-secondary hover:text-foreground",
  },
};

/**
 * Accessible pill button that cycles ambient weather: Snow -> Rain -> Off -> Snow.
 * Accepts optional `className` and `compact` (icon-only) props for Navbar desktop/mobile placement.
 */
function WeatherToggle({ className = "", compact = false }) {
  const { weather, cycleWeather, reducedMotion, emitPowder } = useWeather();
  const buttonRef = useRef(null);
  const meta = WEATHER_META[weather] || WEATHER_META.off;
  const { Icon } = meta;

  const labelText = reducedMotion
    ? "Weather effects disabled due to reduced motion preference"
    : `Weather effect: ${meta.label}. Switch to ${meta.nextLabel}`;

  const sizeClass = compact ? "h-9 w-9 p-0" : "h-8 px-3";

  const handleClick = () => {
    const switchingToSnow = weather === "off";
    if (switchingToSnow && !reducedMotion && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      emitPowder(rect.left + rect.width * 0.5, rect.top + rect.height * 0.5, {
        count: 4,
        dirX: 0,
        dirY: -0.9,
      });
    }
    cycleWeather();
  };

  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={handleClick}
      disabled={reducedMotion}
      aria-label={labelText}
      title={labelText}
      data-cursor="button"
      data-weather-mode={weather}
      className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border text-xs font-medium leading-none transition-colors focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[#ac6bd1] disabled:cursor-not-allowed disabled:opacity-55 ${sizeClass} ${meta.activeClass} ${className}`}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={weather}
          initial={reducedMotion ? false : ICON_INITIAL}
          animate={ICON_ANIMATE}
          exit={reducedMotion ? ICON_REDUCED_EXIT : ICON_EXIT}
          transition={reducedMotion ? ICON_REDUCED_TRANSITION : SPRING_POP}
          className="inline-flex items-center justify-center"
        >
          <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} aria-hidden="true" />
        </motion.span>
      </AnimatePresence>
      {compact ? (
        <span className="sr-only">{meta.label}</span>
      ) : (
        <span>{meta.label}</span>
      )}
    </button>
  );
}

export default WeatherToggle;
