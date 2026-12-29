import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useWeather } from "../../context/WeatherContext.jsx";

const DESKTOP_BREAKPOINT = 768;
const SNOW_COUNT_DESKTOP = 136;
const SNOW_COUNT_MOBILE = 64;
const RAIN_COUNT_DESKTOP = 112;
const RAIN_COUNT_MOBILE = 52;
const SCAN_INTERVAL_SEC = 0.55;
const MAX_LEDGES = 48;
const MAX_LANDING_PUFFS = 56;
const MIN_DRAW_HEIGHT = 0.03;

const SPRITE_CRYSTAL = 0;
const SPRITE_STAR = 1;
const SPRITE_PUFF = 2;
const SPRITE_FLECK = 3;

const SHATTER_LIGHT = ["#ffffff", "#eef4ff", "#b8cae6", "#8fa9d6"];
const SHATTER_DARK = ["#ffffff", "#eef4ff", "#cddff8", "#a8c6f2"];

const MAX_DT = 0.05;
const HALVE_FPS_THRESHOLD = 40;
const PAUSE_FPS_THRESHOLD = 25;
const PAUSE_SUSTAIN_FRAMES = 22;
const WARMUP_FRAMES = 12;

const LEDGE_SELECTOR = [
  'section[aria-labelledby="hero-title"]',
  "[data-snow-ledge]",
  'main article:not([data-snow-target="card"])',
  '[data-slot="card"]',
  'main [role="alert"]',
  "header button",
  "header a[href]",
  'button:not([disabled]):not([data-snowball-badge]):not([aria-hidden="true"])',
  'a[role="button"]',
  'main a[data-cursor="button"]',
  "main a.neo-shadow-ink",
  'main input[type="search"]',
  'main input[type="text"]',
  'main [data-slot="select-trigger"]',
  "footer button",
].join(",");

// Reusable typed-array scratch buffers for drawSnowDrift (zero per-frame allocations)
let driftTopX = new Float32Array(64);
let driftTopY = new Float32Array(64);
let driftBotY = new Float32Array(64);

function ensureDriftBuffers(bins) {
  if (driftTopX.length < bins) {
    const nextSize = Math.max(bins, driftTopX.length * 2);
    driftTopX = new Float32Array(nextSize);
    driftTopY = new Float32Array(nextSize);
    driftBotY = new Float32Array(nextSize);
  }
}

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

/**
 * Detailed 6-pointed dendritic crystalline snowflake (branching arms + side-barbs + crisp white core).
 */
function createCrystalSprite(size, isDark) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const half = size * 0.5;
  const R = half * 0.84;

  // Soft outer icy glow so the crystal stays delicate yet clearly visible on #ffffef & dark mode
  const glow = ctx.createRadialGradient(half, half, R * 0.04, half, half, half * 0.96);
  if (isDark) {
    glow.addColorStop(0, "rgba(255, 255, 255, 0.42)");
    glow.addColorStop(0.5, "rgba(196, 220, 255, 0.16)");
    glow.addColorStop(1, "rgba(196, 220, 255, 0)");
  } else {
    glow.addColorStop(0, "rgba(255, 255, 255, 0.65)");
    glow.addColorStop(0.45, "rgba(184, 202, 230, 0.24)");
    glow.addColorStop(1, "rgba(184, 202, 230, 0)");
  }
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(half, half, half * 0.96, 0, Math.PI * 2);
  ctx.fill();

  const drawArms = (strokeStyle, lineWidth) => {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();

    for (let k = 0; k < 6; k += 1) {
      const a = (k * Math.PI) / 3;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const tipX = half + ca * R;
      const tipY = half + sa * R;

      // Main radial arm
      ctx.moveTo(half, half);
      ctx.lineTo(tipX, tipY);

      // Inner branching side-barbs
      const b1 = R * 0.42;
      const l1 = R * 0.28;
      const b1x = half + ca * b1;
      const b1y = half + sa * b1;
      ctx.moveTo(b1x, b1y);
      ctx.lineTo(b1x + Math.cos(a + 0.88) * l1, b1y + Math.sin(a + 0.88) * l1);
      ctx.moveTo(b1x, b1y);
      ctx.lineTo(b1x + Math.cos(a - 0.88) * l1, b1y + Math.sin(a - 0.88) * l1);

      // Outer branching side-barbs
      const b2 = R * 0.68;
      const l2 = R * 0.2;
      const b2x = half + ca * b2;
      const b2y = half + sa * b2;
      ctx.moveTo(b2x, b2y);
      ctx.lineTo(b2x + Math.cos(a + 0.85) * l2, b2y + Math.sin(a + 0.85) * l2);
      ctx.moveTo(b2x, b2y);
      ctx.lineTo(b2x + Math.cos(a - 0.85) * l2, b2y + Math.sin(a - 0.85) * l2);
    }

    ctx.stroke();
  };

  // Outer slate/ice-blue stroke for sharp legibility on cream paper, bright halo in dark mode
  if (isDark) {
    drawArms("rgba(196, 220, 255, 0.55)", size * 0.088);
    drawArms("#eef4ff", size * 0.048);
  } else {
    drawArms("#6d89bd", size * 0.084);
    drawArms("#8fa9d6", size * 0.056);
    drawArms("rgba(255, 255, 255, 0.92)", size * 0.026);
  }

  // Delicate frosted hexagonal core linking arm bases (filled softly so small flakes never look hollow)
  ctx.beginPath();
  const hexR = R * 0.28;
  for (let k = 0; k < 6; k += 1) {
    const a = (k * Math.PI) / 3 + Math.PI / 6;
    const hx = half + Math.cos(a) * hexR;
    const hy = half + Math.sin(a) * hexR;
    if (k === 0) ctx.moveTo(hx, hy);
    else ctx.lineTo(hx, hy);
  }
  ctx.closePath();
  ctx.fillStyle = isDark ? "rgba(255, 255, 255, 0.72)" : "rgba(255, 255, 255, 0.88)";
  ctx.fill();
  ctx.strokeStyle = isDark ? "rgba(238, 244, 255, 0.78)" : "rgba(109, 137, 189, 0.75)";
  ctx.lineWidth = size * 0.032;
  ctx.stroke();

  // Bright inner core highlight dot
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(half, half, size * 0.072, 0, Math.PI * 2);
  ctx.fill();

  return canvas;
}

