import { useEffect, useState } from "react";

function readViewport() {
  if (typeof window === "undefined") {
    return { height: 720, offsetTop: 0, isDesktop: true };
  }
  const vv = window.visualViewport;
  return {
    height: Math.round(vv ? vv.height : window.innerHeight),
    offsetTop: Math.round(vv ? vv.offsetTop : 0),
    isDesktop: window.matchMedia("(min-width: 640px)").matches,
  };
}

export function useVisualViewport() {
  const [viewport, setViewport] = useState(readViewport);

  useEffect(() => {
    let rafId = 0;
    const sync = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const next = readViewport();
        setViewport((prev) =>
          prev.height === next.height &&
          prev.offsetTop === next.offsetTop &&
          prev.isDesktop === next.isDesktop
            ? prev
            : next,
        );
      });
    };
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener("resize", sync);
      vv.addEventListener("scroll", sync);
    }
    window.addEventListener("resize", sync);
    return () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (vv) {
        vv.removeEventListener("resize", sync);
        vv.removeEventListener("scroll", sync);
      }
      window.removeEventListener("resize", sync);
    };
  }, []);

  return viewport;
}
