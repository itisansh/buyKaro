import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useReducedMotion } from "../animations/useDeviceCapabilities.js";

const STORAGE_KEY = "bk-weather";
const VALID_MODES = ["off", "snow", "rain"];
const NEXT_MODE = {
  snow: "rain",
  rain: "off",
  off: "snow",
};

const DEFAULT_CONTEXT = {
  weather: "off",
  setWeather: () => {},
  cycleWeather: () => {},
  reducedMotion: false,
  registerSnowTarget: () => {},
  unregisterSnowTarget: () => {},
  getSnowTargets: () => [],
  invalidateSnowRects: () => {},
  registerFxCanvas: () => {},
  unregisterFxCanvas: () => {},
  emitBurst: () => {},
  emitPowder: () => {},
  launchBalloon: () => {},
  launchSnowball: () => false,
};

const WeatherContext = createContext(DEFAULT_CONTEXT);

function isValidMode(mode) {
  return VALID_MODES.includes(mode);
}

function readInitialWeather() {
  if (typeof window !== "undefined") {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (isValidMode(stored)) return stored;
    } catch {
      // Ignore storage access errors (private browsing, blocked storage)
    }
  }
  return new Date().getMonth() === 11 ? "snow" : "off";
}

function persistWeather(mode) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // Ignore storage write errors
  }
}

/**
 * Provides app-wide ambient weather state, cached snow-target registry,
 * and imperative FX dispatch into `FxOverlayCanvas` with zero per-frame React state.
 */
function WeatherProvider({ children }) {
  const reducedMotion = useReducedMotion();
  const [weatherPref, setWeatherPref] = useState(readInitialWeather);

  const weatherPrefRef = useRef(weatherPref);
  const reducedMotionRef = useRef(reducedMotion);
  const targetsRef = useRef(new Map());
  const rectEpochRef = useRef(0);
  const fxCanvasRef = useRef(null);

  useEffect(() => {
    weatherPrefRef.current = weatherPref;
  }, [weatherPref]);

  useEffect(() => {
    reducedMotionRef.current = reducedMotion;
  }, [reducedMotion]);

  const invalidateSnowRects = useCallback(() => {
    rectEpochRef.current += 1;
  }, []);

  // Invalidate cached target bounding rects on scroll (capture), resize, history, or root layout shifts.
  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return undefined;
    }

    const handleInvalidate = () => {
      rectEpochRef.current += 1;
    };

    window.addEventListener("scroll", handleInvalidate, {
      capture: true,
      passive: true,
    });
    window.addEventListener("resize", handleInvalidate, { passive: true });
    window.addEventListener("orientationchange", handleInvalidate, {
      passive: true,
    });
    window.addEventListener("popstate", handleInvalidate, { passive: true });
    window.addEventListener("hashchange", handleInvalidate, { passive: true });

    let resizeObserver = null;
    if (typeof ResizeObserver === "function" && document.documentElement) {
      resizeObserver = new ResizeObserver(handleInvalidate);
      resizeObserver.observe(document.documentElement);
    }

    return () => {
      window.removeEventListener("scroll", handleInvalidate, {
        capture: true,
      });
      window.removeEventListener("resize", handleInvalidate);
      window.removeEventListener("orientationchange", handleInvalidate);
      window.removeEventListener("popstate", handleInvalidate);
      window.removeEventListener("hashchange", handleInvalidate);
      resizeObserver?.disconnect();
    };
  }, []);

  const setWeather = useCallback((mode) => {
    if (!isValidMode(mode)) return;
    weatherPrefRef.current = mode;
    setWeatherPref(mode);
    if (!reducedMotionRef.current) {
      persistWeather(mode);
    }
  }, []);

  const cycleWeather = useCallback(() => {
    const current = weatherPrefRef.current;
    const next = NEXT_MODE[current] || "snow";
    weatherPrefRef.current = next;
    setWeatherPref(next);
    if (!reducedMotionRef.current) {
      persistWeather(next);
    }
  }, []);

  const registerSnowTarget = useCallback((id, el, api) => {
    if (id == null || !api) return;
    const key = String(id);
    const entry = {
      id: key,
      el: el || null,
      api,
      cachedRect: null,
      cachedEpoch: -1,
      getRect() {
        if (entry.cachedEpoch === rectEpochRef.current && entry.cachedRect) {
          return entry.cachedRect;
        }
        if (
          !entry.el ||
          typeof entry.el.getBoundingClientRect !== "function"
        ) {
          return null;
        }
        const rect = entry.el.getBoundingClientRect();
        entry.cachedRect = rect;
        entry.cachedEpoch = rectEpochRef.current;
        return rect;
      },
    };
    targetsRef.current.set(key, entry);
  }, []);

  const unregisterSnowTarget = useCallback((id) => {
    if (id == null) return;
    targetsRef.current.delete(String(id));
  }, []);

  const getSnowTargets = useCallback(() => {
    const list = [];
    for (const [key, entry] of targetsRef.current.entries()) {
      if (entry.el && entry.el.isConnected === false) {
        targetsRef.current.delete(key);
        continue;
      }
      list.push(entry);
    }
    return list;
  }, []);

  const registerFxCanvas = useCallback((api) => {
    fxCanvasRef.current = api || null;
  }, []);

  const unregisterFxCanvas = useCallback((api) => {
    if (!api || fxCanvasRef.current === api) {
      fxCanvasRef.current = null;
    }
  }, []);

  const emitBurst = useCallback((screenX, screenY, opts) => {
    if (reducedMotionRef.current) return;
    fxCanvasRef.current?.emitBurst?.(screenX, screenY, opts);
  }, []);

  const emitPowder = useCallback((screenX, screenY, opts) => {
    if (reducedMotionRef.current) return;
    fxCanvasRef.current?.emitPowder?.(screenX, screenY, opts);
  }, []);

  const launchBalloon = useCallback((screenX, screenY, opts) => {
    if (reducedMotionRef.current) return;
    fxCanvasRef.current?.launchBalloon?.(screenX, screenY, opts);
  }, []);

  const launchSnowball = useCallback((params) => {
    if (reducedMotionRef.current) return false;
    return Boolean(fxCanvasRef.current?.launchSnowball?.(params));
  }, []);

  const weather = reducedMotion ? "off" : weatherPref;

  const value = useMemo(
    () => ({
      weather,
      setWeather,
      cycleWeather,
      reducedMotion,
      registerSnowTarget,
      unregisterSnowTarget,
      getSnowTargets,
      invalidateSnowRects,
      registerFxCanvas,
      unregisterFxCanvas,
      emitBurst,
      emitPowder,
      launchBalloon,
      launchSnowball,
    }),
    [
      weather,
      setWeather,
      cycleWeather,
      reducedMotion,
      registerSnowTarget,
      unregisterSnowTarget,
      getSnowTargets,
      invalidateSnowRects,
      registerFxCanvas,
      unregisterFxCanvas,
      emitBurst,
      emitPowder,
      launchBalloon,
      launchSnowball,
    ]
  );

  return (
    <WeatherContext.Provider value={value}>{children}</WeatherContext.Provider>
  );
}

/**
 * Returns weather state, snow target registry helpers, and imperative FX emitters.
 * Falls back to safe no-ops if called outside `<WeatherProvider>`.
 */
function useWeather() {
  return useContext(WeatherContext);
}

export { WeatherContext, WeatherProvider, useWeather };
