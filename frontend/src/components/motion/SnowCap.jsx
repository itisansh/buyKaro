import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useWeather } from "../../context/WeatherContext.jsx";
import { useIsDesktopWidth } from "@/animations/useDeviceCapabilities.js";

const STRIP_HEIGHT = 36;
const BASE_Y = 20; // Rests slightly over the top card border (strip sits at -top-[20px])
const MAX_SNOW_HEIGHT = 19;
const MIN_DRAW_HEIGHT = 0.03;
const PACKED_BADGE_THRESHOLD = 0.36;
const WIPED_BINS_BADGE_THRESHOLD = 6;
const MAX_POINTER_SAMPLES = 5;
const MAX_RELEASE_SPEED = 1800;
const GRAVITY = 1600;
const MAX_SPLATS = 3;
const SPLAT_DURATION_MS = 2500;
const POWDER_THROTTLE_DRAG_MS = 40;
const POWDER_THROTTLE_HOVER_MS = 64;
const SVG_NS = "http://www.w3.org/2000/svg";

// Reusable typed-array scratch buffers (zero per-call allocations in buildCapPaths)
let capTopX = new Float32Array(64);
let capTopY = new Float32Array(64);
let capBotY = new Float32Array(64);

function ensureCapBuffers(bins) {
  if (capTopX.length < bins) {
    const nextSize = Math.max(bins, capTopX.length * 2);
    capTopX = new Float32Array(nextSize);
    capTopY = new Float32Array(nextSize);
    capBotY = new Float32Array(nextSize);
  }
}

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function createInitialHeights(bins, seed) {
  const arr = new Float32Array(bins);
  const phase1 = seed * Math.PI * 2;
  const phase2 = ((seed * 7.31) % 1) * Math.PI * 2;
  for (let i = 0; i < bins; i += 1) {
    const t = bins > 1 ? i / (bins - 1) : 0.5;
    // Softly taper outer corners to hug the card's rounded-xl top border
    const edgeTaper = Math.sin(Math.PI * clamp(t, 0, 1)) ** 0.45;
    const wave =
      0.48 +
      0.12 * Math.sin(t * Math.PI * 2.1 + phase1) +
      0.065 * Math.sin(t * Math.PI * 4.3 + phase2);
    arr[i] = clamp(wave * (0.28 + 0.72 * edgeTaper), 0, 1);
  }
  return arr;
}

function resampleHeights(source, nextBins) {
  if (!source || source.length === 0) return new Float32Array(nextBins);
  if (source.length === nextBins) return source;
  const out = new Float32Array(nextBins);
  for (let i = 0; i < nextBins; i += 1) {
    const pos = nextBins > 1 ? (i / (nextBins - 1)) * (source.length - 1) : 0;
    const lo = Math.floor(pos);
    const hi = Math.min(source.length - 1, lo + 1);
    const frac = pos - lo;
    out[i] = source[lo] * (1 - frac) + source[hi] * frac;
  }
  return out;
}

function computeAverageRidge(heights) {
  if (!heights || heights.length === 0) return 0;
  let sum = 0;
  let peak = 0;
  for (let i = 0; i < heights.length; i += 1) {
    sum += heights[i];
    if (heights[i] > peak) peak = heights[i];
  }
  return peak < MIN_DRAW_HEIGHT ? 0 : sum / heights.length;
}

