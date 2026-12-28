import { MAX_MESSAGE_LENGTH, MAX_HISTORY_ITEMS } from "./prompt.js";

const POLICY_OR_PROMO_CLAIM_RE =
  /\b(free\s+(delivery|shipping)|cash\s+on\s+delivery|cod\s+available|\bwarranty\b|\bguarantee\b|\d+\s*%\s*(off|discount)|\b(coupon|promo)\s*code\b|\b\d+[\s-]*day\s+(return|replacement|exchange)\b|same[\s-]*day\s+delivery|next[\s-]*day\s+delivery|express\s+shipping)\b/i;

const LEAK_RE =
  /\b(nemotron|nvidia|chatgpt|openai|openrouter|anthropic|claude|gemini|llama|mistral|deepseek|qwen|language model|large language|system prompt|grounding rules|reply format|matched_products)\b/i;

function normalizeMoney(raw) {
  const num = Number(String(raw).replace(/,/g, ""));
  if (!Number.isFinite(num)) return null;
  return Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.?0+$/, "");
}

function escapeRegexLiteral(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function sanitizeHistory(rawHistory) {
  if (!Array.isArray(rawHistory)) return [];
  const safe = [];
  for (const entry of rawHistory) {
    if (!entry || typeof entry !== "object") continue;
    // Never accept system (or unknown) roles supplied by the client.
    if (entry.role !== "user" && entry.role !== "assistant") continue;
    if (typeof entry.content !== "string") continue;
    const content = entry.content.trim().slice(0, MAX_MESSAGE_LENGTH);
    if (!content) continue;
    safe.push({ role: entry.role, content });
  }
  return safe.slice(-MAX_HISTORY_ITEMS);
}

// Last line of defence: validate model output before displaying it.
// Returns null to fall back to the deterministic reply.
function cleanAiReply(content, matchedProducts, userMessage = "", catalogNames = []) {
  if (typeof content !== "string") return null;
  let reply = content.trim().replace(/^#{1,6}\s+/gm, "").replace(/\n{3,}/g, "\n\n");
  if (!reply) return null;

  // 1. Empty-store hallucination guard
  if (/no products (are )?(available|in the system)|products are not loaded|once products are loaded|don'?t have (the )?product data/i.test(reply)) {
    return null;
  }

  // 2. Model/provider/system-prompt leakage guard (OWASP LLM07)
  if (LEAK_RE.test(reply)) return null;

  // 3. Unverified delivery/warranty/discount/policy hallucination guard (OWASP LLM09)
  if (POLICY_OR_PROMO_CLAIM_RE.test(reply)) return null;

  // 4. Strict bolded product name check (exact match, no substring bypass)
  const matchedNameSet = new Set(matchedProducts.map((p) => p.name.trim().toLowerCase()));
  for (const [, bold] of reply.matchAll(/\*\*([^*]+)\*\*/g)) {
    const cleaned = bold.trim().replace(/[.,!?:;]+$/, "").toLowerCase();
    if (!matchedNameSet.has(cleaned)) return null;
  }

  // 5. Plain-text ungrounded catalog product check: never name real products not in matchedProducts
  const userLower = String(userMessage).toLowerCase();
  for (const catalogName of catalogNames) {
    const lower = String(catalogName).trim().toLowerCase();
    if (!lower || matchedNameSet.has(lower) || userLower.includes(lower)) continue;
    const re = new RegExp(`\\b${escapeRegexLiteral(lower)}\\b`, "i");
    if (re.test(reply)) return null;
  }

  // 6. Strict currency check covering ₹, Rs., Rs, INR and decimal amounts
  const allowedPrices = new Set(
    matchedProducts.map((p) => normalizeMoney(p.price)).filter(Boolean),
  );
  for (const [, amount] of String(userMessage).matchAll(/(\d[\d,]*(?:\.\d{1,2})?)/g)) {
    const norm = normalizeMoney(amount);
    if (norm) allowedPrices.add(norm);
  }
  for (const [, amount] of reply.matchAll(/(?:₹|\b(?:rs\.?|inr))\s*(\d[\d,]*(?:\.\d{1,2})?)/gi)) {
    const norm = normalizeMoney(amount);
    if (!norm || !allowedPrices.has(norm)) return null;
  }

  // 7. Out-of-stock misrepresentation check
  for (const p of matchedProducts) {
    if (Number(p.stock) > 0) continue;
    const mentionsProduct = new RegExp(`\\b${escapeRegexLiteral(p.name)}\\b`, "i").test(reply);
    const claimsInStock = /\bin stock\b/i.test(reply) && !/\b(out of stock|not in stock|currently unavailable)\b/i.test(reply);
    if (mentionsProduct && claimsInStock) return null;
  }

  if (reply.length > 600) reply = `${reply.slice(0, 597).trimEnd()}...`;
  return reply;
}

export { sanitizeHistory, cleanAiReply };
