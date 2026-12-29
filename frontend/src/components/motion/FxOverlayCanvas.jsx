import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useWeather } from "../../context/WeatherContext.jsx";

const DESKTOP_BREAKPOINT = 768;
const MAX_SNOWBALLS = 3;
const MAX_BALLOONS = 8;
const MAX_BURST_PARTICLES = 220;
const MAX_POWDER_PARTICLES = 120;
const SNOWBALL_GRAVITY = 1600;
const SNOWBALL_ORIGIN_GRACE_MS = 120;
const SNOWBALL_MAX_AGE_MS = 4500;
const MAX_DT = 0.05;

const DEFAULT_CONFETTI_PALETTE = [
  "#eacbf9",
  "#ac6bd1",
  "#ff8fab",
  "#f4b942",
  "#4ecdc4",
  "#5c6bc0",
];

const DEFAULT_SPARKLE_LIGHT = [
  "#ac6bd1",
  "#d9a5f4",
  "#e6a52e",
  "#6b82c7",
  "#f06c8e",
];

const DEFAULT_SPARKLE_DARK = [
  "#ffffff",
  "#eacbf9",
  "#ffe599",
  "#b7d5ff",
  "#ffb3c6",
];

const DEFAULT_SHATTER_LIGHT = ["#ffffff", "#eef4ff", "#b8cae6", "#8fa9d6"];
const DEFAULT_SHATTER_DARK = ["#ffffff", "#eef4ff", "#cddff8", "#a8c6f2"];

const DEFAULT_BALLOON_COLORS = [
  "#eacbf9",
  "#f5a9bc",
  "#a8d8ea",
  "#f7d794",
  "#b8e0d2",
];

function getDprCap(width) {
  return width >= DESKTOP_BREAKPOINT ? 1.5 : 1.25;
}

function isRootFlagActive(root, attr) {
  const value = root.getAttribute(attr);
  return value !== null && value !== "false";
}

function readDomFlags() {
  if (typeof document === "undefined") {
    return { theme: "light", modalOpen: false };
  }
  const root = document.documentElement;
  return {
    theme: root.dataset.theme === "dark" ? "dark" : "light",
    modalOpen:
      isRootFlagActive(root, "data-nav-menu-open") ||
      isRootFlagActive(root, "data-chatbot-open"),
  };
}

function createPowderSprite(isDark) {
  const size = 40;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 1, half, half, half);
  if (isDark) {
    grad.addColorStop(0, "rgba(255, 255, 255, 0.84)");
    grad.addColorStop(0.5, "rgba(222, 236, 255, 0.38)");
    grad.addColorStop(1, "rgba(196, 218, 250, 0)");
  } else {
    // Solid frosty white tapering into cool ice-blue #b8cae6 halo for warm #ffffef paper
    grad.addColorStop(0, "rgba(255, 255, 255, 0.96)");
    grad.addColorStop(0.46, "rgba(238, 244, 255, 0.82)");
    grad.addColorStop(0.72, "rgba(184, 202, 230, 0.52)");
    grad.addColorStop(0.9, "rgba(143, 169, 214, 0.18)");
    grad.addColorStop(1, "rgba(184, 202, 230, 0)");
  }

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(half, half, half, 0, Math.PI * 2);
  ctx.fill();
  return canvas;
}

function drawFourPointStar(ctx, size) {
  const inner = size * 0.28;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.quadraticCurveTo(inner, -inner, size, 0);
  ctx.quadraticCurveTo(inner, inner, 0, size);
  ctx.quadraticCurveTo(-inner, inner, -size, 0);
  ctx.quadraticCurveTo(-inner, -inner, 0, -size);
  ctx.closePath();
}

/**
 * Full-viewport imperative Canvas 2D FX overlay rendered at `z-[80]`.
 * Only runs its `requestAnimationFrame` loop while effects are active (0 CPU idle).
 * Supports confetti/sparkle/shatter bursts, powder puffs, tappable rising balloons/ornaments,
 * and physics snowballs that collide with registered snow targets.
 */
