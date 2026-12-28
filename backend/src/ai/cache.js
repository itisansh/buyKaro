import { RESPONSE_CACHE_TTL_MS, RESPONSE_CACHE_MAX_SIZE } from "./prompt.js";

const replyCache = new Map();

function buildCacheKey(provider, message, matchedProducts) {
  const normalizedMsg = String(message).trim().toLowerCase().replace(/\s+/g, " ");
  // Include product id/price/stock so updates never serve stale cached replies.
  const productSig = matchedProducts
    .map((p) => `${p.id}:${p.price}:${p.stock}`)
    .join(",");
  return `${provider}|${normalizedMsg}|${productSig}`;
}

function getCachedReply(key) {
  const entry = replyCache.get(key);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAt) {
    replyCache.delete(key);
    return null;
  }
  return entry;
}

function setCachedReply(key, reply, provider) {
  if (replyCache.size >= RESPONSE_CACHE_MAX_SIZE && !replyCache.has(key)) {
    const oldestKey = replyCache.keys().next().value;
    if (oldestKey !== undefined) replyCache.delete(oldestKey);
  }
  replyCache.set(key, {
    reply,
    provider,
    expiresAt: Date.now() + RESPONSE_CACHE_TTL_MS,
  });
}

function clearReplyCache() {
  replyCache.clear();
}

export {
  buildCacheKey,
  getCachedReply,
  setCachedReply,
  clearReplyCache,
};
