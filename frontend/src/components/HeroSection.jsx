import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Sparkles } from "lucide-react";
import { SafeImage } from "./SafeImage.jsx";
import { Button } from "@/components/ui/button";
import { gsap, ScrollTrigger, useGSAP } from "@/animations/gsapSetup.js";
import { GSAP_EASES } from "@/animations/motionTokens.js";
import {
  useIsFinePointer,
  useReducedMotion,
} from "@/animations/useDeviceCapabilities.js";
import { useMagnetic } from "@/animations/useMagnetic.js";
import { getDomFlags, subscribeDomFlags } from "@/animations/domFlags.js";
import { useWeather } from "@/context/WeatherContext.jsx";
import { Marquee } from "@/components/motion/Marquee.jsx";
import { HeroCanvas } from "@/components/motion/HeroCanvas.jsx";
import { cn } from "@/lib/utils.js";

const HERO_IMAGE =
  "https://images.pexels.com/photos/112811/pexels-photo-112811.jpeg?auto=compress&cs=tinysrgb&w=1200";

const HERO_EYEBROW_WORDS = ["The", "Everyday", "Collection"];

// Verified real categories from backend/src/db/seed.js (confirmed in Phase 0 audit)
const DEFAULT_HERO_CHIPS = [
  {
    category: "Electronics",
    positionClass: "top-4 left-4 md:top-7 md:left-5",
    rotateStyle: { transform: "rotate(-3.5deg)" },
    floatY: -4,
    floatDuration: 5.2,
    floatDelay: 0.1,
  },
  {
    category: "Footwear",
    positionClass: "top-[42%] left-4 md:top-[44%] md:left-6",
    rotateStyle: { transform: "rotate(3deg)" },
    floatY: 4,
    floatDuration: 5.8,
    floatDelay: 0.45,
  },
  {
    category: "Kitchen",
    positionClass: "bottom-14 right-4 md:bottom-[100px] md:right-6 lg:bottom-[76px]",
    rotateStyle: { transform: "rotate(-2.5deg)" },
    floatY: -4,
    floatDuration: 5.4,
    floatDelay: 0.25,
  },
  {
    category: "Furniture",
    positionClass: "bottom-4 right-4 md:bottom-14 md:right-4 lg:bottom-6 lg:right-8",
    rotateStyle: { transform: "rotate(4deg)" },
    floatY: 4,
    floatDuration: 6.0,
    floatDelay: 0.6,
  },
];

const MARQUEE_ITEMS = [
  { text: "little finds", outline: false },
  { text: "better days", outline: true },
  { text: "everyday prices", outline: false },
];

const MARQUEE_TEXT_STYLE = {
  fontFamily: "var(--font-display)",
  fontSize: "clamp(2rem, 4.8vw, 3.75rem)",
  lineHeight: 1.05,
};

const MARQUEE_TEXT_OUTLINE_STYLE = {
  ...MARQUEE_TEXT_STYLE,
  color: "transparent",
  WebkitTextStroke: "1.25px var(--text)",
};

const MARQUEE_STAR_STYLE = {
  fontSize: "clamp(1.25rem, 2.4vw, 1.9rem)",
};

const SEAL_SPIN_STYLE = {
  animation: "bk-spin 15s linear infinite",
};

const SEAL_SPARKLE_PALETTE = [
  "#eacbf9",
  "#dfb4f3",
  "#ffffef",
  "#c99ce6",
  "#f4e3ff",
];

const BLOCKING_TAP_SELECTOR =
  'button, a, [role="button"], input, select, textarea, [data-hero-ornament]';