function buildCapPaths(heights, width) {
  const bins = heights.length;
  if (bins < 2 || width <= 4) return { body: "", highlight: "" };

  let peak = 0;
  for (let i = 0; i < bins; i += 1) {
    if (heights[i] > peak) peak = heights[i];
  }
  if (peak < MIN_DRAW_HEIGHT) return { body: "", highlight: "" };

  ensureCapBuffers(bins);

  // Inset slightly on left/right so snow caps respect rounded card corners cleanly
  const padX = Math.min(7, width * 0.032);
  const usableW = width - padX * 2;
  const step = usableW / (bins - 1);
  const last = bins - 1;

  for (let i = 0; i < bins; i += 1) {
    const h = heights[i];
    const x = padX + i * step;
    const edgeFade = i === 0 || i === last ? 0.16 : 1;
    const topY = BASE_Y - h * MAX_SNOW_HEIGHT * edgeFade;
    const overhang = h > MIN_DRAW_HEIGHT ? Math.min(3.4, h * 3.9) * edgeFade : 0;
    capTopX[i] = x;
    capTopY[i] = topY;
    capBotY[i] = BASE_Y + overhang;
  }

  let body = `M ${capTopX[0].toFixed(2)} ${BASE_Y.toFixed(2)}`;
  body += ` Q ${capTopX[0].toFixed(2)} ${capTopY[0].toFixed(2)} ${((capTopX[0] + capTopX[1]) * 0.5).toFixed(2)} ${((capTopY[0] + capTopY[1]) * 0.5).toFixed(2)}`;

  for (let i = 1; i < last; i += 1) {
    const cx = capTopX[i];
    const cy = capTopY[i];
    body += ` Q ${cx.toFixed(2)} ${cy.toFixed(2)} ${((cx + capTopX[i + 1]) * 0.5).toFixed(2)} ${((cy + capTopY[i + 1]) * 0.5).toFixed(2)}`;
  }

  body += ` Q ${capTopX[last].toFixed(2)} ${capTopY[last].toFixed(2)} ${capTopX[last].toFixed(2)} ${BASE_Y.toFixed(2)}`;

  // Soft scalloped bottom edge back to start
  for (let i = last - 1; i >= 1; i -= 1) {
    const cx = capTopX[i];
    const cy = capBotY[i];
    body += ` Q ${cx.toFixed(2)} ${cy.toFixed(2)} ${((cx + capTopX[i - 1]) * 0.5).toFixed(2)} ${((cy + capBotY[i - 1]) * 0.5).toFixed(2)}`;
  }

  body += ` Q ${capTopX[0].toFixed(2)} ${capBotY[0].toFixed(2)} ${capTopX[0].toFixed(2)} ${BASE_Y.toFixed(2)} Z`;

  // Delicate glossy inner crest highlight tracing the top curve slightly downward
  let highlight = "";
  if (last >= 2) {
    const hOffset = 1.6;
    highlight = `M ${((capTopX[0] + capTopX[1]) * 0.5).toFixed(2)} ${((capTopY[0] + capTopY[1]) * 0.5 + hOffset).toFixed(2)}`;
    for (let i = 1; i < last; i += 1) {
      const cx = capTopX[i];
      const cy = capTopY[i] + hOffset;
      highlight += ` Q ${cx.toFixed(2)} ${cy.toFixed(2)} ${((cx + capTopX[i + 1]) * 0.5).toFixed(2)} ${((cy + capTopY[i + 1]) * 0.5 + hOffset).toFixed(2)}`;
    }
  }

  return { body, highlight };
}

function isAmbientPaused() {
  if (typeof document === "undefined") return true;
  if (document.visibilityState === "hidden") return true;
  const ds = document.documentElement.dataset;
  return ds.navMenuOpen === "true" || ds.chatbotOpen === "true";
}

function createSplatElement(localX, localY, seed) {
  const size = 46 + (seed % 18);
  const rot = (seed * 37) % 360;

  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "-32 -32 64 64");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "frost-splat");
  svg.style.left = `${localX.toFixed(1)}px`;
  svg.style.top = `${localY.toFixed(1)}px`;
  svg.style.marginLeft = `${(-size * 0.5).toFixed(1)}px`;
  svg.style.marginTop = `${(-size * 0.5).toFixed(1)}px`;
  svg.style.setProperty("--splat-rot", `${rot}deg`);

  // Irregular radial starburst path for crisp snowball impact splat
  const lobes = 9;
  const pts = [];
  for (let i = 0; i < lobes * 2; i += 1) {
    const angle = (i / (lobes * 2)) * Math.PI * 2;
    const isOuter = i % 2 === 0;
    const jitter = Math.sin(seed * 13.7 + i * 2.9) * 0.22 + 1;
    const radius = (isOuter ? 16.5 : 8.2) * jitter;
    pts.push([Math.cos(angle) * radius, Math.sin(angle) * radius]);
  }

  let pathData = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i += 1) {
    const [cx, cy] = pts[i];
    const [nx, ny] = pts[(i + 1) % pts.length];
    pathData += ` Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${((cx + nx) * 0.5).toFixed(1)} ${((cy + ny) * 0.5).toFixed(1)}`;
  }
  pathData += " Z";

  const mainPath = document.createElementNS(SVG_NS, "path");
  mainPath.setAttribute("d", pathData);
  mainPath.setAttribute("class", "frost-splat-shape");
  svg.appendChild(mainPath);

  // Tiny scattered frost droplets around the impact center
  for (let i = 0; i < 5; i += 1) {
    const a = ((seed + i * 71) % 360) * (Math.PI / 180);
    const dist = 19 + ((seed + i * 17) % 10);
    const r = 1.6 + ((seed + i * 7) % 3) * 0.7;
    const dot = document.createElementNS(SVG_NS, "circle");
    dot.setAttribute("cx", (Math.cos(a) * dist).toFixed(1));
    dot.setAttribute("cy", (Math.sin(a) * dist).toFixed(1));
    dot.setAttribute("r", r.toFixed(1));
    dot.setAttribute("class", "frost-splat-shape");
    svg.appendChild(dot);
  }

  return svg;
}

