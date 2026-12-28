import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useWeather } from "../../context/WeatherContext.jsx";

const DESKTOP_BREAKPOINT = 768;
const SNOW_COUNT_DESKTOP = 96;
const SNOW_COUNT_MOBILE = 42;
const RAIN_COUNT_DESKTOP = 112;
const RAIN_COUNT_MOBILE = 52;
const DEPOSIT_INTERVAL_SEC = 0.3;

const MAX_DT = 0.05;
const HALVE_FPS_THRESHOLD = 40;
const PAUSE_FPS_THRESHOLD = 25;
const PAUSE_SUSTAIN_FRAMES = 22;
const WARMUP_FRAMES = 12;

function getDprCap(width) {
  return width >= DESKTOP_BREAKPOINT ? 1.5 : 1.25;
}

function getTargetCount(mode, width) {
  const isDesktop = width >= DESKTOP_BREAKPOINT;
  if (mode === "snow") return isDesktop ? SNOW_COUNT_DESKTOP : SNOW_COUNT_MOBILE;
  if (mode === "rain") return isDesktop ? RAIN_COUNT_DESKTOP : RAIN_COUNT_MOBILE;
  return 0;
}

function isRootFlagActive(root, attr) {
  const value = root.getAttribute(attr);
  return value !== null && value !== "false";
}

function readDomFlags() {
  if (typeof document === "undefined") {
    return { theme: "light", modalOpen: false, stickyBuyBar: false };
  }
  const root = document.documentElement;
  return {
    theme: root.dataset.theme === "dark" ? "dark" : "light",
    modalOpen:
      isRootFlagActive(root, "data-nav-menu-open") ||
      isRootFlagActive(root, "data-chatbot-open"),
    stickyBuyBar: isRootFlagActive(root, "data-sticky-buy-bar"),
  };
}

function createSnowSprite(size, isDark) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const half = size / 2;
  const radius = half * 0.86;
  const grad = ctx.createRadialGradient(half, half, radius * 0.05, half, half, radius);

  if (isDark) {
    grad.addColorStop(0, "rgba(255, 255, 255, 0.98)");
    grad.addColorStop(0.45, "rgba(232, 240, 255, 0.82)");
    grad.addColorStop(0.75, "rgba(198, 214, 246, 0.32)");
    grad.addColorStop(1, "rgba(190, 210, 245, 0)");
  } else {
    // Crisp white core with cool-lavender (#cdd4e6) outer rim so flakes pop on #ffffef paper.
    grad.addColorStop(0, "rgba(255, 255, 255, 1)");
    grad.addColorStop(0.46, "rgba(250, 252, 255, 0.96)");
    grad.addColorStop(0.72, "rgba(205, 212, 230, 0.86)");
    grad.addColorStop(0.88, "rgba(168, 179, 209, 0.42)");
    grad.addColorStop(1, "rgba(205, 212, 230, 0)");
  }

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(half, half, radius, 0, Math.PI * 2);
  ctx.fill();

  if (!isDark) {
    ctx.strokeStyle = "rgba(166, 177, 208, 0.48)";
    ctx.lineWidth = Math.max(0.75, size * 0.035);
    ctx.beginPath();
    ctx.arc(half, half, radius * 0.68, 0, Math.PI * 2);
    ctx.stroke();
  }

  return canvas;
}

function buildSpriteCache(isDark) {
  return [
    createSnowSprite(16, isDark),
    createSnowSprite(24, isDark),
    createSnowSprite(36, isDark),
  ];
}

function createSnowParticle(width, height, randomizeY) {
  const depth = Math.random(); // 0 = far, 1 = near
  const spriteIndex = depth < 0.4 ? 0 : depth < 0.78 ? 1 : 2;
  const size = 5 + depth * 9.5;
  return {
    x: Math.random() * width,
    y: randomizeY ? Math.random() * height : -size - Math.random() * 48,
    vx: (Math.random() - 0.5) * (10 + depth * 12),
    vy: 26 + depth * 44,
    size,
    spriteIndex,
    swayAmp: 10 + Math.random() * 20,
    swayFreq: 0.6 + Math.random() * 1.1,
    phase: Math.random() * Math.PI * 2,
    alpha: 0.62 + depth * 0.34,
  };
}

