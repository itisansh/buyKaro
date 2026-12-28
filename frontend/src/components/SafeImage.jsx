import { useEffect, useState } from "react";
import { FALLBACK_IMAGE, safeImageUrl } from "../lib/utils.js";

export function SafeImage({ src, alt, fallback = FALLBACK_IMAGE, className = "", ...props }) {
  const [imgSrc, setImgSrc] = useState(() => safeImageUrl(src, fallback));

  useEffect(() => {
    setImgSrc(safeImageUrl(src, fallback));
  }, [src, fallback]);

  return (
    <img
      src={imgSrc}
      alt={alt}
      className={className}
      onError={() => {
        if (imgSrc !== fallback) setImgSrc(fallback);
      }}
      {...props}
    />
  );
}