/**
 * Secondary 6-pointed star flake with tapered diamond arms for mid-depth variety.
 */
function createStarSprite(size, isDark) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const half = size * 0.5;
  const R = half * 0.84;

  // Soft glint behind star
  const glow = ctx.createRadialGradient(half, half, R * 0.05, half, half, half * 0.92);
  if (isDark) {
    glow.addColorStop(0, "rgba(255, 255, 255, 0.45)");
    glow.addColorStop(0.55, "rgba(205, 224, 255, 0.16)");
    glow.addColorStop(1, "rgba(205, 224, 255, 0)");
  } else {
    glow.addColorStop(0, "rgba(255, 255, 255, 0.7)");
    glow.addColorStop(0.5, "rgba(184, 202, 230, 0.28)");
    glow.addColorStop(1, "rgba(184, 202, 230, 0)");
  }
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(half, half, half * 0.92, 0, Math.PI * 2);
  ctx.fill();

  // 6 tapered diamond petals + shorter secondary points
  ctx.beginPath();
  for (let i = 0; i < 12; i += 1) {
    const a = (i * Math.PI) / 6;
    const isMajor = i % 2 === 0;
    const tipR = isMajor ? R : R * 0.52;
    const wingR = isMajor ? R * 0.2 : R * 0.15;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const lx = half + Math.cos(a - 0.34) * wingR;
    const ly = half + Math.sin(a - 0.34) * wingR;
    const tx = half + ca * tipR;
    const ty = half + sa * tipR;
    const rx = half + Math.cos(a + 0.34) * wingR;
    const ry = half + Math.sin(a + 0.34) * wingR;
    if (i === 0) ctx.moveTo(lx, ly);
    else ctx.lineTo(lx, ly);
    ctx.lineTo(tx, ty);
    ctx.lineTo(rx, ry);
  }
  ctx.closePath();

  if (isDark) {
    ctx.fillStyle = "#eef4ff";
    ctx.fill();
  } else {
    ctx.fillStyle = "#f4f8ff";
    ctx.fill();
    ctx.strokeStyle = "rgba(109, 137, 189, 0.85)";
    ctx.lineWidth = Math.max(1.1, size * 0.042);
    ctx.lineJoin = "round";
    ctx.stroke();
  }

  // Pure white inner highlight core
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(half, half, size * 0.088, 0, Math.PI * 2);
  ctx.fill();

  return canvas;
}

/**
 * Soft solid fluffy snow-puff sprite (NO stroked ring — reads purely as fluffy snow).
 */
function createPuffSprite(size, isDark) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const half = size * 0.5;
  const radius = half * 0.9;
  const grad = ctx.createRadialGradient(half, half, radius * 0.04, half, half, radius);

  if (isDark) {
    grad.addColorStop(0, "rgba(255, 255, 255, 0.98)");
    grad.addColorStop(0.36, "rgba(238, 244, 255, 0.86)");
    grad.addColorStop(0.68, "rgba(194, 214, 248, 0.34)");
    grad.addColorStop(1, "rgba(184, 208, 246, 0)");
  } else {
    // Solid frosty white core tapering smoothly into cool icy-blue #b8cae6 halo (never hollow)
    grad.addColorStop(0, "rgba(255, 255, 255, 1)");
    grad.addColorStop(0.38, "rgba(250, 253, 255, 0.96)");
    grad.addColorStop(0.62, "rgba(184, 202, 230, 0.72)");
    grad.addColorStop(0.84, "rgba(143, 169, 214, 0.28)");
    grad.addColorStop(1, "rgba(184, 202, 230, 0)");
  }

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(half, half, radius, 0, Math.PI * 2);
  ctx.fill();

  return canvas;
}

/**
 * Small tumbling faceted snow-fleck sprite.
 */
function createFleckSprite(size, isDark) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const half = size * 0.5;
  const r = half * 0.76;

  ctx.beginPath();
  ctx.moveTo(half, half - r);
  ctx.lineTo(half + r * 0.72, half);
  ctx.lineTo(half, half + r);
  ctx.lineTo(half - r * 0.72, half);
  ctx.closePath();

  if (isDark) {
    ctx.fillStyle = "rgba(238, 244, 255, 0.95)";
    ctx.fill();
  } else {
    ctx.fillStyle = "#f2f7ff";
    ctx.fill();
    ctx.strokeStyle = "rgba(118, 145, 194, 0.8)";
    ctx.lineWidth = Math.max(0.9, size * 0.075);
    ctx.lineJoin = "round";
    ctx.stroke();
  }

  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(half, half, size * 0.14, 0, Math.PI * 2);
  ctx.fill();

  return canvas;
}

