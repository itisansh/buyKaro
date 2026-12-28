import { useMemo, useSyncExternalStore } from "react";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const FINE_POINTER_QUERY = "(pointer: fine)";
const DESKTOP_WIDTH_QUERY = "(min-width: 768px)";

const mediaStores = new Map();

function getMediaStore(query) {
  let store = mediaStores.get(query);
  if (store) return store;

  const listeners = new Set();
  let mql = null;
  let current = false;

  const ensureMql = () => {
    if (mql || typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return mql;
    }
    mql = window.matchMedia(query);
    current = mql.matches;
    return mql;
  };

  const handleChange = (event) => {
    const next = Boolean(event.matches);
    if (next === current) return;
    current = next;
    listeners.forEach((listener) => listener());
  };

  store = {
    getSnapshot() {
      const list = ensureMql();
      return list ? list.matches : false;
    },
    getServerSnapshot() {
      return false;
    },
    subscribe(listener) {
      const list = ensureMql();
      if (!list) return () => {};

      if (listeners.size === 0) {
        current = list.matches;
        if (typeof list.addEventListener === "function") {
          list.addEventListener("change", handleChange);
        } else {
          list.addListener(handleChange);
        }
      }

      listeners.add(listener);

      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          if (typeof list.removeEventListener === "function") {
            list.removeEventListener("change", handleChange);
          } else {
            list.removeListener(handleChange);
          }
        }
      };
    },
  };

  mediaStores.set(query, store);
  return store;
}

function useMediaQuery(query) {
  const store = getMediaStore(query);
  return useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot
  );
}

/**
 * Reactively tracks `(prefers-reduced-motion: reduce)`.
 * SSR-safe, defaults to `false`.
 */
export function useReducedMotion() {
  return useMediaQuery(REDUCED_MOTION_QUERY);
}

/**
 * Reactively tracks `(pointer: fine)` (mouse/trackpad devices).
 * SSR-safe, defaults to `false`.
 */
export function useIsFinePointer() {
  return useMediaQuery(FINE_POINTER_QUERY);
}

/**
 * Reactively tracks `(min-width: 768px)` (tablet/desktop breakpoint).
 * SSR-safe, defaults to `false`.
 */
export function useIsDesktopWidth() {
  return useMediaQuery(DESKTOP_WIDTH_QUERY);
}

/**
 * Reactively tracks device motion/pointer/viewport capabilities with cleanup.
 * Backed by a module-level singleton `matchMedia` store via `useSyncExternalStore`.
 * Returns `{ prefersReducedMotion, isFinePointer, isDesktopWidth }`.
 */
export function useDeviceCapabilities() {
  const prefersReducedMotion = useReducedMotion();
  const isFinePointer = useIsFinePointer();
  const isDesktopWidth = useIsDesktopWidth();

  return useMemo(
    () => ({
      prefersReducedMotion,
      isFinePointer,
      isDesktopWidth,
    }),
    [prefersReducedMotion, isFinePointer, isDesktopWidth]
  );
}
