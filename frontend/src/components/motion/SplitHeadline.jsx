import { useCallback, useEffect, useRef } from "react";
import { SplitText } from "gsap/SplitText";
import { gsap, useGSAP } from "@/animations/gsapSetup.js";
import { useReducedMotion } from "@/animations/useDeviceCapabilities.js";

if (typeof window !== "undefined") {
  gsap.registerPlugin(SplitText);
}

function getTextKey(node) {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(getTextKey).join("");
  if (typeof node === "object" && "props" in node && node.props?.children != null) {
    return getTextKey(node.props.children);
  }
  return "";
}

/**
 * Editorial headline reveal wrapping GSAP SplitText (`lines,words` + `mask: "lines"`).
 * - Uses `autoSplit: true` and `aria: "auto"` for responsive line breaks & screen-reader safety.
 * - Falls back to word splitting without block line masks for inline `<span>` elements.
 * - Never hides LCP text: when `triggerOnScroll={false}` or `lcpSafe={true}`, text starts
 *   immediately visible (`opacity: 1`) with a crisp subtle rise (`yPercent <= 25 -> 0`) and
 *   no `document.fonts.ready` wait or mask clipping.
 * - Stabilizes `onComplete` via ref and cleans up cleanly under React 19 StrictMode.
 * - Renders a static, immediately readable element under `prefers-reduced-motion`.
 */
export function SplitHeadline({
  children,
  as: Tag = "h2",
  className = "",
  type = "lines,words",
  mask = "lines",
  animateBy = "lines",
  delay = 0,
  stagger = 0.08,
  duration = 0.65,
  ease = "power4.out",
  yPercent = 110,
  triggerOnScroll = true,
  lcpSafe = false,
  start = "top 88%",
  once = true,
  autoSplit = true,
  aria = "auto",
  onComplete,
  ref,
  ...rest
}) {
  const internalRef = useRef(null);
  const onCompleteRef = useRef(onComplete);
  const reducedMotion = useReducedMotion();
  const isLcpSafe = Boolean(lcpSafe || !triggerOnScroll);
  const isInlineTag = Tag === "span";
  const resolvedType =
    isInlineTag && /\blines\b/.test(type)
      ? type
          .split(",")
          .map((part) => part.trim())
          .filter((part) => part && part !== "lines")
          .join(",") || "words"
      : type;
  const resolvedMask = isInlineTag || isLcpSafe ? undefined : mask;
  const resolvedAnimateBy =
    isInlineTag && animateBy === "lines" ? "words" : animateBy;
  const textKey = getTextKey(children);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  const setRef = useCallback(
    (node) => {
      internalRef.current = node;
      if (typeof ref === "function") {
        ref(node);
      } else if (ref && typeof ref === "object") {
        ref.current = node;
      }
    },
    [ref]
  );

  useGSAP(
    () => {
      const el = internalRef.current;
      if (!el || reducedMotion) return undefined;

      let cancelled = false;
      let splitInstance = null;
      let activeTween = null;
      let hasStarted = false;
      let hasCompleted = false;
      let waitedForFonts = false;

      const initSplit = () => {
        if (cancelled || !internalRef.current) return;

        const safeRise = Math.min(Math.max(0, Number(yPercent) || 0), 25);
        const startYPercent = isLcpSafe || waitedForFonts ? safeRise : yPercent;
        const startOpacity = isLcpSafe || waitedForFonts ? 1 : 0;

        splitInstance = SplitText.create(el, {
          type: resolvedType,
          mask: resolvedMask,
          autoSplit,
          aria,
          onSplit(self) {
            if (cancelled) return undefined;

            const targets =
              resolvedAnimateBy === "words" && self.words?.length
                ? self.words
                : self.lines?.length
                  ? self.lines
                  : self.words;

            if (!targets || targets.length === 0) return undefined;

            // After a one-shot reveal starts, keep re-split text visible on font/scrollbar shifts.
            if (once && (hasCompleted || hasStarted)) {
              if (activeTween) {
                activeTween.kill();
                activeTween = null;
              }
              gsap.set(targets, { clearProps: "transform,opacity" });
              if (!hasCompleted) {
                hasCompleted = true;
                if (typeof onCompleteRef.current === "function") {
                  onCompleteRef.current();
                }
              }
              return undefined;
            }

            if (activeTween) {
              activeTween.kill();
              activeTween = null;
            }

            if (!triggerOnScroll) {
              hasStarted = true;
            }

            activeTween = gsap.from(targets, {
              yPercent: startYPercent,
              opacity: startOpacity,
              duration,
              ease,
              stagger,
              delay,
              clearProps: "transform,opacity",
              scrollTrigger: triggerOnScroll
                ? {
                    trigger: el,
                    start,
                    once,
                  }
                : undefined,
              onStart: () => {
                hasStarted = true;
              },
              onComplete: () => {
                hasCompleted = true;
                if (typeof onCompleteRef.current === "function") {
                  onCompleteRef.current();
                }
              },
            });

            return undefined;
          },
        });
      };

      if (
        !isLcpSafe &&
        typeof document !== "undefined" &&
        document.fonts?.ready &&
        document.fonts.status !== "loaded"
      ) {
        waitedForFonts = true;
        document.fonts.ready.then(initSplit).catch(initSplit);
      } else {
        initSplit();
      }

      return () => {
        cancelled = true;
        if (activeTween) {
          activeTween.kill();
          activeTween = null;
        }
        if (splitInstance) {
          splitInstance.revert();
          splitInstance = null;
        }
      };
    },
    {
      scope: internalRef,
      dependencies: [
        reducedMotion,
        textKey,
        resolvedType,
        resolvedMask,
        resolvedAnimateBy,
        delay,
        stagger,
        duration,
        ease,
        yPercent,
        triggerOnScroll,
        isLcpSafe,
        start,
        once,
        autoSplit,
        aria,
      ],
      revertOnUpdate: true,
    }
  );

  return (
    <Tag ref={setRef} className={className} {...rest}>
      {children}
    </Tag>
  );
}