export function SnowCap({ targetId, targetRef, onRecoil }) {
  const {
    weather,
    reducedMotion,
    registerSnowTarget,
    unregisterSnowTarget,
    getSnowTargets,
    emitPowder,
    emitBurst,
    launchSnowball,
  } = useWeather();

  const isDesktopWidth = useIsDesktopWidth();
  const bins = isDesktopWidth ? 32 : 24;
  const isSnow = weather === "snow";

  // Minimal React state: toggles ONLY when badge visibility crosses threshold
  const [badgeVisible, setBadgeVisible] = useState(false);

  const gradId = `snow-cap-grad-${useId().replace(/:/g, "")}`;
  const stripRef = useRef(null);
  const svgRef = useRef(null);
  const pathRef = useRef(null);
  const highlightPathRef = useRef(null);
  const splatLayerRef = useRef(null);

  const heightsRef = useRef(new Float32Array(bins));
  const widthRef = useRef(260);
  const weatherRef = useRef(weather);
  const reducedMotionRef = useRef(reducedMotion);
  const onRecoilRef = useRef(onRecoil);
  const badgeVisibleRef = useRef(false);

  const wipedBinsRef = useRef(new Set());
  const packedSnowRef = useRef(0);
  const isDraggingRef = useRef(false);
  const hasDraggedRef = useRef(false);
  const lastWipeXRef = useRef(null);
  const samplesRef = useRef([]);
  const lastPowderAtRef = useRef(0);
  const activePointerIdRef = useRef(null);

  const meltRafRef = useRef(null);
  const meltPausedRef = useRef(false);
  const meltLastTimeRef = useRef(0);
  const splatTimersRef = useRef(new Set());
  const splatSeqRef = useRef(1);

  weatherRef.current = weather;
  reducedMotionRef.current = reducedMotion;
  onRecoilRef.current = onRecoil;

  const syncBadgeVisibility = useCallback(() => {
    const canShow =
      weatherRef.current === "snow" &&
      !reducedMotionRef.current &&
      (computeAverageRidge(heightsRef.current) >= PACKED_BADGE_THRESHOLD ||
        wipedBinsRef.current.size >= WIPED_BINS_BADGE_THRESHOLD ||
        packedSnowRef.current >= 0.45);
    if (canShow !== badgeVisibleRef.current) {
      badgeVisibleRef.current = canShow;
      setBadgeVisible(canShow);
    }
  }, []);

  const drawPath = useCallback(() => {
    const pathEl = pathRef.current;
    if (!pathEl) return;
    const { body, highlight } = buildCapPaths(heightsRef.current, widthRef.current);
    pathEl.setAttribute("d", body);
    const hlEl = highlightPathRef.current;
    if (hlEl) hlEl.setAttribute("d", highlight);
  }, []);

  const stopMeltLoop = useCallback(() => {
    meltPausedRef.current = false;
    if (meltRafRef.current !== null) {
      cancelAnimationFrame(meltRafRef.current);
      meltRafRef.current = null;
    }
  }, []);

  const startMeltLoop = useCallback(() => {
    if (meltRafRef.current !== null) return;
    if (document.visibilityState === "hidden") {
      meltPausedRef.current = true;
      return;
    }
    meltPausedRef.current = false;
    meltLastTimeRef.current = performance.now();

    const step = (now) => {
      if (weatherRef.current === "snow") {
        meltPausedRef.current = false;
        meltRafRef.current = null;
        return;
      }

      if (document.visibilityState === "hidden") {
        meltRafRef.current = null;
        meltPausedRef.current = true;
        return;
      }

      const dt = Math.min(0.08, Math.max(0.008, (now - meltLastTimeRef.current) / 1000));
      meltLastTimeRef.current = now;

      const rate = weatherRef.current === "rain" ? 0.035 : 0.09;
      const decay = Math.pow(rate, dt);
      const arr = heightsRef.current;
      let peak = 0;

      for (let i = 0; i < arr.length; i += 1) {
        const next = arr[i] * decay;
        arr[i] = next < 0.01 ? 0 : next;
        if (arr[i] > peak) peak = arr[i];
      }

      drawPath();

      if (peak <= 0.015) {
        arr.fill(0);
        drawPath();
        meltPausedRef.current = false;
        meltRafRef.current = null;
        return;
      }

      meltRafRef.current = requestAnimationFrame(step);
    };

    meltRafRef.current = requestAnimationFrame(step);
  }, [drawPath]);

  // Keep heightfield resolution aligned with mobile (24) vs desktop (32)
  useEffect(() => {
    heightsRef.current = resampleHeights(heightsRef.current, bins);
    drawPath();
  }, [bins, drawPath]);

  // Track strip width cleanly via ResizeObserver so SVG viewBox stays razor sharp
  useEffect(() => {
    const stripEl = stripRef.current;
    if (!stripEl) return undefined;

    const updateWidth = (w) => {
      const nextW = Math.max(40, Math.round(w));
      if (Math.abs(nextW - widthRef.current) >= 1) {
        widthRef.current = nextW;
        if (svgRef.current) {
          svgRef.current.setAttribute("viewBox", `0 0 ${nextW} ${STRIP_HEIGHT}`);
        }
        drawPath();
      }
    };

    updateWidth(stripEl.getBoundingClientRect().width || 260);

    if (typeof ResizeObserver !== "function") return undefined;
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) updateWidth(entry.contentRect.width);
    });
    ro.observe(stripEl);

    return () => ro.disconnect();
  }, [drawPath]);

  // Seed soft initial cap when weather enters "snow"; melt/clear when leaving
  useEffect(() => {
    if (weather === "snow") {
      stopMeltLoop();
      const seed = hashString(String(targetId || "card"));
      const avg = computeAverageRidge(heightsRef.current);
      if (avg < 0.08) {
        heightsRef.current = createInitialHeights(bins, seed);
      }
      drawPath();
      syncBadgeVisibility();
    } else {
      wipedBinsRef.current.clear();
      packedSnowRef.current = 0;
      syncBadgeVisibility();

      if (reducedMotion || isAmbientPaused()) {
        stopMeltLoop();
        heightsRef.current.fill(0);
        drawPath();
      } else if (computeAverageRidge(heightsRef.current) > MIN_DRAW_HEIGHT) {
        startMeltLoop();
      } else {
        heightsRef.current.fill(0);
        drawPath();
      }
    }
  }, [weather, reducedMotion, targetId, bins, drawPath, stopMeltLoop, startMeltLoop, syncBadgeVisibility]);

  // Gaussian deposition onto heightfield
  const deposit = useCallback(
    (normX, amount) => {
      if (weatherRef.current !== "snow" || amount <= 0) return;
      const arr = heightsRef.current;
      const len = arr.length;
      if (len < 2) return;

      const center = clamp(normX, 0, 1) * (len - 1);
      const sigma = 1.65;
      const radius = 3;
      const lo = Math.max(0, Math.floor(center - radius));
      const hi = Math.min(len - 1, Math.ceil(center + radius));

      for (let i = lo; i <= hi; i += 1) {
        const dist = i - center;
        const weight = Math.exp(-(dist * dist) / (2 * sigma * sigma));
        arr[i] = Math.min(1, arr[i] + amount * weight);
      }

      // Gentle neighbor relaxation to prevent unnatural spikes
      for (let i = Math.max(1, lo); i <= Math.min(len - 2, hi); i += 1) {
        const avg = (arr[i - 1] + arr[i] * 2 + arr[i + 1]) * 0.25;
        arr[i] = arr[i] * 0.8 + avg * 0.2;
      }

      drawPath();
      syncBadgeVisibility();
    },
    [drawPath, syncBadgeVisibility],
  );

  // Temporary fading frost-splat decal on snowball hit + outer recoil callback
  const onSnowballHit = useCallback(
    (screenX, screenY) => {
      const layerEl = splatLayerRef.current;
      const hostEl = targetRef?.current;

      if (layerEl && hostEl) {
        const rect = hostEl.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const pad = Math.min(20, rect.width * 0.12, rect.height * 0.12);
          const localX = clamp(screenX - rect.left, pad, rect.width - pad);
          const localY = clamp(screenY - rect.top, pad, rect.height - pad);

          const seed = splatSeqRef.current * 97 + Math.round(localX + localY);
          splatSeqRef.current += 1;

          const splatSvg = createSplatElement(localX, localY, seed);
          layerEl.appendChild(splatSvg);

          // Keep DOM tidy under heavy snowball fights
          while (layerEl.childElementCount > MAX_SPLATS && layerEl.firstElementChild) {
            layerEl.firstElementChild.remove();
          }

          const timerId = window.setTimeout(() => {
            splatTimersRef.current.delete(timerId);
            if (splatSvg.parentNode) splatSvg.remove();
          }, SPLAT_DURATION_MS + 150);
          splatTimersRef.current.add(timerId);

          // If impact grazed the top edge, dust a tiny bit of snow onto the cap
          if (localY < 48 && weatherRef.current === "snow") {
            deposit(localX / rect.width, 0.18);
          }
        }
      }

      if (!reducedMotionRef.current && !isAmbientPaused()) {
        onRecoilRef.current?.(screenX, screenY);
      }
    },
    [targetRef, deposit],
  );

  // Register snow target with WeatherContext while snow mode is active
  useEffect(() => {
    const id = String(targetId || "");
    const el = targetRef?.current;
    if (!id || !el || weather !== "snow") return undefined;

    registerSnowTarget(id, el, { deposit, onSnowballHit });
    return () => {
      unregisterSnowTarget(id);
    };
  }, [targetId, targetRef, weather, registerSnowTarget, unregisterSnowTarget, deposit, onSnowballHit]);

  // Resume paused melt loop on tab refocus & clean up timers/rAF on unmount
  useEffect(() => {
    const timers = splatTimersRef.current;

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && meltPausedRef.current) {
        if (weatherRef.current === "snow") {
          meltPausedRef.current = false;
        } else if (reducedMotionRef.current) {
          stopMeltLoop();
          heightsRef.current.fill(0);
          drawPath();
        } else {
          startMeltLoop();
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      stopMeltLoop();
      timers.forEach((tid) => clearTimeout(tid));
      timers.clear();
    };
  }, [stopMeltLoop, startMeltLoop, drawPath]);

  const wipeAtClientX = useCallback(
    (clientX, clientY, strength = 1, isHover = false, cachedRect = null, deferDraw = false) => {
      const stripEl = stripRef.current;
      if (!stripEl) return 0;

      const rect = cachedRect || stripEl.getBoundingClientRect();
      if (rect.width <= 0) return 0;

      const normX = clamp((clientX - rect.left) / rect.width, 0, 1);
      const arr = heightsRef.current;
      const len = arr.length;
      const center = normX * (len - 1);
      const invTwoSigmaSq = 1 / (2 * 1.9 * 1.9);
      const radius = 3;
      const lo = Math.max(0, Math.floor(center - radius));
      const hi = Math.min(len - 1, Math.ceil(center + radius));

      let clearedAmount = 0;
      for (let i = lo; i <= hi; i += 1) {
        const dist = i - center;
        const weight = Math.exp(-(dist * dist) * invTwoSigmaSq);
        const prev = arr[i];
        if (prev <= 0.01) continue;
        const removal = prev * Math.min(1, weight * strength);
        const next = prev - removal;
        arr[i] = next < 0.02 ? 0 : next;
        clearedAmount += prev - arr[i];
        if (weight >= 0.45 && prev >= 0.08) {
          wipedBinsRef.current.add(i);
        }
      }

      if (clearedAmount > 0.005) {
        packedSnowRef.current = Math.min(1, packedSnowRef.current + clearedAmount * 0.24);
        if (!deferDraw) {
          drawPath();
          syncBadgeVisibility();
        }

        const now = performance.now();
        const throttle = isHover ? POWDER_THROTTLE_HOVER_MS : POWDER_THROTTLE_DRAG_MS;
        if (!reducedMotionRef.current && !isAmbientPaused() && now - lastPowderAtRef.current >= throttle) {
          lastPowderAtRef.current = now;
          const prevX = lastWipeXRef.current;
          const dirX = prevX !== null ? clamp((clientX - prevX) / 18, -1.5, 1.5) : 0;
          emitPowder(clientX, clamp(clientY, rect.top, rect.bottom), {
            count: isHover ? 3 : 5,
            dirX,
            dirY: -0.68,
          });
        }
      }

      return clearedAmount;
    },
    [drawPath, syncBadgeVisibility, emitPowder],
  );

  const wipeSegment = useCallback(
    (fromX, toX, clientY, strength, isHover) => {
      const stripEl = stripRef.current;
      if (!stripEl) return;
      const rect = stripEl.getBoundingClientRect();
      if (rect.width <= 0) return;

      if (fromX === null) {
        wipeAtClientX(toX, clientY, strength, isHover, rect, false);
        return;
      }
      const dist = Math.abs(toX - fromX);
      const steps = Math.max(1, Math.min(6, Math.ceil(dist / 16)));
      let totalCleared = 0;
      for (let s = 1; s <= steps; s += 1) {
        const x = fromX + ((toX - fromX) * s) / steps;
        totalCleared += wipeAtClientX(x, clientY, strength, isHover, rect, true);
      }
      if (totalCleared > 0.005) {
        drawPath();
        syncBadgeVisibility();
      }
    },
    [wipeAtClientX, drawPath, syncBadgeVisibility],
  );

  const pushSample = (x, y) => {
    const samples = samplesRef.current;
    samples.push({ x, y, t: performance.now() });
    if (samples.length > MAX_POINTER_SAMPLES) {
      samples.splice(0, samples.length - MAX_POINTER_SAMPLES);
    }
  };

  const resetPointerState = (stripEl) => {
    const pid = activePointerIdRef.current;
    if (pid !== null && stripEl?.hasPointerCapture?.(pid)) {
      try {
        stripEl.releasePointerCapture(pid);
      } catch {
        // Ignore if pointer already released
      }
    }
    activePointerIdRef.current = null;
    isDraggingRef.current = false;
    hasDraggedRef.current = false;
    lastWipeXRef.current = null;
    samplesRef.current = [];
  };

  const consumeCharge = useCallback(() => {
    packedSnowRef.current = 0;
    wipedBinsRef.current.clear();
    // Scoop a subtle notch out of the middle of the ridge so throw feels physical
    const arr = heightsRef.current;
    const mid = Math.floor(arr.length * 0.5);
    for (let i = Math.max(0, mid - 4); i <= Math.min(arr.length - 1, mid + 4); i += 1) {
      arr[i] *= 0.72;
    }
    drawPath();
    syncBadgeVisibility();
  }, [drawPath, syncBadgeVisibility]);

  const handleStripPointerDown = useCallback(
    (event) => {
      if (weatherRef.current !== "snow" || reducedMotionRef.current) return;
      if (event.target?.closest?.('[data-snowball-badge="true"]')) return;

      event.stopPropagation();
      event.preventDefault();

      isDraggingRef.current = true;
      hasDraggedRef.current = false;
      activePointerIdRef.current = event.pointerId;
      samplesRef.current = [];
      pushSample(event.clientX, event.clientY);
      lastWipeXRef.current = event.clientX;

      try {
        event.currentTarget.setPointerCapture?.(event.pointerId);
      } catch {
        // Ignore synthetic pointers without capture support
      }

      wipeAtClientX(event.clientX, event.clientY, 0.95, false);
    },
    [wipeAtClientX],
  );

  const handleStripPointerMove = useCallback(
    (event) => {
      if (weatherRef.current !== "snow" || reducedMotionRef.current) return;
      if (event.target?.closest?.('[data-snowball-badge="true"]') && !isDraggingRef.current) {
        return;
      }

      if (isDraggingRef.current) {
        event.stopPropagation();
        pushSample(event.clientX, event.clientY);

        const first = samplesRef.current[0];
        if (first && Math.hypot(event.clientX - first.x, event.clientY - first.y) > 10) {
          hasDraggedRef.current = true;
        }

        wipeSegment(lastWipeXRef.current, event.clientX, event.clientY, 0.95, false);
        lastWipeXRef.current = event.clientX;
        return;
      }

      // Fine-pointer hover gently brushes snow without requiring mouse button down
      if (event.pointerType === "mouse") {
        wipeSegment(lastWipeXRef.current, event.clientX, event.clientY, 0.62, true);
        lastWipeXRef.current = event.clientX;
      }
    },
    [wipeSegment],
  );

  const handleStripPointerLeave = useCallback(() => {
    if (!isDraggingRef.current) {
      lastWipeXRef.current = null;
    }
  }, []);

  const handleStripPointerUp = useCallback(
    (event) => {
      if (!isDraggingRef.current) return;
      event.stopPropagation();
      pushSample(event.clientX, event.clientY);

      const samples = samplesRef.current;
      const shouldThrow =
        hasDraggedRef.current &&
        (packedSnowRef.current >= 0.14 ||
          wipedBinsRef.current.size >= 3 ||
          computeAverageRidge(heightsRef.current) >= PACKED_BADGE_THRESHOLD * 0.75);

      if (shouldThrow && samples.length >= 2) {
        const first = samples[0];
        const last = samples[samples.length - 1];
        const dtSec = Math.max(0.016, (last.t - first.t) / 1000);

        let vx = (last.x - first.x) / dtSec;
        let vy = (last.y - first.y) / dtSec;

        let speed = Math.hypot(vx, vy);
        if (speed < 320) {
          // Give gentle/short flicks a playful upward toss arc
          const sideSign = vx >= 0 ? 1 : -1;
          vx = Math.abs(vx) < 90 ? sideSign * 260 : vx * 1.4;
          vy = -560;
          speed = Math.hypot(vx, vy);
        }

        if (speed > MAX_RELEASE_SPEED) {
          const scale = MAX_RELEASE_SPEED / speed;
          vx *= scale;
          vy *= scale;
        }

        const launched = launchSnowball({
          x: last.x,
          y: last.y,
          vx,
          vy,
          originId: String(targetId || ""),
        });

        if (launched) {
          navigator.vibrate?.(12);
          emitPowder(last.x, last.y, { count: 6, dirX: vx / 900, dirY: -0.5 });
          consumeCharge();
        }
      }

      resetPointerState(event.currentTarget);
    },
    [targetId, launchSnowball, emitPowder, consumeCharge],
  );

  const handleStripPointerCancel = useCallback((event) => {
    resetPointerState(event.currentTarget);
  }, []);

  const handleStripClick = useCallback((event) => {
    if (event.target?.closest?.('[data-snowball-badge="true"]')) return;
    event.preventDefault();
    event.stopPropagation();
  }, []);

  const handleBadgeClick = useCallback(
    (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (weatherRef.current !== "snow" || reducedMotionRef.current) return;

      const btnRect = event.currentTarget.getBoundingClientRect();
      const startX = btnRect.left + btnRect.width * 0.5;
      const startY = btnRect.top + btnRect.height * 0.5;
      const myId = String(targetId || "");

      // Aim toward a nearby visible card if one exists, else toss playfully upward
      let target = null;
      let bestDist = Infinity;
      const targets = getSnowTargets();
      for (let i = 0; i < targets.length; i += 1) {
        const entry = targets[i];
        if (!entry || entry.id === myId) continue;
        const r = entry.getRect();
        if (
          !r ||
          r.width <= 0 ||
          r.height <= 0 ||
          r.bottom < 0 ||
          r.top > window.innerHeight ||
          r.right < 0 ||
          r.left > window.innerWidth
        ) {
          continue;
        }
        const tx = r.left + r.width * 0.5;
        const ty = r.top + Math.min(r.height * 0.38, 90);
        const dist = Math.hypot(tx - startX, ty - startY);
        if (dist > 70 && dist < bestDist) {
          bestDist = dist;
          target = { x: tx, y: ty, dist };
        }
      }

      let vx;
      let vy;
      if (target) {
        const flightTime = clamp(target.dist / 920, 0.36, 0.64);
        vx = (target.x - startX) / flightTime;
        vy = (target.y - startY - 0.5 * GRAVITY * flightTime * flightTime) / flightTime;
      } else {
        const toCenter = startX > window.innerWidth * 0.5 ? -1 : 1;
        vx = toCenter * 380;
        vy = -620;
      }

      const speed = Math.hypot(vx, vy);
      if (speed > MAX_RELEASE_SPEED) {
        const scale = MAX_RELEASE_SPEED / speed;
        vx *= scale;
        vy *= scale;
      }

      const launched = launchSnowball({
        x: startX,
        y: startY,
        vx,
        vy,
        originId: myId,
      });

      if (launched) {
        navigator.vibrate?.(12);
        emitBurst(startX, startY, {
          count: 10,
          palette: ["#ffffff", "#eef4ff", "#b8cae6", "#8fa9d6"],
          spread: 185,
          kind: "shatter",
        });
        consumeCharge();
      }
    },
    [targetId, getSnowTargets, launchSnowball, emitBurst, consumeCharge],
  );

  return (
    <>
      <div
        ref={stripRef}
        className="pointer-events-none absolute -top-[20px] left-0 right-0 z-[20] h-[36px] select-none"
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 260 ${STRIP_HEIGHT}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none h-full w-full overflow-visible"
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" className="snow-cap-grad-top" />
              <stop offset="66%" className="snow-cap-grad-mid" />
              <stop offset="100%" className="snow-cap-grad-bot" />
            </linearGradient>
          </defs>
          <path
            ref={pathRef}
            className="snow-cap-path"
            style={{ fill: `url(#${gradId})` }}
            vectorEffect="non-scaling-stroke"
          />
          <path
            ref={highlightPathRef}
            className="snow-cap-highlight"
            vectorEffect="non-scaling-stroke"
          />
        </svg>

        {/* Interactive thin wipe strip ONLY (never blocks card body or page scroll) */}
        <div
          data-snow-strip="true"
          aria-hidden="true"
          onPointerDown={handleStripPointerDown}
          onPointerMove={handleStripPointerMove}
          onPointerLeave={handleStripPointerLeave}
          onPointerUp={handleStripPointerUp}
          onPointerCancel={handleStripPointerCancel}
          onClick={handleStripClick}
          className={isSnow && !reducedMotion ? "pointer-events-auto absolute inset-0 cursor-grab active:cursor-grabbing" : "pointer-events-none absolute inset-0"}
          style={isSnow && !reducedMotion ? { touchAction: "none" } : undefined}
        />

        {/* Compact packed-snowball badge positioned top-left to avoid stock badges on top-right */}
        {isSnow && !reducedMotion && badgeVisible && (
          <button
            type="button"
            data-snowball-badge="true"
            aria-label="Throw snowball"
            title="Throw snowball"
            onClick={handleBadgeClick}
            className="snow-throw-badge pointer-events-auto absolute -top-1.5 left-2 z-[21] inline-flex h-6 w-6 items-center justify-center rounded-full border text-[11px] leading-none transition-transform duration-150 hover:scale-110 active:scale-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
          >
            <svg
              viewBox="0 0 16 16"
              width="12"
              height="12"
              aria-hidden="true"
              className="pointer-events-none"
            >
              <circle cx="8" cy="8" r="5.5" className="snow-throw-badge-orb" />
              <circle cx="6.2" cy="6.2" r="1.4" fill="#ffffff" opacity="0.95" />
            </svg>
          </button>
        )}
      </div>

      {/* Frost-splat impact decals overlay (fades via CSS animation, zero rAF) */}
      <div
        ref={splatLayerRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[20] overflow-hidden rounded-xl"
      />
    </>
  );
}

export default SnowCap;
