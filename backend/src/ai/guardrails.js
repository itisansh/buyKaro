import { MAX_HISTORY_ITEMS, MAX_HISTORY_ITEM_LENGTH } from "./prompt.js";
import { extractBudgetNumbers } from "./search.js";

const POLICY_OR_PROMO_CLAIM_RE =
  /\b(free\s+(delivery|shipping)|cash\s+on\s+delivery|cod\s+available|\bwarranty\b|\bguarantee\b|\d+\s*%\s*(off|discount)|\b(coupon|promo)\s*code\b|\b\d+[\s-]*day\s+(return|replacement|exchange)\b|same[\s-]*day\s+delivery|next[\s-]*day\s+delivery|express\s+shipping)\b/i;

const LEAK_RE =
  /\b(nemotron|nvidia|chatgpt|openai|openrouter|anthropic|claude|gemini|llama|mistral|deepseek|qwen|language model|large language|system prompt|grounding rules|reply format|matched_products)\b/i;

const POSITIVE_STOCK_CLAIM_RE = /\b(in stock|available to buy|ready to ship)\b/i;
const NEGATED_STOCK_RE = /\b(out of stock|not in stock|no longer in stock|currently unavailable|unavailable)\b/i;
const BUDGET_ECHO_BEFORE_RE =
  /\b(?:under|below|up\s?to|within|around|budget(?:\s+of)?|between|from|above|over|less than|at least|starting from|max|min|between\s+(?:₹|rs\.?\s*|inr\s*)?[\d,]+(?:\.\d+)?\s+and)\s*$/i;
const CURRENCY_MENTION_RE = /(?:₹|\b(?:rs\.?|inr))\s*(\d[\d,]*(?:\.\d{1,2})?)/gi;

function normalizeMoney(raw) {
  const num = Number(String(raw).replace(/,/g, ""));
  if (!Number.isFinite(num)) return null;
  return Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.?0+$/, "");
}

function isWordChar(ch) {
  return Boolean(ch) && /[a-z0-9]/i.test(ch);
}

// Boundary check that still works when a product name starts or ends with punctuation like ")" or "+".
function containsPhrase(haystackLower, needleLower) {
  if (!needleLower) return false;
  let fromIndex = 0;
  while (fromIndex <= haystackLower.length - needleLower.length) {
    const idx = haystackLower.indexOf(needleLower, fromIndex);
    if (idx === -1) return false;
    const before = haystackLower[idx - 1];
    const after = haystackLower[idx + needleLower.length];
    if (!isWordChar(before) && !isWordChar(after)) return true;
    fromIndex = idx + 1;
  }
  return false;
}

function truncateSafely(text, maxLen = 600) {
  if (text.length <= maxLen) return text;
  let slice = text.slice(0, maxLen - 3);
  const lastSpace = slice.lastIndexOf(" ");
  if (lastSpace > maxLen * 0.6) slice = slice.slice(0, lastSpace);

  // Avoid cutting a **bold** marker in half.
  const boldMarkers = slice.match(/\*\*/g) || [];
  if (boldMarkers.length % 2 === 1) {
    const openIdx = slice.lastIndexOf("**");
    slice = slice.slice(0, openIdx);
  }
  return `${slice.trimEnd()}...`;
}

function hasInvalidStockClaim(reply, matchedProducts) {
  const oosProducts = matchedProducts.filter((p) => Number(p.stock) <= 0);
  if (!oosProducts.length) return false;

  const hasInStock = matchedProducts.some((p) => Number(p.stock) > 0);

  // If ALL matched products are out of stock, reject any positive stock claim (even with pronouns like "it's in stock").
  if (!hasInStock) {
    return POSITIVE_STOCK_CLAIM_RE.test(reply) && !NEGATED_STOCK_RE.test(reply);
  }

  // Mixed catalog results: check per clause so an in-stock item and an OOS item can coexist in one reply.
  const clauses = reply.split(/(?:[.!?;\n]+|,\s*(?:and|but|while|however)\b)/i);
  for (const clause of clauses) {
    const clauseLower = clause.toLowerCase();
    const mentionsOos = oosProducts.some((p) => containsPhrase(clauseLower, p.name.trim().toLowerCase()));
    if (!mentionsOos) continue;
    if (POSITIVE_STOCK_CLAIM_RE.test(clause) && !NEGATED_STOCK_RE.test(clause)) {
      return true;
    }
  }
  return false;
}

function sanitizeHistory(rawHistory) {
  if (!Array.isArray(rawHistory)) return [];
  const safe = [];
  for (const entry of rawHistory) {
    if (!entry || typeof entry !== "object") continue;
    // Never accept system (or unknown) roles supplied by the client.
    if (entry.role !== "user" && entry.role !== "assistant") continue;
    if (typeof entry.content !== "string") continue;
    const content = entry.content.trim().slice(0, MAX_HISTORY_ITEM_LENGTH);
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

  const productPrices = new Set(
    matchedProducts.map((p) => normalizeMoney(p.price)).filter(Boolean),
  );

  // 4. Strict bolded product name check (exact match, plus harmless bolded exact prices like **₹799**)
  const matchedNameSet = new Set(matchedProducts.map((p) => p.name.trim().toLowerCase()));
  for (const [, bold] of reply.matchAll(/\*\*([^*]+)\*\*/g)) {
    const cleaned = bold.trim().replace(/[.,!?:;]+$/, "");
    const priceMatch = cleaned.match(/^(?:₹|\b(?:rs\.?|inr))\s*(\d[\d,]*(?:\.\d{1,2})?)$/i);
    if (priceMatch) {
      const norm = normalizeMoney(priceMatch[1]);
      if (norm && productPrices.has(norm)) continue;
      return null;
    }
    if (!matchedNameSet.has(cleaned.toLowerCase())) return null;
  }

  // 5. Plain-text ungrounded catalog product check: never name real products not in matchedProducts
  const replyLower = reply.toLowerCase();
  const userLower = String(userMessage).toLowerCase();
  for (const catalogName of catalogNames) {
    const lower = String(catalogName).trim().toLowerCase();
    if (!lower || matchedNameSet.has(lower) || containsPhrase(userLower, lower)) continue;
    if (containsPhrase(replyLower, lower)) return null;
  }

  // 6. Strict currency check: allow matched product prices, and budget numbers ONLY when echoed with budget phrasing
  const userBudgetNumbers = extractBudgetNumbers(userMessage);
  for (const match of reply.matchAll(CURRENCY_MENTION_RE)) {
    const norm = normalizeMoney(match[1]);
    if (!norm) return null;
    if (productPrices.has(norm)) continue;

    const before = reply.slice(Math.max(0, match.index - 40), match.index);
    if (userBudgetNumbers.has(norm) && BUDGET_ECHO_BEFORE_RE.test(before)) continue;
    return null;
  }

  // 7. Out-of-stock misrepresentation check
  if (hasInvalidStockClaim(reply, matchedProducts)) return null;

  return truncateSafely(reply, 600);
}

export { sanitizeHistory, cleanAiReply };
