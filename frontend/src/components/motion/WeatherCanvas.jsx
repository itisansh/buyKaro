import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useWeather } from "../../context/WeatherContext.jsx";
import { getDomFlags, subscribeDomFlags } from "@/animations/domFlags.js";

const DESKTOP_BREAKPOINT = 768;
const SNOW_COUNT_DESKTOP = 72;
const SNOW_COUNT_MOBILE = 38;
const RAIN_COUNT_DESKTOP = 96;
const RAIN_COUNT_MOBILE = 44;

const MAX_DT = 0.05;
const HALVE_FPS_THRESHOLD = 40;
const LOW_FPS_THRESHOLD = 25;
const LOW_SUSTAIN_FRAMES = 22;
const WARMUP_FRAMES = 12;

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function getDprCap(width) {
  return width >= DESKTOP_BREAKPOINT ? 1.5 : 1.25;
}

function getTargetCount(mode, width) {
  const isDesktop = width >= DESKTOP_BREAKPOINT;
  if (mode === "snow") return isDesktop ? SNOW_COUNT_DESKTOP : SNOW_COUNT_MOBILE;
  if (mode === "rain") return isDesktop ? RAIN_COUNT_DESKTOP : RAIN_COUNT_MOBILE;
  return 0;
}

/**
 * Single soft circular 24x24 snow-puff sprite cached per theme.
 */
function createSnowPuffSprite(isDark) {
  const size = 24;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const half = size * 0.5;
  const radius = half * 0.92;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, radius);

  if (isDark) {
    grad.addColorStop(0, "rgba(255, 255, 255, 0.85)");
    grad.addColorStop(1, "rgba(220, 234, 255, 0)");
  } else {
    grad.addColorStop(0, "rgba(255, 255, 255, 0.88)");
    grad.addColorStop(0.55, "rgba(210, 222, 238, 0.35)");
    grad.addColorStop(1, "rgba(210, 222, 238, 0)");
  }

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(half, half, radius, 0, Math.PI * 2);
  ctx.fill();

  return canvas;
}

function createSnowParticle(width, height, randomizeY) {
  const depth = Math.random();
  const size = 3.5 + depth * 4;
  const alpha = 0.42 + depth * 0.36;

  return {
    x: Math.random() * width,
    y: randomizeY ? Math.random() * height : -size - Math.random() * 48,
    vx: (Math.random() - 0.5) * (10 + depth * 12),
    vy: 24 + depth * 42,
    windVx: 0,
    windVy: 0,
    depth,
    size,
    swayAmp: 10 + Math.random() * 20,
    swayFreq: 0.55 + Math.random() * 1.05,
    phase: Math.random() * Math.PI * 2,
    alpha,
  };
}

function createRainParticle(width, height, randomizeY) {
  const depth = Math.random();
  return {
    x: Math.random() * (width + 120) - 40,
    y: randomizeY ? Math.random() * height : -30 - Math.random() * height * 0.35,
    speed: 520 + depth * 360,
    length: 12 + depth * 14,
    drift: -0.14 - depth * 0.06,
  };
}

function populateParticles(mode, count, width, height) {
  const arr = new Array(count);
  for (let i = 0; i < count; i += 1) {
    arr[i] =
      mode === "snow"
        ? createSnowParticle(width, height, true)
        : createRainParticle(width, height, true);
  }
  return arr;
}

/**
 * Ambient viewport Canvas 2D weather layer (snow / rain) positioned behind
 * the sticky Navbar (`z-[15]`). Snowflakes collide only with registered
 * `ProductCard` `SnowCap` targets via `getSnowTargets()`.
 */
