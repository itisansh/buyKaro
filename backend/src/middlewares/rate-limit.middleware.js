import mongoose from "mongoose";
import { consumePersistentQuota } from "../models/rate-limit.model.js";
import { getChatDailyCap } from "../config/env.js";

const MAX_BUCKETS = 5000;
const DAY_MS = 24 * 60 * 60 * 1000;

function createRateLimiter({
  windowMs,
  max,
  keyGenerator = (req) => req.ip || "unknown",
  message = "Too many requests. Please wait a moment and try again.",
}) {
  const buckets = new Map();
  let lastCleanup = 0;

  function prune(now) {
    const windowStart = now - windowMs;
    if (now - lastCleanup < windowMs && buckets.size <= MAX_BUCKETS) return;
    lastCleanup = now;
    for (const [key, timestamps] of buckets) {
      const recent = timestamps.filter((ts) => ts > windowStart);
      if (recent.length) buckets.set(key, recent);
      else buckets.delete(key);
    }
    // Hard cap to prevent memory exhaustion under high-cardinality IP floods.
    if (buckets.size > MAX_BUCKETS) {
      const overflow = buckets.size - MAX_BUCKETS;
      let removed = 0;
      for (const key of buckets.keys()) {
        buckets.delete(key);
        removed += 1;
        if (removed >= overflow) break;
      }
    }
  }

  return function rateLimitMiddleware(req, res, next) {
    const now = Date.now();
    prune(now);

    const key = String(keyGenerator(req) || "unknown");
    const windowStart = now - windowMs;
    const recent = (buckets.get(key) || []).filter((ts) => ts > windowStart);
    if (recent.length >= max) {
      buckets.set(key, recent);
      const retryAfterSec = Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000));
      res.set("Retry-After", String(retryAfterSec));
      return res.status(429).json({ ok: false, message });
    }

    recent.push(now);
    buckets.set(key, recent);
    return next();
  };
}

function normalizedEmailFromBody(req) {
  return typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase().slice(0, 254) : "";
}

const loginIpLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  keyGenerator: (req) => `login:ip:${req.ip || "unknown"}`,
  message: "Too many login attempts. Please wait 15 minutes and try again.",
});

const loginAccountLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyGenerator: (req) => `login:acct:${req.ip || "unknown"}:${normalizedEmailFromBody(req)}`,
  message: "Too many login attempts for this account. Please wait 15 minutes and try again.",
});

const authLoginLimiter = [loginIpLimiter, loginAccountLimiter];

const authSignupLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyGenerator: (req) => `signup:ip:${req.ip || "unknown"}`,
  message: "Too many signup attempts. Please wait 15 minutes and try again.",
});

const authPasswordLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyGenerator: (req) => (req.user?.id ? `pw:user:${req.user.id}` : `pw:ip:${req.ip || "unknown"}`),
  message: "Too many password change attempts. Please wait 15 minutes and try again.",
});

const chatBurstLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 15,
  keyGenerator: (req) => (req.session?.userId ? `chat:user:${req.session.userId}` : `chat:ip:${req.ip || "unknown"}`),
  message: "Too many messages. Please wait a moment and try again.",
});

let memDailyKey = "";
let memDailyCount = 0;

function todayUtcKey() {
  return `chat:daily:${new Date().toISOString().slice(0, 10)}`;
}

async function chatDailyQuotaLimiter(req, res, next) {
  const cap = getChatDailyCap();
  const key = todayUtcKey();
  let allowed = true;

  if (mongoose.connection.readyState === 1) {
    allowed = await consumePersistentQuota(key, cap, DAY_MS * 2);
  } else {
    if (memDailyKey !== key) {
      memDailyKey = key;
      memDailyCount = 0;
    }
    memDailyCount += 1;
    allowed = memDailyCount <= cap;
  }

  if (!allowed) {
    return res.status(429).json({
      ok: false,
      message: "Daily assistant limit reached. Please try again tomorrow or browse products directly.",
    });
  }
  return next();
}

const chatRateLimiter = [chatBurstLimiter, chatDailyQuotaLimiter];

export {
  createRateLimiter,
  authLoginLimiter,
  authSignupLimiter,
  authPasswordLimiter,
  chatRateLimiter,
};
