import { useCallback, useEffect, useRef, useState } from "react";
import { FALLBACK_IMAGE, safeImageUrl, cn } from "../lib/utils.js";
import { useDeviceCapabilities } from "@/animations/useDeviceCapabilities.js";

export function SafeImage({
  src,
  alt,
  fallback = FALLBACK_IMAGE,
  className = "",
  loading,
  fetchPriority,
  decoding = "async",
  onLoad,
  onError,
  ref: externalRef,
  ...props
}) {
  const { prefersReducedMotion } = useDeviceCapabilities();
  const effectiveLoading = loading ?? (fetchPriority === "high" ? "eager" : "lazy");
  const isPriority = effectiveLoading === "eager" || fetchPriority === "high";
  const [imgSrc, setImgSrc] = useState(() => safeImageUrl(src, fallback));
  const [loaded, setLoaded] = useState(isPriority);
  const localRef = useRef(null);
  const onLoadRef = useRef(onLoad);
  const notifiedRef = useRef(false);
  const lastImgSrcRef = useRef(imgSrc);
  onLoadRef.current = onLoad;

  const hasCustomOpacity = /(?:^|\s)(?:[a-z0-9-]+:)*opacity-/.test(className);

  const setRef = useCallback(
    (node) => {
      localRef.current = node;
      if (typeof externalRef === "function") externalRef(node);
      else if (externalRef && typeof externalRef === "object") externalRef.current = node;
    },
    [externalRef],
  );

  useEffect(() => {
    setImgSrc(safeImageUrl(src, fallback));
  }, [src, fallback]);

  useEffect(() => {
    if (lastImgSrcRef.current !== imgSrc) {
      lastImgSrcRef.current = imgSrc;
      notifiedRef.current = false;
    }
    const el = localRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoaded(true);
      if (!notifiedRef.current) {
        notifiedRef.current = true;
        onLoadRef.current?.({ target: el, currentTarget: el });
      }
    } else if (!isPriority) {
      setLoaded(false);
    } else {
      setLoaded(true);
    }
  }, [imgSrc, isPriority]);

  const handleLoad = (event) => {
    setLoaded(true);
    if (!notifiedRef.current) {
      notifiedRef.current = true;
      onLoad?.(event);
    }
  };

  const handleError = (event) => {
    if (imgSrc !== fallback) {
      setImgSrc(fallback);
    } else {
      setLoaded(true);
    }
    onError?.(event);
  };

  const isVisible = loaded || isPriority || prefersReducedMotion;

  return (
    <img
      ref={setRef}
      src={imgSrc}
      alt={alt}
      loading={effectiveLoading}
      fetchPriority={fetchPriority}
      decoding={decoding}
      className={cn(
        className,
        !prefersReducedMotion && !isPriority && "transition-opacity duration-300 ease-out",
        isVisible ? !hasCustomOpacity && "opacity-100" : "opacity-0",
      )}
      onLoad={handleLoad}
      onError={handleError}
      {...props}
    />
  );
}