function WeatherCanvas() {
  const { weather, reducedMotion, getSnowTargets } = useWeather();
  const canvasRef = useRef(null);
  const getSnowTargetsRef = useRef(getSnowTargets);

  useEffect(() => {
    getSnowTargetsRef.current = getSnowTargets;
  }, [getSnowTargets]);

  const active =
    typeof document !== "undefined" && !reducedMotion && weather !== "off";

  useEffect(() => {
    if (!active) return undefined;

    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return undefined;

    let rafId = null;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, getDprCap(width));
    let lastTime = 0;
    let timeSec = 0;

    // Pointer wind/repulsion wake state
    let pointerX = -9999;
    let pointerY = -9999;
    let pointerPrevX = -9999;
    let pointerPrevY = -9999;
    let pointerVX = 0;
    let pointerVY = 0;
    let pointerLastMoveAt = 0;
    let pointerActive = false;

    // Graceful FPS density governor (never permanently kills canvas)
    let frameCount = 0;
    let avgDt = 1 / 60;
    let densityScale = 1;
    let slowFrames = 0;

    let flags = getDomFlags();
    let spriteCache = { light: null, dark: null };
    let particles = [];
    let cachedHeaderEl = null;
    let headerBottom = 0;
    const frameCardTargets = [];

    const getSnowSprite = () => {
      if (flags.theme === "dark") {
        if (!spriteCache.dark) spriteCache.dark = createSnowPuffSprite(true);
        return spriteCache.dark;
      }
      if (!spriteCache.light) spriteCache.light = createSnowPuffSprite(false);
      return spriteCache.light;
    };

    const resetGovernor = () => {
      frameCount = 0;
      avgDt = 1 / 60;
      densityScale = 1;
      slowFrames = 0;
    };

    const syncSize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, getDprCap(width));
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const targetCount = getTargetCount(weather, width);
      if (particles.length !== targetCount) {
        particles = populateParticles(weather, targetCount, width, height);
      }
    };

    const clearCanvas = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
    };

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const canRun = () => !flags.tabHidden && !flags.modalOpen;

    const handlePointerMove = (e) => {
      const now = performance.now();
      const x = e.clientX;
      const y = e.clientY;
      if (pointerActive && pointerLastMoveAt > 0) {
        const dtSec = clamp((now - pointerLastMoveAt) / 1000, 0.008, 0.1);
        const instVX = clamp((x - pointerPrevX) / dtSec, -950, 950);
        const instVY = clamp((y - pointerPrevY) / dtSec, -950, 950);
        pointerVX = pointerVX * 0.45 + instVX * 0.55;
        pointerVY = pointerVY * 0.45 + instVY * 0.55;
      } else {
        pointerVX = 0;
        pointerVY = 0;
      }
      pointerPrevX = x;
      pointerPrevY = y;
      pointerX = x;
      pointerY = y;
      pointerLastMoveAt = now;
      pointerActive = true;
    };

    const handlePointerLeave = () => {
      pointerActive = false;
    };

    const checkSnowCollision = (prevY, p, bottomLimit) => {
      const cardCount = frameCardTargets.length;
      for (let i = 0; i < cardCount; i += 1) {
        const entry = frameCardTargets[i];
        const rect = entry.rect;
        if (rect.top < headerBottom - 2 || rect.top >= bottomLimit) continue;
        if (prevY <= rect.top + 3 && p.y >= rect.top - 1) {
          if (p.x >= rect.left + 6 && p.x <= rect.right - 6) {
            if (Math.random() < 0.86) {
              const normX = (p.x - rect.left) / rect.width;
              const amt = 0.085 + p.depth * 0.08;
              entry.api?.deposit?.(normX, amt);
              return true;
            }
          }
        }
      }
      return false;
    };

    const tick = (now) => {
      rafId = null;
      if (!canRun()) return;

      if (lastTime === 0) {
        lastTime = now;
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(MAX_DT, Math.max(0.001, rawDt));
      timeSec += dt;

      // Rolling FPS density scaling
      frameCount += 1;
      if (frameCount > WARMUP_FRAMES) {
        const sampleDt = Math.min(0.12, Math.max(0.004, rawDt));
        avgDt = avgDt * 0.9 + sampleDt * 0.1;
        const estFps = 1 / avgDt;

        if (estFps < HALVE_FPS_THRESHOLD) {
          densityScale = 0.5;
        } else if (estFps > 50 && densityScale < 1) {
          densityScale = 1;
        }

        if (estFps < LOW_FPS_THRESHOLD) {
          slowFrames += 1;
          if (slowFrames >= LOW_SUSTAIN_FRAMES) {
            densityScale = 0.45;
          }
        } else if (slowFrames > 0) {
          slowFrames -= 1;
        }
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const isDark = flags.theme === "dark";
      const stickyScale = flags.stickyBuyBar ? 0.72 : 1;
      const activeCount = Math.max(
        1,
        Math.round(particles.length * densityScale * stickyScale),
      );
      const bottomLimit = flags.stickyBuyBar ? height - 72 : height;

      if (weather === "snow") {
        // Decay cursor wind velocity when mouse pauses
        if (pointerActive && now - pointerLastMoveAt > 65) {
          const ptrDecay = Math.pow(0.04, dt);
          pointerVX *= ptrDecay;
          pointerVY *= ptrDecay;
        }

        // Snapshot ProductCard target rects ONCE per frame
        frameCardTargets.length = 0;
        const cardTargets = getSnowTargetsRef.current?.();
        if (cardTargets && cardTargets.length > 0) {
          if (!cachedHeaderEl || !cachedHeaderEl.isConnected) {
            cachedHeaderEl = document.querySelector('header[data-site-header="true"]');
          }
          headerBottom = cachedHeaderEl
            ? Math.max(0, cachedHeaderEl.getBoundingClientRect().bottom)
            : 0;

          for (let i = 0; i < cardTargets.length; i += 1) {
            const target = cardTargets[i];
            const rect = target?.getRect?.();
            if (rect && rect.width > 0 && rect.height > 0) {
              frameCardTargets.push({ rect, api: target.api });
            }
          }
        }

        const sprite = getSnowSprite();
        const wakeR = width >= DESKTOP_BREAKPOINT ? 120 : 88;
        const wakeR2 = wakeR * wakeR;
        const windDecay = Math.pow(0.06, dt);
        const checkWake = pointerActive && now - pointerLastMoveAt < 280;
        const cursorSpeedBoost = checkWake
          ? Math.min(1.6, 0.7 + Math.hypot(pointerVX, pointerVY) / 420)
          : 0;

        for (let i = 0; i < activeCount; i += 1) {
          const p = particles[i];
          const prevY = p.y;

          if (checkWake) {
            const dx = p.x - pointerX;
            const dy = p.y - pointerY;
            const distSq = dx * dx + dy * dy;
            if (distSq > 0.25 && distSq < wakeR2) {
              const dist = Math.sqrt(distSq);
              const invDist = 1 / dist;
              const falloff = (1 - dist / wakeR) ** 1.5;
              const push = (145 + p.depth * 130) * falloff * cursorSpeedBoost * dt;
              p.windVx = clamp(
                p.windVx + dx * invDist * push + pointerVX * 0.22 * falloff * dt * 10,
                -210,
                210,
              );
              p.windVy = clamp(
                p.windVy +
                  (dy * invDist * 0.65 - 0.55) * push +
                  Math.min(0, pointerVY * 0.1 * falloff * dt * 8),
                -150,
                120,
              );
            }
          }

          p.windVx *= windDecay;
          p.windVy *= windDecay;

          const sway = Math.sin(timeSec * p.swayFreq + p.phase) * p.swayAmp;
          p.x += (p.vx + sway * 0.45 + p.windVx) * dt;
          p.y += (p.vy + p.windVy) * dt;

          const landed = checkSnowCollision(prevY, p, bottomLimit);
          if (landed || p.y > height + p.size) {
            p.y = -p.size - Math.random() * 22;
            p.x = Math.random() * width;
            p.windVx = 0;
            p.windVy = 0;
          } else if (p.x < -p.size) {
            p.x = width + p.size;
          } else if (p.x > width + p.size) {
            p.x = -p.size;
          }

          ctx.globalAlpha = p.alpha;
          const half = p.size * 0.5;
          ctx.drawImage(sprite, p.x - half, p.y - half, p.size, p.size);
        }
        ctx.globalAlpha = 1;
      } else if (weather === "rain") {
        // Single batched path/stroke call per frame for minimal draw overhead.
        ctx.strokeStyle = isDark
          ? "rgba(205, 222, 248, 0.30)"
          : "rgba(92, 110, 145, 0.34)";
        ctx.lineWidth = width >= DESKTOP_BREAKPOINT ? 1.15 : 1;
        ctx.lineCap = "round";
        ctx.beginPath();

        for (let i = 0; i < activeCount; i += 1) {
          const p = particles[i];
          p.x += p.speed * p.drift * dt;
          p.y += p.speed * dt;

          if (p.y > height + p.length || p.x < -60) {
            p.y = -p.length - Math.random() * 80;
            p.x = Math.random() * (width + 140) - 20;
          }

          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + p.length * p.drift, p.y + p.length);
        }

        ctx.stroke();
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (rafId !== null || !canRun()) return;
      lastTime = 0;
      rafId = window.requestAnimationFrame(tick);
    };

    const handleResize = () => {
      syncSize();
      resetGovernor();
      startLoop();
    };

    const unsubscribeFlags = subscribeDomFlags((next) => {
      const themeChanged = next.theme !== flags.theme;
      const modalChanged = next.modalOpen !== flags.modalOpen;
      const visibilityChanged = next.tabHidden !== flags.tabHidden;
      flags = next;

      if (themeChanged) {
        resetGovernor();
      }

      if (visibilityChanged) {
        if (flags.tabHidden) {
          pointerActive = false;
          stopLoop();
        } else {
          resetGovernor();
          startLoop();
        }
        return;
      }

      if (modalChanged) {
        if (flags.modalOpen) {
          stopLoop();
          clearCanvas();
        } else {
          resetGovernor();
          startLoop();
        }
      } else if (themeChanged) {
        startLoop();
      }
    });

    window.addEventListener("resize", handleResize, { passive: true });
    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    document.addEventListener("pointerleave", handlePointerLeave, { passive: true });
    window.addEventListener("blur", handlePointerLeave, { passive: true });

    syncSize();
    startLoop();

    return () => {
      stopLoop();
      unsubscribeFlags();
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("pointermove", handlePointerMove);
      document.removeEventListener("pointerleave", handlePointerLeave);
      window.removeEventListener("blur", handlePointerLeave);
      clearCanvas();
      particles = [];
      frameCardTargets.length = 0;
      cachedHeaderEl = null;
      spriteCache = { light: null, dark: null };
    };
  }, [active, weather]);

  if (!active) return null;

  return createPortal(
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[15] h-full w-full"
    />,
    document.body,
  );
}

export default WeatherCanvas;
