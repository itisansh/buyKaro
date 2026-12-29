export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function hashString(str) {
  const s = String(str ?? "");
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

/**
 * Generates an asymmetric, organic wind-blown snowdrift heightfield (0..1)
 * biased toward one side per card seed with 3 layered low-frequency octaves
 * and flat tapered ends — avoiding symmetrical sin(pi*t) domes.
 */
export function createOrganicDriftHeights(bins, seed = 0.5) {
  const arr = new Float32Array(bins);
  if (bins <= 0) return arr;

  const s = ((Number(seed) || 0) % 1 + 1) % 1;
  // Windward bias shifts peak off-center left or right (0.22..0.40 or 0.60..0.78)
  const windRight = s >= 0.5;
  const peakPos = windRight
    ? 0.58 + ((s - 0.5) * 2) * 0.2
    : 0.22 + (s * 2) * 0.2;
  const p1 = s * Math.PI * 2;
  const p2 = ((s * 7.31) % 1) * Math.PI * 2;
  const p3 = ((s * 13.73) % 1) * Math.PI * 2;
  const shoulderWidth = 0.34 + ((s * 3.17) % 1) * 0.14;

  // Deterministic secondary drift pocket on the opposite side
  const subPos = windRight
    ? 0.2 + ((s * 5.19) % 1) * 0.16
    : 0.64 + ((s * 5.19) % 1) * 0.16;
  const subAmp = 0.14 + ((s * 11.13) % 1) * 0.16;

  for (let i = 0; i < bins; i += 1) {
    const t = bins > 1 ? i / (bins - 1) : 0.5;

    // Skewed wind-blown envelope (steeper leeward drop, gentler windward tail)
    const dt = t - peakPos;
    const sigma =
      (dt >= 0) === windRight ? shoulderWidth * 0.72 : shoulderWidth * 1.18;
    const primary = 0.52 * Math.exp(-(dt * dt) / (2 * sigma * sigma));

    // Secondary low shoulder so the ridge never looks like a single bump
    const ds = t - subPos;
    const secondary = subAmp * Math.exp(-(ds * ds) / (2 * 0.18 * 0.18));

    // Layered low-frequency ripples for organic wind-sculpted variation
    const octaves =
      0.11 * Math.sin(t * Math.PI * 2.3 + p1) +
      0.065 * Math.sin(t * Math.PI * 4.7 + p2) +
      0.035 * Math.sin(t * Math.PI * 8.1 + p3);

    // Smooth flat taper near the rounded card corners (never a steep semi-circle)
    const leftRamp = clamp(t / 0.16, 0, 1);
    const rightRamp = clamp((1 - t) / 0.16, 0, 1);
    const cornerTaper = Math.min(leftRamp, rightRamp);
    const smoothTaper = cornerTaper * cornerTaper * (3 - 2 * cornerTaper);

    // Keep baseline subtle on flat sections so some parts stay slim (2–4px)
    const raw = (0.1 + primary + secondary + octaves) * smoothTaper;
    arr[i] = clamp(raw, 0, 0.92);
  }

  return arr;
}

export function resampleHeights(source, nextBins) {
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

export function depositGaussian(
  heights,
  normX,
  amount,
  sigma = 1.6,
  radius = 3,
) {
  const len = heights?.length ?? 0;
  if (len < 2 || amount <= 0) return;

  const center = clamp(normX, 0, 1) * (len - 1);
  const invTwoSigmaSq = 1 / (2 * sigma * sigma);
  const lo = Math.max(0, Math.floor(center - radius));
  const hi = Math.min(len - 1, Math.ceil(center + radius));

  for (let i = lo; i <= hi; i += 1) {
    const dist = i - center;
    const weight = Math.exp(-(dist * dist) * invTwoSigmaSq);
    heights[i] = Math.min(1, heights[i] + amount * weight);
  }
}

export function computeAverageRidge(heights, minDrawHeight = 0.03) {
  if (!heights || heights.length === 0) return 0;
  let sum = 0;
  let peak = 0;
  for (let i = 0; i < heights.length; i += 1) {
    const h = heights[i];
    sum += h;
    if (h > peak) peak = h;
  }
  return peak < minDrawHeight ? 0 : sum / heights.length;
}