function FxOverlayCanvas() {
  const {
    reducedMotion,
    registerFxCanvas,
    unregisterFxCanvas,
    getSnowTargets,
  } = useWeather();

  const canvasRef = useRef(null);
  const reducedMotionRef = useRef(reducedMotion);
  const getSnowTargetsRef = useRef(getSnowTargets);
  const clearAllRef = useRef(null);

  useEffect(() => {
    reducedMotionRef.current = reducedMotion;
  }, [reducedMotion]);

  useEffect(() => {
    getSnowTargetsRef.current = getSnowTargets;
  }, [getSnowTargets]);

  useEffect(() => {
    if (typeof document === "undefined" || typeof window === "undefined") {
      return undefined;
    }

    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return undefined;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, getDprCap(width));
    let sized = false;
    let rafId = null;
    let lastTime = 0;
    let balloonListenerAttached = false;
    let flags = readDomFlags();

    const bursts = [];
    const powders = [];
    const balloons = [];
    const snowballs = [];
    const frameTargetRects = [];
    const powderSprites = { light: null, dark: null };

    const getPowderSprite = () => {
      if (flags.theme === "dark") {
        if (!powderSprites.dark) powderSprites.dark = createPowderSprite(true);
        return powderSprites.dark;
      }
      if (!powderSprites.light) powderSprites.light = createPowderSprite(false);
      return powderSprites.light;
    };

    const syncSize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, getDprCap(width));
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      sized = true;
    };

    const clearCanvas = () => {
      if (!sized) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
    };

    const hasActive = () =>
      bursts.length > 0 ||
      powders.length > 0 ||
      balloons.length > 0 ||
      snowballs.length > 0;

    const detachBalloonListener = () => {
      if (!balloonListenerAttached) return;
      window.removeEventListener("pointerdown", handleWindowPointerDown);
      balloonListenerAttached = false;
    };

    const attachBalloonListener = () => {
      if (balloonListenerAttached) return;
      window.addEventListener("pointerdown", handleWindowPointerDown, {
        passive: true,
      });
      balloonListenerAttached = true;
    };

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const clearAll = () => {
      bursts.length = 0;
      powders.length = 0;
      balloons.length = 0;
      snowballs.length = 0;
      detachBalloonListener();
      stopLoop();
      clearCanvas();
    };

    const spawnBurst = (screenX, screenY, opts = {}) => {
      if (
        reducedMotionRef.current ||
        document.visibilityState === "hidden" ||
        flags.modalOpen
      ) {
        return;
      }
      if (!sized) syncSize();

      const kind = opts.kind || "confetti";
      const isDark = flags.theme === "dark";
      const isMobile = width < DESKTOP_BREAKPOINT;

      const defaultCount =
        kind === "shatter"
          ? isMobile
            ? 18
            : 28
          : kind === "sparkle"
            ? isMobile
              ? 12
              : 18
            : isMobile
              ? 16
              : 24;

      const count = Math.min(48, Math.max(1, Number(opts.count) || defaultCount));
      const spread = Number(opts.spread) || (kind === "shatter" ? 260 : 280);
      const palette =
        Array.isArray(opts.palette) && opts.palette.length > 0
          ? opts.palette
          : kind === "shatter"
            ? isDark
              ? DEFAULT_SHATTER_DARK
              : DEFAULT_SHATTER_LIGHT
            : kind === "sparkle"
              ? isDark
                ? DEFAULT_SPARKLE_DARK
                : DEFAULT_SPARKLE_LIGHT
              : DEFAULT_CONFETTI_PALETTE;

      const available = MAX_BURST_PARTICLES - bursts.length;
      if (available <= 0) {
        bursts.splice(0, Math.min(count, Math.ceil(bursts.length * 0.4)));
      }

      for (let i = 0; i < count; i += 1) {
        const angle =
          kind === "confetti"
            ? -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.45
            : Math.random() * Math.PI * 2;
        const speed = spread * (0.35 + Math.random() * 0.85);
        const shapeRoll = Math.random();
        const shape =
          kind === "sparkle"
            ? "star"
            : kind === "shatter"
              ? shapeRoll < 0.55
                ? "diamond"
                : "circle"
              : shapeRoll < 0.68
                ? "rect"
                : shapeRoll < 0.88
                  ? "diamond"
                  : "circle";

        const maxLife =
          kind === "shatter"
            ? 0.45 + Math.random() * 0.35
            : kind === "sparkle"
              ? 0.55 + Math.random() * 0.35
              : 0.78 + Math.random() * 0.48;

        bursts.push({
          kind,
          shape,
          x: screenX,
          y: screenY,
          vx: Math.cos(angle) * speed,
          vy:
            Math.sin(angle) * speed -
            (kind === "confetti" ? 90 + Math.random() * 90 : 0),
          gravity: kind === "shatter" ? 920 : kind === "sparkle" ? 180 : 540,
          drag: kind === "confetti" ? 0.945 : kind === "shatter" ? 0.92 : 0.91,
          size:
            kind === "confetti"
              ? 4.5 + Math.random() * 4.5
              : kind === "shatter"
                ? 2.8 + Math.random() * 3.8
                : 3.5 + Math.random() * 4,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * (kind === "confetti" ? 12 : 7),
          flip: Math.random() * Math.PI * 2,
          vflip: 5 + Math.random() * 8,
          color: palette[Math.floor(Math.random() * palette.length)],
          life: 0,
          maxLife,
        });
      }

      if (bursts.length > MAX_BURST_PARTICLES) {
        bursts.splice(0, bursts.length - MAX_BURST_PARTICLES);
      }

      ensureLoop();
    };

    const spawnPowder = (screenX, screenY, opts = {}) => {
      if (
        reducedMotionRef.current ||
        document.visibilityState === "hidden" ||
        flags.modalOpen
      ) {
        return;
      }
      if (!sized) syncSize();

      const count = Math.min(18, Math.max(1, Number(opts.count) || 6));
      const dirX = Number.isFinite(opts.dirX) ? opts.dirX : 0;
      const dirY = Number.isFinite(opts.dirY) ? opts.dirY : -1;

      for (let i = 0; i < count; i += 1) {
        powders.push({
          x: screenX + (Math.random() - 0.5) * 14,
          y: screenY + (Math.random() - 0.5) * 8,
          vx: dirX * (25 + Math.random() * 55) + (Math.random() - 0.5) * 48,
          vy: dirY * (28 + Math.random() * 52) - 18 - Math.random() * 30,
          size: 8 + Math.random() * 10,
          grow: 16 + Math.random() * 18,
          alpha: 0.65 + Math.random() * 0.25,
          life: 0,
          maxLife: 0.48 + Math.random() * 0.34,
        });
      }

      if (powders.length > MAX_POWDER_PARTICLES) {
        powders.splice(0, powders.length - MAX_POWDER_PARTICLES);
      }

      ensureLoop();
    };

    const spawnBalloon = (screenX, screenY, opts = {}) => {
      if (
        reducedMotionRef.current ||
        document.visibilityState === "hidden" ||
        flags.modalOpen
      ) {
        return;
      }
      if (!sized) syncSize();

      const kind = opts.kind === "ornament" ? "ornament" : "balloon";
      const color =
        opts.color ||
        DEFAULT_BALLOON_COLORS[
          Math.floor(Math.random() * DEFAULT_BALLOON_COLORS.length)
        ];

      if (balloons.length >= MAX_BALLOONS) {
        balloons.shift();
      }

      balloons.push({
        x: screenX,
        y: screenY,
        baseX: screenX,
        vy: -(66 + Math.random() * 30),
        radius:
          kind === "ornament"
            ? 14 + Math.random() * 4
            : 16 + Math.random() * 5,
        swayAmp: 14 + Math.random() * 18,
        swayFreq: 1.4 + Math.random() * 0.9,
        phase: Math.random() * Math.PI * 2,
        color,
        kind,
        age: 0,
        maxAge: 9.5,
        scale: 0.3,
      });

      attachBalloonListener();
      ensureLoop();
    };

    const spawnSnowball = (params) => {
      if (
        reducedMotionRef.current ||
        document.visibilityState === "hidden" ||
        flags.modalOpen
      ) {
        return false;
      }
      if (!params || !Number.isFinite(params.x) || !Number.isFinite(params.y)) {
        return false;
      }
      if (snowballs.length >= MAX_SNOWBALLS) return false;
      if (!sized) syncSize();

      const isMobile = width < DESKTOP_BREAKPOINT;
      snowballs.push({
        x: params.x,
        y: params.y,
        vx: Number.isFinite(params.vx) ? params.vx : 0,
        vy: Number.isFinite(params.vy) ? params.vy : -520,
        originId: params.originId != null ? String(params.originId) : null,
        bornAt: performance.now(),
        radius: isMobile ? 7.5 : 9,
        trailX: new Float32Array(8),
        trailY: new Float32Array(8),
        trailHead: 0,
        trailLen: 0,
      });

      ensureLoop();
      return true;
    };

    function handleWindowPointerDown(event) {
      if (balloons.length === 0 || flags.modalOpen || reducedMotionRef.current) {
        return;
      }
      const px = event.clientX;
      const py = event.clientY;
      const hitScale = event.pointerType === "touch" ? 1.55 : 1.35;

      // Test topmost balloon first.
      for (let i = balloons.length - 1; i >= 0; i -= 1) {
        const b = balloons[i];
        const hitR = Math.max(24, b.radius * hitScale);
        const dx = px - b.x;
        const dy = py - b.y;
        if (dx * dx + dy * dy <= hitR * hitR) {
          balloons.splice(i, 1);
          spawnBurst(b.x, b.y, {
            kind: "sparkle",
            count: 16,
            spread: 210,
            palette: [b.color, "#ffffff", "#eacbf9", "#f4b942"],
          });
          spawnBurst(b.x, b.y, {
            kind: "confetti",
            count: 10,
            spread: 190,
            palette: [b.color, "#ac6bd1", "#ffffff", "#f4b942"],
          });
          if (balloons.length === 0) {
            detachBalloonListener();
          }
          break;
        }
      }
    }

    const shatterAt = (x, y, isMobile) => {
      const count = isMobile ? 14 + Math.floor(Math.random() * 8) : 24 + Math.floor(Math.random() * 12);
      spawnBurst(x, y, {
        kind: "shatter",
        count,
        spread: isMobile ? 220 : 280,
      });
    };

    const drawBalloon = (b, isDark) => {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.scale(b.scale, b.scale);

      const r = b.radius;
      const swayTilt = Math.cos(b.age * b.swayFreq + b.phase) * 0.14;

      // String trailing underneath
      ctx.strokeStyle = isDark
        ? "rgba(255, 255, 239, 0.45)"
        : "rgba(41, 41, 35, 0.35)";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      const startY = b.kind === "ornament" ? r : r * 1.18;
      ctx.moveTo(0, startY);
      ctx.quadraticCurveTo(
        -swayTilt * 45,
        startY + r * 0.9,
        swayTilt * 30,
        startY + r * 1.9
      );
      ctx.stroke();

      ctx.rotate(swayTilt);

      if (b.kind === "ornament") {
        // Metallic cap collar
        ctx.fillStyle = isDark ? "#f3cd7a" : "#292923";
        ctx.fillRect(-r * 0.24, -r - 4, r * 0.48, 5);
        ctx.strokeStyle = isDark ? "#f3cd7a" : "#292923";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(0, -r - 6, 2.5, Math.PI, 0);
        ctx.stroke();

        // Round bauble
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();

        // Subtle decorative ribbon stripe
        ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.92, -0.3, Math.PI + 0.3);
        ctx.stroke();

        ctx.strokeStyle = isDark
          ? "rgba(255, 255, 255, 0.45)"
          : "rgba(41, 41, 35, 0.28)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        // Classic oval balloon
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.88, r * 1.08, 0, 0, Math.PI * 2);
        ctx.fill();

        // Balloon knot
        ctx.beginPath();
        ctx.moveTo(-3, r * 1.06);
        ctx.lineTo(3, r * 1.06);
        ctx.lineTo(0, r * 1.22);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = isDark
          ? "rgba(255, 255, 255, 0.42)"
          : "rgba(41, 41, 35, 0.24)";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.88, r * 1.08, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Glossy specular highlight
      ctx.fillStyle = "rgba(255, 255, 255, 0.58)";
      ctx.beginPath();
      ctx.ellipse(-r * 0.32, -r * 0.34, r * 0.16, r * 0.3, 0.45, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    };

    const drawSnowball = (sb, isDark, depthScale) => {
      // Soft trail dots from fixed-size ring buffer (zero per-frame allocations)
      const len = sb.trailLen;
      if (len > 0) {
        ctx.fillStyle = isDark ? "#dceaff" : "#b8cae6";
        const start = sb.trailLen < 8 ? 0 : sb.trailHead;
        for (let t = 0; t < len; t += 1) {
          const idx = (start + t) & 7;
          const ratio = (t + 1) / len;
          ctx.globalAlpha = ratio * (isDark ? 0.38 : 0.48);
          ctx.beginPath();
          ctx.arc(sb.trailX[idx], sb.trailY[idx], sb.radius * (0.28 + ratio * 0.42), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      const r = sb.radius * depthScale;

      // Subtle cool ice-blue outer shadow halo on light paper so fast balls stay legible
      if (!isDark) {
        ctx.fillStyle = "rgba(110, 138, 186, 0.24)";
        ctx.beginPath();
        ctx.arc(sb.x + 1.5, sb.y + 2, r + 2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Base sphere
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(sb.x, sb.y, r, 0, Math.PI * 2);
      ctx.fill();

      // Cool ice-blue shading crescent on lower-right side
      ctx.save();
      ctx.beginPath();
      ctx.arc(sb.x, sb.y, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = isDark ? "#bfd6f8" : "#b8cae6";
      ctx.beginPath();
      ctx.arc(sb.x + r * 0.38, sb.y + r * 0.36, r * 0.96, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(sb.x - r * 0.22, sb.y - r * 0.24, r * 0.86, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Crisp ice-blue rim outline
      ctx.strokeStyle = isDark
        ? "rgba(210, 226, 252, 0.68)"
        : "rgba(118, 146, 198, 0.72)";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(sb.x, sb.y, r, 0, Math.PI * 2);
      ctx.stroke();
    };

    const tick = (now) => {
      rafId = null;

      if (
        reducedMotionRef.current ||
        document.visibilityState === "hidden" ||
        flags.modalOpen
      ) {
        return;
      }

      if (lastTime === 0) {
        lastTime = now;
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const dt = Math.min(MAX_DT, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const isDark = flags.theme === "dark";
      const isMobile = width < DESKTOP_BREAKPOINT;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // 1. Powder puffs
      if (powders.length > 0) {
        const sprite = getPowderSprite();
        for (let i = powders.length - 1; i >= 0; i -= 1) {
          const p = powders[i];
          p.life += dt;
          if (p.life >= p.maxLife) {
            powders.splice(i, 1);
            continue;
          }
          const drag = Math.pow(0.92, dt * 60);
          p.vx *= drag;
          p.vy = p.vy * drag + 16 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.size += p.grow * dt;

          const t = p.life / p.maxLife;
          ctx.globalAlpha = p.alpha * (1 - t * t);
          const half = p.size * 0.5;
          ctx.drawImage(sprite, p.x - half, p.y - half, p.size, p.size);
        }
        ctx.globalAlpha = 1;
      }

      // 2. Confetti / sparkle / shatter bursts (direct setTransform avoids save/restore churn)
      if (bursts.length > 0) {
        const shatterStroke = "rgba(118, 146, 198, 0.56)";
        for (let i = bursts.length - 1; i >= 0; i -= 1) {
          const p = bursts[i];
          p.life += dt;
          if (p.life >= p.maxLife) {
            bursts.splice(i, 1);
            continue;
          }
          const drag = Math.pow(p.drag, dt * 60);
          p.vx *= drag;
          p.vy = p.vy * drag + p.gravity * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.rot += p.vrot * dt;
          p.flip += p.vflip * dt;

          const t = p.life / p.maxLife;
          ctx.globalAlpha = t < 0.7 ? 1 : Math.max(0, 1 - (t - 0.7) / 0.3);
          ctx.fillStyle = p.color;

          const c = Math.cos(p.rot) * dpr;
          const s = Math.sin(p.rot) * dpr;
          const tx = p.x * dpr;
          const ty = p.y * dpr;

          if (p.shape === "rect") {
            const scaleY = 0.25 + Math.abs(Math.cos(p.flip)) * 0.75;
            ctx.setTransform(c, s, -s * scaleY, c * scaleY, tx, ty);
            ctx.fillRect(-p.size * 0.65, -p.size * 0.35, p.size * 1.3, p.size * 0.7);
          } else if (p.shape === "star") {
            const twinkle = 0.72 + Math.sin(p.life * 20) * 0.28;
            ctx.setTransform(c * twinkle, s * twinkle, -s * twinkle, c * twinkle, tx, ty);
            drawFourPointStar(ctx, p.size);
            ctx.fill();
          } else if (p.shape === "diamond") {
            ctx.setTransform(c, s, -s, c, tx, ty);
            const sz = p.size * 0.75;
            ctx.beginPath();
            ctx.moveTo(0, -sz);
            ctx.lineTo(sz * 0.75, 0);
            ctx.lineTo(0, sz);
            ctx.lineTo(-sz * 0.75, 0);
            ctx.closePath();
            ctx.fill();
            if (p.kind === "shatter" && !isDark) {
              ctx.strokeStyle = shatterStroke;
              ctx.lineWidth = 0.8;
              ctx.stroke();
            }
          } else {
            ctx.setTransform(c, s, -s, c, tx, ty);
            ctx.beginPath();
            ctx.arc(0, 0, p.size * 0.5, 0, Math.PI * 2);
            ctx.fill();
            if (p.kind === "shatter" && !isDark) {
              ctx.strokeStyle = shatterStroke;
              ctx.lineWidth = 0.75;
              ctx.stroke();
            }
          }
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.globalAlpha = 1;
      }

      // 3. Rising balloons / mini-ornaments
      for (let i = balloons.length - 1; i >= 0; i -= 1) {
        const b = balloons[i];
        b.age += dt;
        b.y += b.vy * dt;
        b.x = b.baseX + Math.sin(b.age * b.swayFreq + b.phase) * b.swayAmp;
        b.scale = Math.min(1, b.scale + dt * 4.5);

        if (b.age >= b.maxAge || b.y < -b.radius * 4.2) {
          balloons.splice(i, 1);
          continue;
        }
        drawBalloon(b, isDark);
      }
      if (balloons.length === 0) {
        detachBalloonListener();
      }

      // 4. In-flight snowballs with single-pass cached snow-target collision
      if (snowballs.length > 0) {
        frameTargetRects.length = 0;
        const targets = getSnowTargetsRef.current?.() || [];
        for (let t = 0; t < targets.length; t += 1) {
          const target = targets[t];
          const rect = target?.getRect?.();
          if (rect && rect.width > 0 && rect.height > 0) {
            frameTargetRects.push({ id: target.id, api: target.api, rect });
          }
        }

        for (let i = snowballs.length - 1; i >= 0; i -= 1) {
          const sb = snowballs[i];
          const elapsed = now - sb.bornAt;
          if (elapsed > SNOWBALL_MAX_AGE_MS) {
            snowballs.splice(i, 1);
            continue;
          }

          sb.trailX[sb.trailHead] = sb.x;
          sb.trailY[sb.trailHead] = sb.y;
          sb.trailHead = (sb.trailHead + 1) & 7;
          if (sb.trailLen < 8) sb.trailLen += 1;

          const drag = Math.pow(0.992, dt * 60);
          sb.vx *= drag;
          sb.vy = sb.vy * drag + SNOWBALL_GRAVITY * dt;
          sb.x += sb.vx * dt;
          sb.y += sb.vy * dt;

          // Target collision (skip origin card during first 120ms)
          let hit = false;
          const pad = sb.radius * 0.65;
          for (let t = 0; t < frameTargetRects.length; t += 1) {
            const entry = frameTargetRects[t];
            if (
              sb.originId !== null &&
              entry.id === sb.originId &&
              elapsed < SNOWBALL_ORIGIN_GRACE_MS
            ) {
              continue;
            }
            const rect = entry.rect;
            if (
              sb.x >= rect.left - pad &&
              sb.x <= rect.right + pad &&
              sb.y >= rect.top - pad &&
              sb.y <= rect.bottom + pad
            ) {
              hit = true;
              shatterAt(sb.x, sb.y, isMobile);
              entry.api?.onSnowballHit?.(sb.x, sb.y);
              break;
            }
          }

          if (hit) {
            snowballs.splice(i, 1);
            continue;
          }

          // Edge / bottom shatter
          if (sb.y >= height - sb.radius) {
            shatterAt(Math.min(width - 6, Math.max(6, sb.x)), height - 4, isMobile);
            snowballs.splice(i, 1);
            continue;
          }

          if (
            (sb.x <= sb.radius || sb.x >= width - sb.radius) &&
            sb.y > 0 &&
            sb.y < height
          ) {
            shatterAt(
              sb.x <= sb.radius ? 4 : width - 4,
              sb.y,
              isMobile
            );
            snowballs.splice(i, 1);
            continue;
          }

          if (sb.x < -60 || sb.x > width + 60 || sb.y < -320) {
            snowballs.splice(i, 1);
            continue;
          }

          // Depth-scale arc boosts slightly near the apex of flight
          const apexFactor = Math.max(0, 1 - Math.abs(sb.vy) / 900);
          const depthScale = 0.94 + apexFactor * 0.28;
          drawSnowball(sb, isDark, depthScale);
        }
      }

      if (hasActive()) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        clearCanvas();
      }
    };

    function ensureLoop() {
      if (
        rafId !== null ||
        !hasActive() ||
        reducedMotionRef.current ||
        document.visibilityState === "hidden" ||
        flags.modalOpen
      ) {
        return;
      }
      lastTime = 0;
      rafId = window.requestAnimationFrame(tick);
    }

    const handleResize = () => {
      syncSize();
      if (hasActive()) ensureLoop();
    };

    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        stopLoop();
      } else if (hasActive()) {
        ensureLoop();
      }
    };

    const observer = new MutationObserver(() => {
      const next = readDomFlags();
      const modalChanged = next.modalOpen !== flags.modalOpen;
      flags = next;
      if (modalChanged) {
        if (flags.modalOpen) {
          stopLoop();
          clearCanvas();
          canvas.style.visibility = "hidden";
        } else {
          canvas.style.visibility = "";
          if (hasActive()) {
            ensureLoop();
          }
        }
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

    const api = {
      emitBurst: spawnBurst,
      emitPowder: spawnPowder,
      launchBalloon: spawnBalloon,
      launchSnowball: spawnSnowball,
    };

    clearAllRef.current = clearAll;
    syncSize();
    canvas.style.visibility = flags.modalOpen ? "hidden" : "";
    registerFxCanvas(api);
    window.addEventListener("resize", handleResize, { passive: true });
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      clearAllRef.current = null;
      unregisterFxCanvas(api);
      clearAll();
      canvas.style.visibility = "";
      observer.disconnect();
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("visibilitychange", handleVisibility);
      powderSprites.light = null;
      powderSprites.dark = null;
    };
  }, [registerFxCanvas, unregisterFxCanvas]);

  // Immediately purge live FX arrays, listeners, and canvas if reduced motion turns on mid-flight.
  useEffect(() => {
    if (reducedMotion) {
      clearAllRef.current?.();
    }
  }, [reducedMotion]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[80] h-full w-full"
    />,
    document.body
  );
}

export default FxOverlayCanvas;
