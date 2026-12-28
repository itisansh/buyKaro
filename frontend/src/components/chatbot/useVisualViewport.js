import { useEffect, useState } from "react";

export function useVisualViewport() {
  const [height, setHeight] = useState(() =>
    typeof window !== "undefined" ? window.visualViewport?.height || window.innerHeight : 720,
  );

  useEffect(() => {
    const sync = () => {
      const next = window.visualViewport ? window.visualViewport.height : window.innerHeight;
      setHeight(Math.round(next));
    };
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

  return height;
}