function createRainParticle(width, height, randomizeY) {
  const depth = Math.random();
  return {
    x: Math.random() * (width + 120) - 40,
    y: randomizeY ? Math.random() * height : -30 - Math.random() * height * 0.35,
    speed: 520 + depth * 360,
    length: 12 + depth * 14,
    drift: -0.14 - depth * 0.06, // slight diagonal slant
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
 * Ambient viewport Canvas 2D weather layer (snow / rain).
 * Renders via portal at `z-[25]` with pre-rendered snow sprites, single-path batched rain,
 * FPS governor, MutationObserver theme/modal awareness, and 300ms snow deposit ticks.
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
    let depositAcc = 0;

    // FPS governor state
    let frameCount = 0;
    let avgDt = 1 / 60;
    let densityScale = 1;
    let slowFrames = 0;
    let fpsPaused = false;

    let flags = readDomFlags();
    let spriteCache = {
      light: null,
      dark: null,
    };

    const getSprites = () => {
      if (flags.theme === "dark") {
        if (!spriteCache.dark) spriteCache.dark = buildSpriteCache(true);
        return spriteCache.dark;
      }
      if (!spriteCache.light) spriteCache.light = buildSpriteCache(false);
      return spriteCache.light;
    };

    let particles = [];

    const resetGovernor = () => {
      frameCount = 0;
      avgDt = 1 / 60;
      densityScale = 1;
      slowFrames = 0;
      fpsPaused = false;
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
      ctx.clearRect(0, 0, width, height);
    };

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const canRun = () =>
      document.visibilityState === "visible" && !flags.modalOpen && !fpsPaused;

    const depositSnow = () => {
      const targets = getSnowTargetsRef.current?.();
      if (!targets || targets.length === 0) return;

      const bottomLimit = flags.stickyBuyBar ? height - 72 : height;
      const densityFactor = flags.stickyBuyBar ? 0.72 * densityScale : densityScale;

      for (let i = 0; i < targets.length; i += 1) {
        const target = targets[i];
        const rect = target?.getRect?.();
        if (!rect || rect.width <= 0 || rect.height <= 0) continue;
        if (
          rect.bottom <= 0 ||
          rect.top >= bottomLimit ||
          rect.right <= 0 ||
          rect.left >= width
        ) {
          continue;
        }
        const depositFn = target.api?.deposit;
        if (typeof depositFn !== "function") continue;

        const drops = densityFactor >= 0.9 ? (Math.random() < 0.45 ? 2 : 1) : 1;
        for (let d = 0; d < drops; d += 1) {
          const normX = Math.random();
          const amount = (0.055 + Math.random() * 0.085) * Math.max(0.5, densityFactor);
          depositFn(normX, amount);
        }
      }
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

      // Rolling FPS governor (uses rawDt clamped modestly so brief hiccups recover smoothly)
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

        if (estFps < PAUSE_FPS_THRESHOLD) {
          slowFrames += 1;
          if (slowFrames >= PAUSE_SUSTAIN_FRAMES) {
            fpsPaused = true;
            clearCanvas();
            return;
          }
        } else if (slowFrames > 0) {
          slowFrames -= 1;
        }
      }

      ctx.clearRect(0, 0, width, height);

      const stickyScale = flags.stickyBuyBar ? 0.72 : 1;
      const activeCount = Math.max(
        1,
        Math.round(particles.length * densityScale * stickyScale)
      );

      if (weather === "snow") {
        const sprites = getSprites();
        for (let i = 0; i < activeCount; i += 1) {
          const p = particles[i];
          const sway = Math.sin(timeSec * p.swayFreq + p.phase) * p.swayAmp;
          p.x += (p.vx + sway * 0.45) * dt;
          p.y += p.vy * dt;

          if (p.y > height + p.size) {
            p.y = -p.size - Math.random() * 16;
            p.x = Math.random() * width;
          } else if (p.x < -p.size) {
            p.x = width + p.size;
          } else if (p.x > width + p.size) {
            p.x = -p.size;
          }

          ctx.globalAlpha = p.alpha;
          const sprite = sprites[p.spriteIndex];
          const half = p.size / 2;
          ctx.drawImage(sprite, p.x - half, p.y - half, p.size, p.size);
        }
        ctx.globalAlpha = 1;

        depositAcc += dt;
        if (depositAcc >= DEPOSIT_INTERVAL_SEC) {
          depositAcc %= DEPOSIT_INTERVAL_SEC;
          depositSnow();
        }
      } else if (weather === "rain") {
        // Single batched path/stroke call per frame for minimal draw overhead.
        ctx.strokeStyle =
          flags.theme === "dark"
            ? "rgba(205, 222, 248, 0.30)"
            : "rgba(92, 110, 145, 0.34)";
        ctx.lineWidth = width >= DESKTOP_BREAKPOINT ? 1.15 : 1;
        ctx.lineCap = "round";
        ctx.beginPath();

        for (let i = 0; i < activeCount; i += 1) {
          const p = particles[i];
          const dx = p.speed * p.drift * dt;
          const dy = p.speed * dt;
          p.x += dx;
          p.y += dy;

          if (p.y > height + p.length || p.x < -60) {
            p.y = -p.length - Math.random() * 80;
            p.x = Math.random() * (width + 140) - 20;
          }

          const endX = p.x + p.length * p.drift;
          const endY = p.y + p.length;
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(endX, endY);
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

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        resetGovernor();
        startLoop();
      } else {
        stopLoop();
      }
    };

    const observer = new MutationObserver(() => {
      const next = readDomFlags();
      const themeChanged = next.theme !== flags.theme;
      const modalChanged = next.modalOpen !== flags.modalOpen;
      flags = next;

      if (themeChanged) {
        resetGovernor();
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

    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: [
        "data-theme",
        "data-nav-menu-open",
        "data-chatbot-open",
        "data-sticky-buy-bar",
      ],
    });

    window.addEventListener("resize", handleResize, { passive: true });
    document.addEventListener("visibilitychange", handleVisibility);

    syncSize();
    startLoop();

    return () => {
      stopLoop();
      observer.disconnect();
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("visibilitychange", handleVisibility);
      clearCanvas();
      particles = [];
      spriteCache = { light: null, dark: null };
    };
  }, [active, weather]);

  if (!active) return null;

  return createPortal(
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[25] h-full w-full"
    />,
    document.body
  );
}

export default WeatherCanvas;
