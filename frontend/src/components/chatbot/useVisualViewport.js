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
    const sync = () => setViewport(readViewport());
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener("resize", sync);
      vv.addEventListener("scroll", sync);
    }
    window.addEventListener("resize", sync);
    return () => {
      if (vv) {
        vv.removeEventListener("resize", sync);
        vv.removeEventListener("scroll", sync);
      }
      window.removeEventListener("resize", sync);
    };
  }, []);

  return viewport;
}
