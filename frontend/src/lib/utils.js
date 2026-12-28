import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

export const FALLBACK_IMAGE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 300 200'%3E%3Crect width='300' height='200' fill='%23f0f0e3'/%3E%3Ctext x='150' y='105' text-anchor='middle' font-family='Georgia,serif' font-size='16' fill='%2369695e'%3EbuyKaro.%3C/text%3E%3C/svg%3E";

export function formatPrice(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return "0";
  const hasDecimals = Math.abs(num - Math.trunc(num)) > 1e-9;
  return num.toLocaleString("en-IN", {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  });
}

export function safeImageUrl(value, fallback = FALLBACK_IMAGE) {
  if (typeof value !== "string" || !value.trim()) return fallback;
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
  } catch {}
  return fallback;
}

export function getSafeNextPath(search, fallback = "/home") {
  const params = new URLSearchParams(search);
  const next = params.get("next") || "";
  if (next.startsWith("/") && !next.startsWith("//")) return next;
  return fallback;
}

export function buildLoginUrl(returnPath) {
  const safe =
    typeof returnPath === "string" && returnPath.startsWith("/") && !returnPath.startsWith("//")
      ? returnPath
      : "/home";
  return `/login?next=${encodeURIComponent(safe)}`;
}

export function createIdempotencyKey() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `bk_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}