export function HeroSection({
  onSelectCategory,
  categories,
  activeCategory = "",
}) {
  const reducedMotion = useReducedMotion();
  const isFinePointer = useIsFinePointer();
  const { emitBurst } = useWeather();
  const badgeRingId = useId();

  const [inView, setInView] = useState(true);
  const [tabHidden, setTabHidden] = useState(() => getDomFlags().tabHidden);

  const heroRef = useRef(null);
  const heroContentRef = useRef(null);
  const heroHeadlineParallaxRef = useRef(null);
  const heroImgParallaxRef = useRef(null);
  const heroImgMouseRef = useRef(null);
  const heroImgScaleRef = useRef(null);
  const heroBadgeMouseRef = useRef(null);
  const heroBadgeFloatRef = useRef(null);
  const heroBadgePopRef = useRef(null);
  const sealSvgRef = useRef(null);
  const sealHoveredRef = useRef(false);
  const heroChipsMouseRef = useRef(null);
  const underlinePathRef = useRef(null);
  const ctaWrapRef = useRef(null);
  const scrollProgressRef = useRef(0);
  const pointerRef = useRef({ x: 0, y: 0 });
  const heroCanvasInteractionRef = useRef(null);
  const lastHeroTapRef = useRef({ time: 0, x: 0, y: 0 });
  const floatTweensRef = useRef([]);
  const inViewRef = useRef(inView);
  const tabHiddenRef = useRef(tabHidden);
  const reducedMotionRef = useRef(reducedMotion);

  const visibleChips = useMemo(() => {
    if (!Array.isArray(categories) || categories.length === 0) {
      return DEFAULT_HERO_CHIPS;
    }
    const available = new Set(categories);
    const filtered = DEFAULT_HERO_CHIPS.filter((chip) =>
      available.has(chip.category)
    );
    return filtered.length > 0 ? filtered : DEFAULT_HERO_CHIPS;
  }, [categories]);

  useMagnetic(ctaWrapRef, {
    strength: 0.25,
    maxPull: 5,
  });

  // Track tab visibility via shared domFlags store so continuous loops pause in background tabs
  useEffect(() => {
    const syncFlags = (flags = getDomFlags()) => {
      const hidden = flags.tabHidden;
      tabHiddenRef.current = hidden;
      setTabHidden(hidden);
    };
    syncFlags();
    return subscribeDomFlags(syncFlags);
  }, []);

  // Track hero visibility via IntersectionObserver to pause starburst + floats off-screen
  useEffect(() => {
    const el = heroRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return undefined;

    const observer = new IntersectionObserver(
      ([entry]) => {
        inViewRef.current = entry.isIntersecting;
        setInView(entry.isIntersecting);
      },
      { threshold: 0 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Play/pause ambient float tweens and starburst seal spin based on viewport + tab visibility
  useEffect(() => {
    inViewRef.current = inView;
    tabHiddenRef.current = tabHidden;
    reducedMotionRef.current = reducedMotion;
    const shouldRun = inView && !tabHidden && !reducedMotion;
    floatTweensRef.current.forEach((tween) => {
      if (shouldRun) {
        tween.play();
      } else {
        tween.pause();
      }
    });
    if (sealSvgRef.current && !reducedMotion) {
      sealSvgRef.current.style.animationPlayState =
        shouldRun && !sealHoveredRef.current ? "running" : "paused";
    }
  }, [inView, tabHidden, reducedMotion]);

  // Single hero entrance choreography (<= 1.3s) + scroll parallax + ambient floats
  useGSAP(
    () => {
      const hero = heroRef.current;
      if (!hero || reducedMotion) return undefined;

      const loopTweens = [];

      // Prepare hand-drawn lavender underline stroke
      const underlinePath = underlinePathRef.current;
      let underlineLength = 0;
      if (underlinePath && typeof underlinePath.getTotalLength === "function") {
        underlineLength = underlinePath.getTotalLength();
        gsap.set(underlinePath, {
          strokeDasharray: underlineLength,
          strokeDashoffset: underlineLength,
        });
      }

      // One timeline keeping LCP H1 & photo visible at opacity: 1 on frame 1
      const tl = gsap.timeline({
        defaults: { ease: GSAP_EASES.standard },
      });

      // 1. Eyebrow subtle rise (remains opacity: 1 on frame 1)
      tl.from(
        ".bk-hero-eyebrow-word",
        {
          y: 10,
          duration: 0.45,
          stagger: 0.04,
          clearProps: "transform",
        },
        0
      )
        // 2. Hero headline crisp rise (remains opacity: 1 on frame 1)
        .from(
          ".bk-hero-headline-rise",
          {
            y: 14,
            duration: 0.58,
            stagger: 0.08,
            clearProps: "transform",
          },
          0
        )
        // 3. Subtext + CTA subtle rise (remains opacity: 1 & clickable on frame 1)
        .from(
          ".bk-hero-fade",
          {
            y: 14,
            duration: 0.5,
            stagger: 0.07,
            clearProps: "transform",
          },
          0.18
        );

      // 4. Hero image gentle settle (scale 1.06 -> 1, opacity: 1 from frame 1)
      if (heroImgScaleRef.current) {
        tl.fromTo(
          heroImgScaleRef.current,
          { scale: 1.06 },
          {
            scale: 1,
            duration: 0.95,
            ease: GSAP_EASES.standard,
            clearProps: "transform",
          },
          0
        );
      }

      // 5. Hand-drawn lavender SVG underline stroke (0.55s) under "Better days."
      if (underlinePath && underlineLength > 0) {
        tl.to(
          underlinePath,
          {
            strokeDashoffset: 0,
            duration: 0.55,
            ease: "power2.out",
          },
          0.42
        );
      }

      // 6. Rotating starburst seal spring pop
      if (heroBadgePopRef.current) {
        tl.from(
          heroBadgePopRef.current,
          {
            scale: 0.4,
            rotate: -28,
            opacity: 0,
            duration: 0.6,
            ease: GSAP_EASES.pop,
            clearProps: "transform,opacity",
          },
          0.32
        );
      }

      // 7. Category sticker chips pop in (animate only the visible responsive group)
      const isSmUp =
        typeof window !== "undefined" &&
        window.matchMedia("(min-width: 640px)").matches;
      const chipEls = gsap.utils.toArray(
        isSmUp ? ".bk-hero-chip-pop-desktop" : ".bk-hero-chip-pop-mobile",
        hero
      );
      if (chipEls.length > 0) {
        tl.from(
          chipEls,
          {
            scale: 0.7,
            opacity: 0,
            duration: 0.45,
            stagger: 0.06,
            ease: GSAP_EASES.pop,
            clearProps: "transform,opacity",
          },
          0.42
        );
      }

      // Ambient gentle float on starburst seal (y: ±4px, 5.2s yoyo)
      if (heroBadgeFloatRef.current) {
        loopTweens.push(
          gsap.fromTo(
            heroBadgeFloatRef.current,
            { y: -4 },
            {
              y: 4,
              duration: 5.2,
              ease: "sine.inOut",
              repeat: -1,
              yoyo: true,
            }
          )
        );
      }

      // Slow, breezy ambient float on visible desktop sticker chips (5–6s, ±4px)
      if (isSmUp) {
        gsap.utils.toArray(".bk-hero-chip-float", hero).forEach((el) => {
          const offset = Number(el.dataset.floatY) || -4;
          const duration = Number(el.dataset.floatDuration) || 5.5;
          const delay = Number(el.dataset.floatDelay) || 0;
          loopTweens.push(
            gsap.to(el, {
              y: offset,
              duration,
              delay,
              ease: "sine.inOut",
              repeat: -1,
              yoyo: true,
            })
          );
        });
      }

      floatTweensRef.current = loopTweens;
      const shouldRunFloats = inViewRef.current && !tabHiddenRef.current;
      loopTweens.forEach((tween) => {
        if (shouldRunFloats) {
          tween.play();
        } else {
          tween.pause();
        }
      });

      // Scroll-linked parallax on hero image (yPercent: 0 -> -10)
      if (heroImgParallaxRef.current) {
        gsap.fromTo(
          heroImgParallaxRef.current,
          { yPercent: 0 },
          {
            yPercent: -10,
            ease: "none",
            scrollTrigger: {
              trigger: hero,
              start: "top top",
              end: "bottom top",
              scrub: true,
            },
          }
        );
      }

      // Dedicated ScrollTrigger for 3D sculpture drift so progress starts cleanly at 0
      ScrollTrigger.create({
        trigger: hero,
        start: "top top",
        end: "bottom top",
        scrub: true,
        onUpdate: (self) => {
          scrollProgressRef.current = self.progress;
        },
      });

      // Hero content subtly eases out on scroll (scale: 0.985, opacity: 0.7)
      if (heroContentRef.current) {
        gsap.fromTo(
          heroContentRef.current,
          { scale: 1, opacity: 1 },
          {
            scale: 0.985,
            opacity: 0.7,
            ease: "none",
            scrollTrigger: {
              trigger: hero,
              start: "top top",
              end: "bottom top",
              scrub: true,
            },
          }
        );
      }

      return () => {
        loopTweens.forEach((tween) => tween.kill());
        floatTweensRef.current = [];
        scrollProgressRef.current = 0;
      };
    },
    { scope: heroRef, dependencies: [reducedMotion], revertOnUpdate: true }
  );

  // Desktop-only mouse parallax (pointer: fine only) via gsap.quickTo
  useEffect(() => {
    const hero = heroRef.current;
    if (!hero || reducedMotion || !isFinePointer) return undefined;

    const layers = [
      { el: heroHeadlineParallaxRef.current, depth: -4 },
      { el: heroImgMouseRef.current, depth: 6 },
      { el: heroBadgeMouseRef.current, depth: 13 },
      { el: heroChipsMouseRef.current, depth: 18 },
    ].filter((layer) => Boolean(layer.el));

    const controllers = layers.map(({ el, depth }) => ({
      depth,
      xTo: gsap.quickTo(el, "x", { duration: 0.5, ease: "power3.out" }),
      yTo: gsap.quickTo(el, "y", { duration: 0.5, ease: "power3.out" }),
    }));

    let cachedRect = null;
    let isHovering = false;

    const updateRect = () => {
      const rect = hero.getBoundingClientRect();
      cachedRect = rect.width && rect.height ? rect : null;
    };

    const invalidateRect = () => {
      if (isHovering) {
        cachedRect = null;
      }
    };

    const handleEnter = () => {
      if (!isHovering || !cachedRect) {
        isHovering = true;
        updateRect();
      }
    };

    const handleMove = (event) => {
      isHovering = true;
      if (!cachedRect) {
        updateRect();
      }
      if (!cachedRect) return;
      const nx = Math.max(
        -1,
        Math.min(1, ((event.clientX - cachedRect.left) / cachedRect.width - 0.5) * 2)
      );
      const ny = Math.max(
        -1,
        Math.min(1, ((event.clientY - cachedRect.top) / cachedRect.height - 0.5) * 2)
      );

      pointerRef.current.x = nx;
      pointerRef.current.y = ny;

      for (const ctrl of controllers) {
        ctrl.xTo(nx * ctrl.depth);
        ctrl.yTo(ny * ctrl.depth);
      }
    };

    const handleReset = () => {
      isHovering = false;
      cachedRect = null;
      pointerRef.current.x = 0;
      pointerRef.current.y = 0;
      for (const ctrl of controllers) {
        ctrl.xTo(0);
        ctrl.yTo(0);
      }
    };

    hero.addEventListener("pointerenter", handleEnter, { passive: true });
    hero.addEventListener("mousemove", handleMove, { passive: true });
    hero.addEventListener("mouseleave", handleReset, { passive: true });
    window.addEventListener("scroll", invalidateRect, {
      passive: true,
      capture: true,
    });
    window.addEventListener("resize", invalidateRect, { passive: true });
    window.addEventListener("blur", handleReset, { passive: true });

    return () => {
      hero.removeEventListener("pointerenter", handleEnter);
      hero.removeEventListener("mousemove", handleMove);
      hero.removeEventListener("mouseleave", handleReset);
      window.removeEventListener("scroll", invalidateRect, { capture: true });
      window.removeEventListener("resize", invalidateRect);
      window.removeEventListener("blur", handleReset);
      pointerRef.current.x = 0;
      pointerRef.current.y = 0;
      const els = layers.map((layer) => layer.el);
      gsap.killTweensOf(els);
      gsap.set(els, { clearProps: "x,y" });
    };
  }, [reducedMotion, isFinePointer]);

  const handleSealMouseEnter = useCallback(() => {
    sealHoveredRef.current = true;
    if (sealSvgRef.current && !reducedMotionRef.current) {
      sealSvgRef.current.style.animationPlayState = "paused";
    }
  }, []);

  const handleSealMouseLeave = useCallback(() => {
    sealHoveredRef.current = false;
    if (sealSvgRef.current && !reducedMotionRef.current) {
      sealSvgRef.current.style.animationPlayState =
        inViewRef.current && !tabHiddenRef.current ? "running" : "paused";
    }
  }, []);

  const handleSealClick = useCallback(
    (event) => {
      const el = event.currentTarget;
      if (!el || reducedMotionRef.current) return;

      gsap.killTweensOf(el, "scale");
      gsap
        .timeline()
        .to(el, {
          scale: 1.14,
          duration: 0.14,
          ease: "power2.out",
        })
        .to(el, {
          scale: 1,
          duration: 0.42,
          ease: "elastic.out(1, 0.45)",
          clearProps: "scale",
        });

      const rect = el.getBoundingClientRect();
      emitBurst?.(rect.left + rect.width / 2, rect.top + rect.height / 2, {
        kind: "sparkle",
        count: 16,
        spread: 240,
        palette: SEAL_SPARKLE_PALETTE,
      });
    },
    [emitBurst]
  );

  const handleChipClick = useCallback(
    (event) => {
      const category = event.currentTarget.dataset.category;
      if (category) onSelectCategory?.(category);
    },
    [onSelectCategory]
  );

  const handleHeroPhotoPointerDown = useCallback((event) => {
    if (
      event.button !== undefined &&
      event.button !== 0 &&
      event.pointerType === "mouse"
    ) {
      return;
    }
    if (event.target?.closest?.(BLOCKING_TAP_SELECTOR)) {
      return;
    }
    if (getDomFlags().modalOpen) {
      return;
    }

    const handler = heroCanvasInteractionRef.current?.handlePointerTap;
    if (typeof handler !== "function") return;

    const now =
      typeof performance !== "undefined" ? performance.now() : Date.now();
    const prev = lastHeroTapRef.current;
    const dist = Math.hypot(event.clientX - prev.x, event.clientY - prev.y);
    const isDoubleTap = prev.time > 0 && now - prev.time <= 320 && dist <= 48;

    lastHeroTapRef.current = isDoubleTap
      ? { time: 0, x: 0, y: 0 }
      : { time: now, x: event.clientX, y: event.clientY };

    handler({
      clientX: event.clientX,
      clientY: event.clientY,
      isDoubleTap,
    });
  }, []);

  const renderChipButton = (chip, compact = false) => {
    const isActive = activeCategory === chip.category;
    return (
      <button
        type="button"
        data-category={chip.category}
        aria-pressed={isActive}
        onClick={handleChipClick}
        style={chip.rotateStyle}
        className={cn(
          "pointer-events-auto rounded-full border-[1.5px] border-[var(--text)] font-semibold tracking-wide transition-transform duration-150 hover:scale-105 active:scale-[0.96] motion-reduce:transition-none",
          compact
            ? "inline-flex min-h-[36px] items-center px-3 py-1.5 text-[11px]"
            : "px-3 py-1 text-[11px] md:px-3.5 md:py-1.5 md:text-xs",
          isActive
            ? "bg-primary text-primary-foreground shadow-[4px_4px_0_var(--text)]"
            : "bg-[var(--surface)] text-[var(--text)] shadow-[4px_4px_0_var(--lilac)]"
        )}
      >
        {chip.category}
      </button>
    );
  };

  return (
    <>
      <section
        ref={heroRef}
        aria-labelledby="hero-title"
        className="relative grid overflow-x-clip rounded-xl border border-border bg-secondary md:min-h-[370px] md:grid-cols-[1.2fr_1fr]"
      >
        <div
          ref={heroContentRef}
          className="relative z-10 self-center px-5 py-5 sm:px-8 sm:py-8 md:px-12 md:py-12"
        >
          <div ref={heroHeadlineParallaxRef}>
            <span className="inline-flex flex-wrap gap-x-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
              {HERO_EYEBROW_WORDS.map((word) => (
                <span key={word} className="inline-block overflow-hidden">
                  <span className="bk-hero-eyebrow-word inline-block">
                    {word}
                  </span>
                </span>
              ))}
            </span>

            <h1
              id="hero-title"
              className="my-2 text-3xl leading-[1.08] text-foreground sm:my-3.5 sm:text-5xl md:my-4 md:text-7xl"
            >
              <span className="bk-hero-headline-rise block pb-0.5">
                Little finds.
              </span>
              <span className="relative inline-block pb-2 sm:pb-2.5">
                <em className="bk-hero-headline-rise relative z-10 inline-block">
                  Better days.
                </em>
                <svg
                  viewBox="0 0 260 22"
                  fill="none"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  className="pointer-events-none absolute -bottom-0.5 left-0 z-0 h-3 w-full sm:-bottom-1 sm:h-4"
                >
                  <path
                    ref={underlinePathRef}
                    d="M3 15.5C46 6.5 118 4.2 178 9.2C212 12 238 11.2 257 6.5"
                    stroke="var(--lilac)"
                    strokeWidth="6.5"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
            </h1>
          </div>

          <p className="bk-hero-fade max-w-md text-xs leading-5 text-muted-foreground sm:text-[13px] sm:leading-7">
            For your desk, your wardrobe, and everything in between.
            <br className="hidden sm:inline" /> Find your next everyday favourite.
          </p>

          <div className="bk-hero-fade mt-4 sm:mt-6">
            <div ref={ctaWrapRef} className="inline-flex">
              <Button
                asChild
                size="lg"
                className="neo-shadow-ink neo-shadow-hover group h-10 gap-3 border-[1.5px] border-[var(--text)] px-4 text-xs sm:h-12 sm:gap-6 sm:px-5 sm:text-sm"
              >
                <Link to="/shop" data-cursor="button">
                  <span>Explore the collection</span>
                  <ArrowUpRight
                    className="h-4 w-4 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </Link>
              </Button>
            </div>
          </div>
        </div>

        <div className="relative flex flex-col">
          <div
            onPointerDown={handleHeroPhotoPointerDown}
            className="relative z-10 aspect-[4/3] w-full select-none overflow-hidden rounded-none bg-[#e7dfcd] dark:bg-[#85816f] sm:aspect-auto sm:h-72 sm:rounded-b-xl md:h-auto md:min-h-[370px] md:flex-1 md:rounded-xl md:rounded-bl-none"
          >
            {/* Separated transform wrappers prevent GSAP scroll/mouse/Ken Burns collisions */}
            <div
              ref={heroImgParallaxRef}
              className="pointer-events-none absolute -inset-x-2 top-0 -bottom-[12%] select-none"
            >
              <div ref={heroImgMouseRef} className="h-full w-full">
                <div ref={heroImgScaleRef} className="h-full w-full select-none">
                  <SafeImage
                    src={HERO_IMAGE}
                    alt="A thoughtfully designed desk lamp"
                    loading="eager"
                    fetchPriority="high"
                    decoding="async"
                    draggable={false}
                    className="h-full w-full select-none object-cover object-top dark:opacity-90"
                  />
                </div>
              </div>
            </div>

            {/* Lazy 3D sculpture cluster framing the hero photo perimeter (z-[5] above opaque photo; lightweight tier on mobile) */}
            <HeroCanvas
              scrollProgressRef={scrollProgressRef}
              pointerRef={pointerRef}
              interactionRef={heroCanvasInteractionRef}
              inView={inView}
              tabHidden={tabHidden}
              className="pointer-events-none absolute inset-0 z-[5]"
            />

            {/* Rotating circular-text starburst SVG seal (paused off-screen & on hover; click/tap pops & sparkles) */}
            <div
              ref={heroBadgeMouseRef}
              className="pointer-events-none absolute right-3 top-3 z-20 sm:right-5 sm:top-5"
            >
              <div ref={heroBadgeFloatRef}>
                <button
                  type="button"
                  ref={heroBadgePopRef}
                  aria-label="Trigger sparkle burst"
                  onMouseEnter={handleSealMouseEnter}
                  onMouseLeave={handleSealMouseLeave}
                  onClick={handleSealClick}
                  className="pointer-events-auto relative flex h-16 w-16 cursor-pointer appearance-none items-center justify-center rounded-full border-[1.5px] border-[#292923]/85 bg-primary text-primary-foreground shadow-[3px_3px_0_rgba(41,41,35,0.85)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-secondary sm:h-24 sm:w-24 md:h-24 md:w-24 lg:h-[116px] lg:w-[116px]"
                >
                  <svg
                    ref={sealSvgRef}
                    viewBox="0 0 140 140"
                    aria-hidden="true"
                    className="h-full w-full"
                    style={reducedMotion ? undefined : SEAL_SPIN_STYLE}
                  >
                    <defs>
                      <path
                        id={badgeRingId}
                        d="M 70, 70 m -48, 0 a 48,48 0 1,1 96,0 a 48,48 0 1,1 -96,0"
                      />
                    </defs>
                    <text
                      fill="currentColor"
                      fontSize="10"
                      fontWeight="700"
                      letterSpacing="1.6"
                    >
                      <textPath
                        href={`#${badgeRingId}`}
                        startOffset="0%"
                        textLength="290"
                        lengthAdjust="spacing"
                      >
                        GOOD FINDS • GREAT POSSIBILITIES •
                      </textPath>
                    </text>
                  </svg>
                  <Sparkles
                    aria-hidden="true"
                    className="pointer-events-none absolute h-4 w-4 sm:h-6 sm:w-6 md:h-7 md:w-7"
                    strokeWidth={1.75}
                  />
                </button>
              </div>
            </div>

            {/* Floating real-category sticker chips (desktop & tablet) */}
            <div
              ref={heroChipsMouseRef}
              className="pointer-events-none absolute inset-0 z-10 hidden sm:block"
            >
              {visibleChips.map((chip) => (
                <div
                  key={chip.category}
                  className={cn("absolute", chip.positionClass)}
                >
                  <div
                    className="bk-hero-chip-float"
                    data-float-y={chip.floatY}
                    data-float-duration={chip.floatDuration}
                    data-float-delay={chip.floatDelay}
                  >
                    <div className="bk-hero-chip-pop-desktop">
                      {renderChipButton(chip, false)}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <span className="pointer-events-none absolute bottom-2.5 left-3 z-10 bg-[#ffffef]/90 px-2 py-1 text-[8px] font-medium tracking-[0.15em] text-[#292923] sm:bottom-4 sm:left-5 sm:px-3 sm:py-2 sm:text-[9px]">
              GOOD FINDS. GREAT POSSIBILITIES.
            </span>
          </div>

          {/* Mobile (360px) category sticker chip row tucked cleanly below image with zero clipping/overflow */}
          <div className="relative z-10 flex flex-wrap items-center gap-2 rounded-b-xl border-t border-border bg-secondary px-4 py-3 sm:hidden">
            {visibleChips.map((chip) => (
              <div key={chip.category} className="bk-hero-chip-pop-mobile">
                {renderChipButton(chip, true)}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Giant editorial marquee — opposite direction to AnnouncementBar, velocity boost on scroll */}
      <div
        aria-hidden="true"
        className="-mx-4 mt-5 overflow-hidden border-y border-border py-3 sm:-mx-6 sm:mt-7 sm:py-4 xl:mx-0"
      >
        <Marquee
          direction="right"
          speed={26}
          copies={3}
          pauseOnHover
          scrollVelocity
        >
          {MARQUEE_ITEMS.map((item) => (
            <span key={item.text} className="inline-flex items-center">
              <span
                style={item.outline ? MARQUEE_TEXT_OUTLINE_STYLE : MARQUEE_TEXT_STYLE}
                className={cn(
                  "px-3 italic tracking-tight sm:px-5",
                  !item.outline && "text-foreground"
                )}
              >
                {item.text}
              </span>
              <span
                className="px-2 text-[var(--color-ring)] sm:px-3"
                style={MARQUEE_STAR_STYLE}
              >
                ✦
              </span>
            </span>
          ))}
        </Marquee>
      </div>
    </>
  );
}
