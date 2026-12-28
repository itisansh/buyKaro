import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { FALLBACK_IMAGE, safeImageUrl, cn } from "../lib/utils.js";
import { useDeviceCapabilities } from "@/animations/useDeviceCapabilities.js";

const LOADED_IMAGE_URLS = new Set();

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
  const resolvedSrc = safeImageUrl(src, fallback);
  const [imgSrc, setImgSrc] = useState(resolvedSrc);
  const [loaded, setLoaded] = useState(
    () => isPriority || LOADED_IMAGE_URLS.has(resolvedSrc),
  );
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
    setImgSrc(resolvedSrc);
  }, [resolvedSrc]);

  useLayoutEffect(() => {
    if (lastImgSrcRef.current !== imgSrc) {
      lastImgSrcRef.current = imgSrc;
      notifiedRef.current = false;
    }
    const el = localRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      LOADED_IMAGE_URLS.add(imgSrc);
      setLoaded(true);
      if (!notifiedRef.current) {
        notifiedRef.current = true;
        onLoadRef.current?.({ target: el, currentTarget: el });
      }
    } else if (LOADED_IMAGE_URLS.has(imgSrc) || isPriority) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [imgSrc, isPriority]);

  const handleLoad = (event) => {
    LOADED_IMAGE_URLS.add(imgSrc);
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
