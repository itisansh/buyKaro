import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";

const ThemeContext = createContext(null);

function getInitialTheme() {
  try {
    return localStorage.getItem("theme") === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function applyThemeToDom(nextTheme) {
  if (typeof document === "undefined") return;
  if (nextTheme === "dark") {
    document.documentElement.setAttribute("data-theme", "dark");
  } else {
    document.documentElement.removeAttribute("data-theme");
  }
}

function getTransitionOrigin(event) {
  if (typeof window === "undefined") return { x: 0, y: 0 };

  const hasPointerCoords =
    typeof event?.clientX === "number" &&
    typeof event?.clientY === "number" &&
    (event.clientX !== 0 || event.clientY !== 0 || (typeof event?.detail === "number" && event.detail > 0));

  if (hasPointerCoords) {
    return { x: event.clientX, y: event.clientY };
  }

  const rect = event?.currentTarget?.getBoundingClientRect?.();
  if (rect && (rect.width > 0 || rect.height > 0)) {
    return {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
  }

  return {
    x: window.innerWidth / 2,
    y: window.innerHeight / 2,
  };
}

function prefersReducedMotion() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(getInitialTheme);
  const themeRef = useRef(theme);
  const activeTransitionRef = useRef(null);

  useEffect(() => {
    themeRef.current = theme;
    applyThemeToDom(theme);
    try {
      localStorage.setItem("theme", theme);
    } catch {}
  }, [theme]);

  const toggleTheme = useCallback((event) => {
    const root = document.documentElement;
    const nextTheme = themeRef.current === "dark" ? "light" : "dark";
    themeRef.current = nextTheme;

    const canUseViewTransition =
      typeof document !== "undefined" &&
      typeof document.startViewTransition === "function" &&
      !prefersReducedMotion();

    if (!canUseViewTransition) {
      applyThemeToDom(nextTheme);
      setTheme(nextTheme);
      return;
    }

    const { x, y } = getTransitionOrigin(event);
    const maxRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );

    root.dataset.themeTransitioning = "true";

    let transition;
    try {
      transition = document.startViewTransition(() => {
        applyThemeToDom(nextTheme);
        flushSync(() => {
          setTheme(nextTheme);
        });
        // Yield one microtask so MutationObserver listeners (e.g. WebGL HeroScene) snap before snapshot
        return Promise.resolve();
      });
    } catch {
      if (!activeTransitionRef.current) {
        delete root.dataset.themeTransitioning;
      }
      applyThemeToDom(nextTheme);
      setTheme(nextTheme);
      return;
    }

    activeTransitionRef.current = transition;
    const clearTransitioning = () => {
      if (activeTransitionRef.current === transition) {
        activeTransitionRef.current = null;
        delete root.dataset.themeTransitioning;
      }
    };

    if (typeof transition?.finished?.finally === "function") {
      transition.finished.finally(clearTransitioning).catch(() => {});
    } else {
      clearTransitioning();
    }

    transition.ready
      .then(() => {
        document.documentElement.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${maxRadius}px at ${x}px ${y}px)`,
            ],
          },
          {
            duration: 520,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            pseudoElement: "::view-transition-new(root)",
          },
        );
      })
      .catch(() => {});
  }, []);

  const value = useMemo(() => ({ theme, toggleTheme }), [theme, toggleTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