function buildSpriteCache(isDark) {
  return [
    createCrystalSprite(64, isDark),
    createStarSprite(48, isDark),
    createPuffSprite(40, isDark),
    createFleckSprite(24, isDark),
  ];
}

function createSnowParticle(width, height, randomizeY) {
  const roll = Math.random();
  let spriteIndex;
  let depth;
  let size;
  let spinSpeed;
  let alpha;

  if (roll < 0.28) {
    spriteIndex = SPRITE_CRYSTAL;
    depth = 0.58 + Math.random() * 0.42;
    size = 12.5 + depth * 7;
    spinSpeed = (Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 0.55);
    alpha = 0.82 + depth * 0.16;
  } else if (roll < 0.55) {
    spriteIndex = SPRITE_STAR;
    depth = 0.32 + Math.random() * 0.56;
    size = 9 + depth * 5.8;
    spinSpeed = (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.72);
    alpha = 0.74 + depth * 0.2;
  } else if (roll < 0.8) {
    spriteIndex = SPRITE_PUFF;
    depth = 0.15 + Math.random() * 0.65;
    size = 6 + depth * 5.2;
    spinSpeed = 0;
    alpha = 0.7 + depth * 0.22;
  } else {
    spriteIndex = SPRITE_FLECK;
    depth = 0.05 + Math.random() * 0.6;
    size = 4.2 + depth * 3.8;
    spinSpeed = (Math.random() < 0.5 ? -1 : 1) * (0.9 + Math.random() * 1.4);
    alpha = 0.58 + depth * 0.26;
  }

  return {
    x: Math.random() * width,
    y: randomizeY ? Math.random() * height : -size - Math.random() * 48,
    vx: (Math.random() - 0.5) * (10 + depth * 12),
    vy: 24 + depth * 42,
    windVx: 0,
    windVy: 0,
    depth,
    size,
    spriteIndex,
    angle: Math.random() * Math.PI * 2,
    spinSpeed,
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

function parseRotationRadFromStyle(style) {
  const tf = style.transform;
  if (!tf || tf === "none") return 0;
  const match = tf.match(/^matrix\(([^)]+)\)$/);
  if (!match) return 0;
  const parts = match[1].split(",");
  if (parts.length < 2) return 0;
  const a = parseFloat(parts[0]);
  const b = parseFloat(parts[1]);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  const angle = Math.atan2(b, a);
  return Math.abs(angle) > 0.01 && Math.abs(angle) < 0.35 ? angle : 0;
}

function createInitialLedgeHeights(bins, seed, isButton) {
  const arr = new Float32Array(bins);
  const phase1 = seed * Math.PI * 2;
  const phase2 = ((seed * 6.13) % 1) * Math.PI * 2;
  const base = isButton ? 0.44 : 0.5;
  for (let i = 0; i < bins; i += 1) {
    const t = bins > 1 ? i / (bins - 1) : 0.5;
    const edgeTaper = Math.sin(Math.PI * clamp(t, 0, 1)) ** 0.44;
    const wave =
      base +
      0.12 * Math.sin(t * Math.PI * 2.2 + phase1) +
      0.065 * Math.sin(t * Math.PI * 4.5 + phase2);
    arr[i] = clamp(wave * (0.28 + 0.72 * edgeTaper), 0, 1);
  }
  return arr;
}

function hashId(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function depositGaussian(heights, normX, amount, sigma = 1.65, radius = 3) {
  const len = heights.length;
  if (len < 2 || amount <= 0) return;
  const center = clamp(normX, 0, 1) * (len - 1);
  const lo = Math.max(0, Math.floor(center - radius));
  const hi = Math.min(len - 1, Math.ceil(center + radius));
  const invTwoSigmaSq = 1 / (2 * sigma * sigma);
  for (let i = lo; i <= hi; i += 1) {
    const dist = i - center;
    const weight = Math.exp(-(dist * dist) * invTwoSigmaSq);
    heights[i] = Math.min(1, heights[i] + amount * weight);
  }
}

function updateGeomFromRect(geom, el, rect, angle) {
  geom.cx = rect.left + rect.width * 0.5;
  geom.cy = rect.top + rect.height * 0.5;
  if (angle !== 0 && el.offsetWidth > 0 && el.offsetHeight > 0) {
    geom.width = el.offsetWidth;
    geom.height = el.offsetHeight;
    geom.angle = angle;
  } else {
    geom.width = rect.width;
    geom.height = rect.height;
    geom.angle = 0;
  }
}

function drawSnowDrift(ctx, ledge, geom, isDark) {
  const { heights, maxHeight, padX } = ledge;
  const bins = heights.length;
  if (bins < 2 || geom.width <= 10) return;

  let peak = 0;
  for (let i = 0; i < bins; i += 1) {
    if (heights[i] > peak) peak = heights[i];
  }
  if (peak < MIN_DRAW_HEIGHT) return;

  ensureDriftBuffers(bins);

  const halfW = geom.width * 0.5;
  const topEdge = -geom.height * 0.5 + 0.5;
  const usableW = Math.max(6, geom.width - padX * 2);
  const step = usableW / (bins - 1);
  const startX = -halfW + padX;
  const last = bins - 1;

  for (let i = 0; i < bins; i += 1) {
    const h = heights[i];
    const x = startX + i * step;
    const edgeFade = i === 0 || i === last ? 0.16 : 1;
    const topY = topEdge - h * maxHeight * edgeFade;
    const overhang = h > MIN_DRAW_HEIGHT ? Math.min(3.8, h * 4.3) * edgeFade : 0;
    driftTopX[i] = x;
    driftTopY[i] = topY;
    driftBotY[i] = topEdge + overhang;
  }

  const buildPath = () => {
    ctx.beginPath();
    ctx.moveTo(driftTopX[0], topEdge);
    ctx.quadraticCurveTo(
      driftTopX[0],
      driftTopY[0],
      (driftTopX[0] + driftTopX[1]) * 0.5,
      (driftTopY[0] + driftTopY[1]) * 0.5
    );
    for (let i = 1; i < last; i += 1) {
      const cx = driftTopX[i];
      const cy = driftTopY[i];
      ctx.quadraticCurveTo(
        cx,
        cy,
        (cx + driftTopX[i + 1]) * 0.5,
        (cy + driftTopY[i + 1]) * 0.5
      );
    }
    ctx.quadraticCurveTo(driftTopX[last], driftTopY[last], driftTopX[last], topEdge);
    for (let i = last - 1; i >= 1; i -= 1) {
      const cx = driftTopX[i];
      const cy = driftBotY[i];
      ctx.quadraticCurveTo(
        cx,
        cy,
        (cx + driftTopX[i - 1]) * 0.5,
        (cy + driftBotY[i - 1]) * 0.5
      );
    }
    ctx.quadraticCurveTo(driftTopX[0], driftBotY[0], driftTopX[0], topEdge);
    ctx.closePath();
  };

  ctx.save();
  ctx.translate(geom.cx, geom.cy);
  if (geom.angle !== 0) {
    ctx.rotate(geom.angle);
  }

  // Soft cool ice-blue underside shadow so snow pillows sit vividly on cream #ffffef & dark cards
  ctx.save();
  ctx.translate(0, 2.2);
  buildPath();
  ctx.fillStyle = isDark ? "rgba(6, 12, 26, 0.48)" : "rgba(110, 138, 186, 0.28)";
  ctx.fill();
  ctx.restore();

  // Subtle vertical snow-volume gradient for plush Claude-style holiday drifts
  const grad = ctx.createLinearGradient(0, topEdge - peak * maxHeight, 0, topEdge + 3.8);
  if (isDark) {
    grad.addColorStop(0, "#f7faff");
    grad.addColorStop(0.62, "#e5eeff");
    grad.addColorStop(1, "#ccdbf5");
  } else {
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(0.66, "#f4f8ff");
    grad.addColorStop(1, "#e2ebf9");
  }

  buildPath();
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.lineWidth = 1.15;
  ctx.lineJoin = "round";
  ctx.strokeStyle = isDark
    ? "rgba(196, 216, 250, 0.68)"
    : "rgba(136, 164, 212, 0.72)";
  ctx.stroke();

  // Delicate glossy inner crest highlight tracing the smooth top curve
  if (last >= 2) {
    ctx.beginPath();
    const hOffset = 1.5;
    ctx.moveTo(
      (driftTopX[0] + driftTopX[1]) * 0.5,
      (driftTopY[0] + driftTopY[1]) * 0.5 + hOffset
    );
    for (let i = 1; i < last; i += 1) {
      const cx = driftTopX[i];
      const cy = driftTopY[i] + hOffset;
      ctx.quadraticCurveTo(
        cx,
        cy,
        (cx + driftTopX[i + 1]) * 0.5,
        (cy + driftTopY[i + 1]) * 0.5 + hOffset
      );
    }
    ctx.strokeStyle = isDark
      ? "rgba(255, 255, 255, 0.72)"
      : "rgba(255, 255, 255, 0.96)";
    ctx.lineWidth = 1.25;
    ctx.lineCap = "round";
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Ambient viewport Canvas 2D weather layer (snow / rain) with real snowflake
 * collision and piled-up interactive snow drifts on cards, hero panel, navbar
 * controls, category chips, buttons, and inputs.
 *
 * ProductCards (`data-snow-target="card"`) keep their dedicated wipe-and-throw
 * `SnowCap` SVG, while receiving exact collision-site deposits from falling flakes.
 */
function WeatherCanvas() {
  const { weather, reducedMotion, getSnowTargets, emitPowder, emitBurst } = useWeather();
  const canvasRef = useRef(null);
  const getSnowTargetsRef = useRef(getSnowTargets);
  const emitPowderRef = useRef(emitPowder);
  const emitBurstRef = useRef(emitBurst);
  // Persists accumulated drifts across snow -> rain melts cleanly
  const ledgesRef = useRef(new Map());

  useEffect(() => {
    getSnowTargetsRef.current = getSnowTargets;
  }, [getSnowTargets]);

  useEffect(() => {
    emitPowderRef.current = emitPowder;
  }, [emitPowder]);

  useEffect(() => {
    emitBurstRef.current = emitBurst;
  }, [emitBurst]);

  const active =
    typeof document !== "undefined" && !reducedMotion && weather !== "off";

  useEffect(() => {
    if (!active) {
      ledgesRef.current.clear();
      return undefined;
    }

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
    let scanAcc = SCAN_INTERVAL_SEC; // scan immediately on first frame
    let lastBrushAt = 0;

    // Pointer wind/repulsion wake state
    let pointerX = -9999;
    let pointerY = -9999;
    let pointerPrevX = -9999;
    let pointerPrevY = -9999;
    let pointerVX = 0;
    let pointerVY = 0;
    let pointerLastMoveAt = 0;
    let pointerActive = false;

    // FPS governor state
    let frameCount = 0;
    let avgDt = 1 / 60;
    let densityScale = 1;
    let slowFrames = 0;
    let fpsPaused = false;

    let flags = readDomFlags();
    let spriteCache = { light: null, dark: null };
    let particles = [];
    let visibleLedges = [];
    let cachedHeaderEl = null;
    let headerBottom = 0;
    let landingPuffs = [];
    // Reusable snapshot of ProductCard targets + rects read once per frame
    const frameCardTargets = [];
    const ledges = ledgesRef.current;

    const getSprites = () => {
      if (flags.theme === "dark") {
        if (!spriteCache.dark) spriteCache.dark = buildSpriteCache(true);
        return spriteCache.dark;
      }
      if (!spriteCache.light) spriteCache.light = buildSpriteCache(false);
      return spriteCache.light;
    };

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
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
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

    const spawnLandingPuff = (x, y, vx = (Math.random() - 0.5) * 26, vy = -12 - Math.random() * 20) => {
      if (landingPuffs.length >= MAX_LANDING_PUFFS) return;
      landingPuffs.push({
        x,
        y: y - 1,
        vx,
        vy,
        r: 1.5 + Math.random() * 2,
        life: 0,
        maxLife: 0.3 + Math.random() * 0.2,
      });
    };

    const scanLedges = () => {
      if (typeof document === "undefined") {
        visibleLedges = [];
        return;
      }

      if (!cachedHeaderEl || !cachedHeaderEl.isConnected) {
        cachedHeaderEl = document.querySelector('header[data-site-header="true"]');
      }
      headerBottom = cachedHeaderEl
        ? Math.max(0, cachedHeaderEl.getBoundingClientRect().bottom)
        : 0;

      // Prune disconnected elements from ledge map
      for (const el of ledges.keys()) {
        if (!el.isConnected) ledges.delete(el);
      }

      const candidates = document.querySelectorAll(LEDGE_SELECTOR);
      const next = [];
      const seenBoxes = [];

      for (let i = 0; i < candidates.length; i += 1) {
        if (next.length >= MAX_LEDGES) break;
        const el = candidates[i];
        if (!el || !el.isConnected) continue;
        if (el.closest("[data-chatbot-panel], [data-radix-popper-content-wrapper]")) {
          continue;
        }
        // Skip ProductCard outer wrapper (handled by wipeable SnowCap SVG)
        if (el.getAttribute("data-snow-target") === "card") continue;

        const rect = el.getBoundingClientRect();
        if (rect.width < 28 || rect.height < 22) continue;
        if (rect.right <= 0 || rect.left >= width || rect.bottom <= 0 || rect.top >= height) {
          continue;
        }

        const tag = el.tagName;
        const isContainerCard =
          tag === "SECTION" || tag === "ARTICLE" || tag === "DIV";
        if (isContainerCard && (rect.width < 100 || rect.height < 48 || rect.height > 920)) {
          continue;
        }

        const style = window.getComputedStyle(el);
        if (
          style.display === "none" ||
          style.visibility === "hidden" ||
          parseFloat(style.opacity || "1") < 0.25
        ) {
          continue;
        }

        // Skip duplicate overlays occupying the same top ledge
        let duplicate = false;
        for (let j = 0; j < seenBoxes.length; j += 1) {
          const b = seenBoxes[j];
          if (
            Math.abs(b.top - rect.top) <= 4 &&
            Math.abs(b.left - rect.left) <= 6 &&
            Math.abs(b.width - rect.width) <= 10
          ) {
            duplicate = true;
            break;
          }
        }
        if (duplicate) continue;
        seenBoxes.push(rect);

        const inHeader = Boolean(cachedHeaderEl && cachedHeaderEl.contains(el));
        // Don't track non-header ledges scrolled above the navbar bottom
        if (!inHeader && rect.top < headerBottom - 2) continue;

        const isButton = !isContainerCard || rect.height <= 56;
        const isHero = tag === "SECTION" && el.getAttribute("aria-labelledby") === "hero-title";
        const angle = parseRotationRadFromStyle(style);
        const borderRadius = parseFloat(style.borderTopLeftRadius || "8") || 8;
        const isCircular =
          borderRadius >= Math.min(rect.width, rect.height) * 0.42 &&
          Math.abs(rect.width - rect.height) <= 10;
        const padX = isCircular
          ? Math.max(4, rect.width * 0.22)
          : clamp(borderRadius * 0.55, 3, isButton ? 10 : 12);

        let ledge = ledges.get(el);
        if (!ledge) {
          const bins = isHero
            ? 38
            : isButton
              ? clamp(Math.round(rect.width / 8), 8, 22)
              : clamp(Math.round(rect.width / 10), 14, 30);
          const seed = hashId(
            `${tag}:${Math.round(rect.left)}:${Math.round(rect.top)}:${el.textContent?.slice(0, 12) || ""}`
          );
          const maxHeight = isHero ? 19 : isButton ? 10 : 15;
          const geom = { cx: 0, cy: 0, width: 0, height: 0, angle: 0 };
          updateGeomFromRect(geom, el, rect, angle);

          ledge = {
            el,
            heights:
              weather === "snow"
                ? createInitialLedgeHeights(bins, seed, isButton)
                : new Float32Array(bins),
            maxHeight,
            borderRadius,
            padX,
            isButton,
            isHero,
            inHeader,
            angle,
            cosNeg: angle !== 0 ? Math.cos(-angle) : 1,
            sinNeg: angle !== 0 ? Math.sin(-angle) : 0,
            tanAngle: angle !== 0 ? Math.tan(angle) : 0,
            hitProb: inHeader ? 0.36 : isButton ? 0.6 : 0.78,
            geom,
          };
          ledges.set(el, ledge);
        } else {
          ledge.inHeader = inHeader;
          ledge.borderRadius = borderRadius;
          ledge.padX = padX;
          if (ledge.angle !== angle) {
            ledge.angle = angle;
            ledge.cosNeg = angle !== 0 ? Math.cos(-angle) : 1;
            ledge.sinNeg = angle !== 0 ? Math.sin(-angle) : 0;
            ledge.tanAngle = angle !== 0 ? Math.tan(angle) : 0;
          }
          updateGeomFromRect(ledge.geom, el, rect, angle);
        }

        next.push(ledge);
      }

      visibleLedges = next;
    };

    const brushLedgeAt = (clientX, clientY, radiusPx = 22, sweepVx = 0) => {
      if (weather !== "snow") return;
      let brushedAny = false;
      for (let i = 0; i < visibleLedges.length; i += 1) {
        const ledge = visibleLedges[i];
        const g = ledge.geom;
        if (!g || g.width <= 0) continue;

        let lx = clientX - g.cx;
        let ly = clientY - g.cy;
        if (ledge.angle !== 0) {
          const rx = lx * ledge.cosNeg - ly * ledge.sinNeg;
          const ry = lx * ledge.sinNeg + ly * ledge.cosNeg;
          lx = rx;
          ly = ry;
        }

        const halfW = g.width * 0.5;
        const topEdge = -g.height * 0.5;
        if (lx < -halfW - 4 || lx > halfW + 4) continue;
        if (ly < topEdge - ledge.maxHeight - 8 || ly > topEdge + 12) continue;

        const bins = ledge.heights.length;
        const usableW = Math.max(6, g.width - ledge.padX * 2);
        const normX = clamp((lx + halfW - ledge.padX) / usableW, 0, 1);
        const centerBin = normX * (bins - 1);
        const binRadius = Math.max(1.6, (radiusPx / usableW) * bins);
        const lo = Math.max(0, Math.floor(centerBin - binRadius));
        const hi = Math.min(bins - 1, Math.ceil(centerBin + binRadius));

        let removed = 0;
        for (let b = lo; b <= hi; b += 1) {
          if (ledge.heights[b] > 0.04) {
            removed += ledge.heights[b];
            ledge.heights[b] *= 0.2;
          }
        }
        if (removed > 0.1) {
          brushedAny = true;
        }
      }

      if (brushedAny) {
        const now = performance.now();
        if (now - lastBrushAt >= 36) {
          lastBrushAt = now;
          const dirX = clamp(sweepVx / 320, -1.6, 1.6);
          emitPowderRef.current?.(clientX, clientY, {
            count: 6,
            dirX: dirX !== 0 ? dirX : (Math.random() - 0.5) * 0.9,
            dirY: -0.7,
          });
          // Scatter 2 local fluffy puffs immediately along the cursor's horizontal momentum
          for (let k = 0; k < 2; k += 1) {
            spawnLandingPuff(
              clientX + (Math.random() - 0.5) * 10,
              clientY,
              sweepVx * (0.16 + Math.random() * 0.18) + (Math.random() - 0.5) * 40,
              -22 - Math.random() * 34
            );
          }
        }
      }
    };

    const popLedgeOnClick = (targetEl, clientX, clientY) => {
      if (weather !== "snow" || !targetEl) return;
      for (let i = 0; i < visibleLedges.length; i += 1) {
        const ledge = visibleLedges[i];
        if (ledge.el === targetEl || ledge.el.contains(targetEl)) {
          let peak = 0;
          for (let b = 0; b < ledge.heights.length; b += 1) {
            if (ledge.heights[b] > peak) peak = ledge.heights[b];
            ledge.heights[b] *= 0.2;
          }
          if (peak > 0.1) {
            const g = ledge.geom;
            const puffX = clamp(clientX, g.cx - g.width * 0.42, g.cx + g.width * 0.42);
            const puffY = g.cy - g.height * 0.5;
            const isDark = flags.theme === "dark";
            emitPowderRef.current?.(puffX, puffY, {
              count: ledge.isButton ? 7 : 11,
              dirX: (Math.random() - 0.5) * 0.7,
              dirY: -0.95,
            });
            emitBurstRef.current?.(puffX, puffY, {
              kind: "shatter",
              count: ledge.isButton ? 7 : 11,
              spread: ledge.isButton ? 175 : 220,
              palette: isDark ? SHATTER_DARK : SHATTER_LIGHT,
            });
            for (let k = 0; k < 4; k += 1) {
              spawnLandingPuff(
                puffX + (Math.random() - 0.5) * 18,
                puffY,
                (Math.random() - 0.5) * 90,
                -35 - Math.random() * 45
              );
            }
          }
          break;
        }
      }
    };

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

      if (e.pointerType === "mouse" || e.pressure > 0) {
        brushLedgeAt(x, y, 22, pointerVX);
      }
    };

    const handlePointerLeave = () => {
      pointerActive = false;
    };

    const handlePointerDown = (e) => {
      popLedgeOnClick(e.target, e.clientX, e.clientY);
    };

    const handleRouteInvalidate = () => {
      scanAcc = SCAN_INTERVAL_SEC;
    };

    // Cached update — NEVER calls getComputedStyle or querySelector when header is still connected
    const updateLedgeGeometries = () => {
      if (!cachedHeaderEl || !cachedHeaderEl.isConnected) {
        cachedHeaderEl = document.querySelector('header[data-site-header="true"]');
      }
      headerBottom = cachedHeaderEl
        ? Math.max(0, cachedHeaderEl.getBoundingClientRect().bottom)
        : 0;

      for (let i = 0; i < visibleLedges.length; i += 1) {
        const ledge = visibleLedges[i];
        if (!ledge.el.isConnected) continue;
        const rect = ledge.el.getBoundingClientRect();
        updateGeomFromRect(ledge.geom, ledge.el, rect, ledge.angle);
      }
    };

    const checkSnowCollision = (prevY, p, bottomLimit) => {
      // 1) Check ProductCard SnowCap targets (rects snapshotted once per frame)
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
              spawnLandingPuff(p.x, rect.top);
              return true;
            }
          }
        }
      }

      // 2) Check universal snow ledges (hero, navbar, buttons, chips, inputs, cards)
      for (let i = 0; i < visibleLedges.length; i += 1) {
        const ledge = visibleLedges[i];
        const g = ledge.geom;
        if (!g || g.width <= 0 || g.height <= 0) continue;
        const gTop = g.cy - g.height * 0.5;
        if (!ledge.inHeader && (gTop < headerBottom - 2 || gTop >= bottomLimit)) {
          continue;
        }

        const halfW = g.width * 0.5 - ledge.padX;
        const dx = p.x - g.cx;
        if (dx < -halfW || dx > halfW) continue;

        const topAtX = ledge.angle !== 0 ? gTop + dx * ledge.tanAngle : gTop;

        if (prevY <= topAtX + 3 && p.y >= topAtX - 1) {
          if (Math.random() < ledge.hitProb) {
            const normX = clamp((dx + halfW) / Math.max(1, halfW * 2), 0, 1);
            const amt = (ledge.isButton ? 0.14 : 0.09) + p.depth * 0.075;
            depositGaussian(
              ledge.heights,
              normX,
              amt,
              ledge.isButton ? 1.3 : 1.75,
              ledge.isButton ? 2 : 3
            );
            spawnLandingPuff(p.x, topAtX);
            return true;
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

      // Rolling FPS governor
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
            densityScale = 0.45;
          }
        } else if (slowFrames > 0) {
          slowFrames -= 1;
        }
      }

      // Periodically discover new cards/buttons (e.g. route switch or loaded products)
      scanAcc += dt;
      if (scanAcc >= SCAN_INTERVAL_SEC) {
        scanAcc = 0;
        scanLedges();
      } else if (visibleLedges.length > 0) {
        updateLedgeGeometries();
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const isDark = flags.theme === "dark";
      const stickyScale = flags.stickyBuyBar ? 0.72 : 1;
      const activeCount = Math.max(
        1,
        Math.round(particles.length * densityScale * stickyScale)
      );
      const bottomLimit = flags.stickyBuyBar ? height - 72 : height;

      if (weather === "snow") {
        // Decay cursor wind velocity when mouse pauses
        if (pointerActive && now - pointerLastMoveAt > 65) {
          const ptrDecay = Math.pow(0.04, dt);
          pointerVX *= ptrDecay;
          pointerVY *= ptrDecay;
        }

        // Draw piled snow ledges BEFORE falling flakes so snow falls gently across them.
        // Clip non-header ledges below sticky navbar so scrolled cards tuck cleanly behind it.
        if (visibleLedges.length > 0) {
          if (headerBottom > 0) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, headerBottom, width, Math.max(0, height - headerBottom));
            ctx.clip();
            for (let i = 0; i < visibleLedges.length; i += 1) {
              const ledge = visibleLedges[i];
              if (!ledge.inHeader && ledge.el.isConnected) {
                drawSnowDrift(ctx, ledge, ledge.geom, isDark);
              }
            }
            ctx.restore();
          } else {
            for (let i = 0; i < visibleLedges.length; i += 1) {
              const ledge = visibleLedges[i];
              if (!ledge.inHeader && ledge.el.isConnected) {
                drawSnowDrift(ctx, ledge, ledge.geom, isDark);
              }
            }
          }

          // Header button/link ledges render unclipped on top of the sticky navbar
          for (let i = 0; i < visibleLedges.length; i += 1) {
            const ledge = visibleLedges[i];
            if (ledge.inHeader && ledge.el.isConnected) {
              drawSnowDrift(ctx, ledge, ledge.geom, isDark);
            }
          }
        }

        // Snapshot ProductCard target rects ONCE per frame (prevents N*M layout reads)
        frameCardTargets.length = 0;
        const cardTargets = getSnowTargetsRef.current?.();
        if (cardTargets && cardTargets.length > 0) {
          for (let i = 0; i < cardTargets.length; i += 1) {
            const target = cardTargets[i];
            const rect = target?.getRect?.();
            if (rect && rect.width > 0 && rect.height > 0) {
              frameCardTargets.push({ rect, api: target.api });
            }
          }
        }

        // Update and draw falling snowflakes + pointer wind wake + collision deposition
        const sprites = getSprites();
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

          // Smooth pointer wind/repulsion wake swirls nearby flakes sideways & slightly upward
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
                210
              );
              p.windVy = clamp(
                p.windVy + (dy * invDist * 0.65 - 0.55) * push + Math.min(0, pointerVY * 0.1 * falloff * dt * 8),
                -150,
                120
              );
            }
          }

          p.windVx *= windDecay;
          p.windVy *= windDecay;

          const sway = Math.sin(timeSec * p.swayFreq + p.phase) * p.swayAmp;
          p.x += (p.vx + sway * 0.45 + p.windVx) * dt;
          p.y += (p.vy + p.windVy) * dt;

          if (p.spinSpeed !== 0) {
            p.angle += (p.spinSpeed + p.windVx * 0.012) * dt;
          }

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
          const sprite = sprites[p.spriteIndex];
          const half = p.size * 0.5;
          if (p.spinSpeed !== 0) {
            const c = Math.cos(p.angle) * dpr;
            const s = Math.sin(p.angle) * dpr;
            ctx.setTransform(c, s, -s, c, p.x * dpr, p.y * dpr);
            ctx.drawImage(sprite, -half, -half, p.size, p.size);
          } else {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.drawImage(sprite, p.x - half, p.y - half, p.size, p.size);
          }
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.globalAlpha = 1;

        // Draw tiny settling & sweep-scattered snow puffs
        if (landingPuffs.length > 0) {
          ctx.fillStyle = isDark
            ? "rgba(238, 244, 255, 0.88)"
            : "rgba(255, 255, 255, 0.94)";
          for (let i = landingPuffs.length - 1; i >= 0; i -= 1) {
            const puff = landingPuffs[i];
            puff.life += dt;
            if (puff.life >= puff.maxLife) {
              landingPuffs.splice(i, 1);
              continue;
            }
            puff.x += puff.vx * dt;
            puff.y += puff.vy * dt;
            puff.vy += 88 * dt;
            const alpha = 1 - puff.life / puff.maxLife;
            ctx.globalAlpha = alpha * 0.88;
            ctx.beginPath();
            ctx.arc(puff.x, puff.y, puff.r * (0.6 + 0.5 * alpha), 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        }
      } else if (weather === "rain") {
        // Smoothly melt any leftover snow ledges in the rain!
        if (ledges.size > 0) {
          const decay = Math.pow(0.05, dt);
          for (const [el, ledge] of ledges.entries()) {
            let peak = 0;
            for (let b = 0; b < ledge.heights.length; b += 1) {
              const next = ledge.heights[b] * decay;
              ledge.heights[b] = next < 0.01 ? 0 : next;
              if (ledge.heights[b] > peak) peak = ledge.heights[b];
            }
            if (peak <= 0.015) {
              ledges.delete(el);
            }
          }

          if (visibleLedges.length > 0) {
            ctx.save();
            if (headerBottom > 0) {
              ctx.beginPath();
              ctx.rect(0, headerBottom, width, Math.max(0, height - headerBottom));
              ctx.clip();
            }
            for (let i = 0; i < visibleLedges.length; i += 1) {
              const ledge = visibleLedges[i];
              if (!ledge.inHeader && ledge.el.isConnected && ledges.has(ledge.el)) {
                drawSnowDrift(ctx, ledge, ledge.geom, isDark);
              }
            }
            ctx.restore();

            for (let i = 0; i < visibleLedges.length; i += 1) {
              const ledge = visibleLedges[i];
              if (ledge.inHeader && ledge.el.isConnected && ledges.has(ledge.el)) {
                drawSnowDrift(ctx, ledge, ledge.geom, isDark);
              }
            }
          }
        }

        // Single batched path/stroke call per frame for minimal draw overhead.
        ctx.strokeStyle = isDark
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
      scanAcc = SCAN_INTERVAL_SEC;
      resetGovernor();
      startLoop();
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        resetGovernor();
        startLoop();
      } else {
        pointerActive = false;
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
          scanAcc = SCAN_INTERVAL_SEC;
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
    window.addEventListener("popstate", handleRouteInvalidate, { passive: true });
    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    window.addEventListener("pointerdown", handlePointerDown, { passive: true });
    document.addEventListener("pointerleave", handlePointerLeave, { passive: true });
    window.addEventListener("blur", handlePointerLeave, { passive: true });
    document.addEventListener("visibilitychange", handleVisibility);

    syncSize();
    scanLedges();
    startLoop();

    return () => {
      stopLoop();
      observer.disconnect();
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("popstate", handleRouteInvalidate);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("pointerleave", handlePointerLeave);
      window.removeEventListener("blur", handlePointerLeave);
      document.removeEventListener("visibilitychange", handleVisibility);
      clearCanvas();
      particles = [];
      landingPuffs = [];
      visibleLedges = [];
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
      className="pointer-events-none fixed inset-0 z-[35] h-full w-full"
    />,
    document.body
  );
}

export default WeatherCanvas;
