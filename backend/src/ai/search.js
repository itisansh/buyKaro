import { Product } from "../models/product.model.js";
import { MAX_MATCHED_PRODUCTS, STOP_WORDS, CATEGORY_SYNONYMS } from "./prompt.js";

const RANGE_BUDGET_RE =
  /(?:(between|from)\s+)?(₹|rs\.?\s*|inr\s*)?(\d[\d,]*(?:\.\d+)?)\s*(?:and|to|-)\s*(₹|rs\.?\s*|inr\s*)?(\d[\d,]*(?:\.\d+)?)(?:\s*(₹|rs\.?|inr))?/gi;
const MAX_BUDGET_RE =
  /(?:under|below|less than|within|up\s?to|max|budget(?:\s+of)?)\s*(?:₹|rs\.?\s*|inr\s*)?(\d[\d,]*(?:\.\d+)?)/i;
const HINDI_MAX_BUDGET_RE =
  /(?:₹|rs\.?\s*|inr\s*)?(\d[\d,]*(?:\.\d+)?)\s*(?:ke andar|tak|se kam|se neeche)/i;
const MIN_BUDGET_RE =
  /(?:above|over|more than|at least|min|starting from)\s*(?:₹|rs\.?\s*|inr\s*)?(\d[\d,]*(?:\.\d+)?)/i;
const AROUND_BUDGET_RE =
  /\baround\s*(?:₹|rs\.?\s*|inr\s*)?(\d[\d,]*(?:\.\d+)?)/gi;
const BUDGET_CUE_RE = /\b(budget|price|range|cost|priced|around)\b/i;
const EXPLICIT_STOCK_RE = /\b(in stock|out of stock|stock|availability)\b/i;
const BROWSE_INTENT_RE =
  /\b(best|popular|trending|recommend|top|cheapest|lowest|all products|show everything|collection|catalog)\b/i;

const NON_NAME_WORDS = new Set([
  "fine", "good", "great", "ok", "okay", "well", "tired", "bored", "broke",
  "hungry", "busy", "looking", "searching", "buying", "here", "interested",
  "back", "new", "happy", "sad", "sorry", "sure", "ready", "confused", "lost",
  "student", "shopping", "checking", "browsing", "trying", "wanting", "needing",
]);

const CATEGORIES_TTL_MS = 60 * 1000;
let cachedCategories = [];
let cachedCategoriesExpiresAt = 0;

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parsePriceValue(raw) {
  const num = Number(String(raw).replace(/,/g, ""));
  return Number.isFinite(num) && num >= 0 ? num : null;
}

function normalizeMoneyValue(raw) {
  const num = parsePriceValue(raw);
  if (num === null) return null;
  return Number.isInteger(num) ? String(num) : num.toFixed(2).replace(/\.?0+$/, "");
}

function extractPriceBudget(text) {
  let minPrice = null;
  let maxPrice = null;

  const hasBudgetCue = BUDGET_CUE_RE.test(text);
  for (const match of text.matchAll(RANGE_BUDGET_RE)) {
    const hasRangeKeyword = Boolean(match[1]);
    const hasCurrency = Boolean(match[2] || match[4] || match[6]);
    const low = parsePriceValue(match[3]);
    const high = parsePriceValue(match[5]);
    if (low !== null && high !== null && (hasRangeKeyword || hasCurrency || hasBudgetCue)) {
      return { minPrice: Math.min(low, high), maxPrice: Math.max(low, high) };
    }
  }

  const maxMatch = text.match(MAX_BUDGET_RE);
  if (maxMatch) maxPrice = parsePriceValue(maxMatch[1]);

  // Hinglish budgets: "3000 ke andar", "500 tak", "1000 se kam".
  const hindiMaxMatch = text.match(HINDI_MAX_BUDGET_RE);
  if (maxPrice === null && hindiMaxMatch) maxPrice = parsePriceValue(hindiMaxMatch[1]);

  const minMatch = text.match(MIN_BUDGET_RE);
  if (minMatch) minPrice = parsePriceValue(minMatch[1]);

  return { minPrice, maxPrice };
}

// Extract only numbers explicitly tied to budget phrasing so quantities (e.g. "2 mice") aren't treated as prices.
function extractBudgetNumbers(text) {
  const numbers = new Set();
  const str = String(text ?? "");
  const hasBudgetCue = BUDGET_CUE_RE.test(str);

  for (const match of str.matchAll(RANGE_BUDGET_RE)) {
    const hasRangeKeyword = Boolean(match[1]);
    const hasCurrency = Boolean(match[2] || match[4] || match[6]);
    if (hasRangeKeyword || hasCurrency || hasBudgetCue) {
      const low = normalizeMoneyValue(match[3]);
      const high = normalizeMoneyValue(match[5]);
      if (low) numbers.add(low);
      if (high) numbers.add(high);
    }
  }

  for (const re of [MAX_BUDGET_RE, HINDI_MAX_BUDGET_RE, MIN_BUDGET_RE]) {
    const match = str.match(re);
    if (match) {
      const norm = normalizeMoneyValue(match[1]);
      if (norm) numbers.add(norm);
    }
  }

  for (const match of str.matchAll(AROUND_BUDGET_RE)) {
    const norm = normalizeMoneyValue(match[1]);
    if (norm) numbers.add(norm);
  }

  return numbers;
}

function stripBudgetPhrases(text) {
  let result = String(text ?? "");
  const hasBudgetCue = BUDGET_CUE_RE.test(result);

  result = result.replace(RANGE_BUDGET_RE, (full, rangeKw, curr1, _low, curr2, _high, curr3) => {
    if (rangeKw || curr1 || curr2 || curr3 || hasBudgetCue) return " ";
    return full;
  });
  result = result.replace(new RegExp(MAX_BUDGET_RE.source, "gi"), " ");
  result = result.replace(new RegExp(HINDI_MAX_BUDGET_RE.source, "gi"), " ");
  result = result.replace(new RegExp(MIN_BUDGET_RE.source, "gi"), " ");
  result = result.replace(AROUND_BUDGET_RE, " ");
  return result;
}

function isExplicitStockQuery(text) {
  return EXPLICIT_STOCK_RE.test(String(text ?? ""));
}

function normalizeToken(word) {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && /(s|x|z|ch|sh)es$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

function tokenizeQuery(text) {
  // Remove budget phrases first so model numbers (e.g. "iPhone 17", "S24") stay intact.
  const withoutBudgets = stripBudgetPhrases(text);
  const cleaned = withoutBudgets
    .toLowerCase()
    .replace(/₹/g, " ")
    .replace(/[^a-z0-9\s-]/g, " ");
  return [...new Set(cleaned.split(/\s+/).filter((word) => word.length >= 2 && !STOP_WORDS.has(word)))];
}

function buildTokenOrClauses(tokens) {
  const seen = new Set();
  const clauses = [];

  const addClause = (field, pattern) => {
    const key = `${field}:${pattern}`;
    if (seen.has(key)) return;
    seen.add(key);
    clauses.push({ [field]: { $regex: pattern, $options: "i" } });
  };

  for (const token of tokens) {
    const normalized = normalizeToken(token);
    const escaped = escapeRegex(normalized);
    // Keep pure numeric model tokens word-bounded so "15" doesn't match "1500".
    const pattern = /^\d+$/.test(normalized) ? `\\b${escaped}\\b` : escaped;

    addClause("name", pattern);
    addClause("category", pattern);

    for (const syn of CATEGORY_SYNONYMS[normalized] || []) {
      addClause("category", `^${escapeRegex(syn)}$`);
    }
  }

  return clauses;
}

async function getCachedCategories() {
  const now = Date.now();
  if (now < cachedCategoriesExpiresAt) return cachedCategories;
  try {
    const list = await Product.distinct("category");
    cachedCategories = Array.isArray(list) ? list.filter((c) => typeof c === "string") : [];
    cachedCategoriesExpiresAt = now + CATEGORIES_TTL_MS;
  } catch (err) {
    console.error("Failed to load product categories:", err?.message || err);
    return cachedCategories;
  }
  return cachedCategories;
}

async function findRelevantProducts(message) {
  const { minPrice, maxPrice } = extractPriceBudget(message);
  const hasBudget = minPrice !== null || maxPrice !== null;
  const tokens = tokenizeQuery(message);
  const browseIntent = BROWSE_INTENT_RE.test(message);

  if (!tokens.length && !hasBudget && !browseIntent) return [];

  const filter = {};
  if (hasBudget) {
    filter.price = {};
    if (minPrice !== null) filter.price.$gte = minPrice;
    if (maxPrice !== null) filter.price.$lte = maxPrice;
  }
  if (!isExplicitStockQuery(message)) {
    filter.stock = { $gt: 0 };
  }
  if (tokens.length > 0) {
    filter.$or = buildTokenOrClauses(tokens);
  }

  const products = await Product.find(filter, {
    _id: 0,
    id: 1,
    name: 1,
    price: 1,
    category: 1,
    stock: 1,
    image: 1,
  })
    .sort({ stock: -1, id: 1 })
    .limit(200)
    .lean();

  const scored = [];
  for (const product of products) {
    const nameLower = product.name.toLowerCase();
    const categoryLower = product.category.toLowerCase();
    const nameWords = nameLower.split(/[^a-z0-9]+/).filter(Boolean).map(normalizeToken);
    const categoryWords = categoryLower.split(/[^a-z0-9]+/).filter(Boolean).map(normalizeToken);

    let score = 0;
    for (const token of tokens) {
      const normalized = normalizeToken(token);
      if (categoryLower === token || categoryWords.includes(normalized)) score += 4;
      else if (CATEGORY_SYNONYMS[normalized]?.includes(categoryLower)) score += 4;
      if (nameWords.includes(normalized)) score += 5;
      else if (!/^\d+$/.test(token) && nameLower.includes(token)) score += 2;
      else if (!/^\d+$/.test(token) && categoryLower.includes(token)) score += 2;
    }

    scored.push({ product, score });
  }

  // If the user named a product/token, never pad with unrelated budget-only items.
  const results = tokens.length ? scored.filter((entry) => entry.score > 0) : scored;

  const cheapestIntent = /\b(cheapest|lowest price|minimum price)\b/i.test(message);
  results.sort((a, b) => {
    const stockDiff = (b.product.stock > 0 ? 1 : 0) - (a.product.stock > 0 ? 1 : 0);
    if (stockDiff !== 0) return stockDiff;
    if (cheapestIntent && a.score === b.score) return a.product.price - b.product.price;
    if (b.score !== a.score) return b.score - a.score;
    if (a.product.price !== b.product.price) return a.product.price - b.product.price;
    return a.product.id - b.product.id;
  });

  return results.slice(0, MAX_MATCHED_PRODUCTS).map(({ product }) => ({
    id: product.id,
    name: product.name,
    price: product.price,
    category: product.category,
    stock: product.stock,
    image: product.image,
  }));
}

// Returns a reply ONLY when the entire message is pure small talk (0 tokens, no DB/LLM needed).
function getSmallTalkReply(userMessage) {
  const text = String(userMessage ?? "").trim();
  if (!text) return null;

  const { minPrice, maxPrice } = extractPriceBudget(text);
  if (minPrice !== null || maxPrice !== null) return null;
  if (isExplicitStockQuery(text) || BROWSE_INTENT_RE.test(text)) return null;

  // Name introductions in English or Hinglish: "my name is Ansh", "mera naam ansh hai/haj".
  const nameMatch = text.match(
    /^(?:hi+|hey+|hello+|namaste)?[\s,!]*(?:my name is|i am|i'm|mera naam|main)\s+([a-z]{2,24})(?:\s+(?:hai|haj|hoon|hu))?[.!]*$/i,
  );
  if (nameMatch) {
    const rawName = nameMatch[1].toLowerCase();
    if (NON_NAME_WORDS.has(rawName)) return null;
    const name = rawName.charAt(0).toUpperCase() + rawName.slice(1);
    return `Nice to meet you, ${name}! What are you looking for on buyKaro today?`;
  }

  if (/^(hi+|hello+|hey+|hlo+|namaste|hola|good\s+(morning|afternoon|evening)|sup|yo)[.!?\s]*$/i.test(text)) {
    return "Hi! What are you looking for on buyKaro today?";
  }

  if (/^(?:hi+|hey+|hello+)?[\s,]*(?:how are you|kaise ho|kya haal(?:\s+hai)?|how's it going)[.!?\s]*$/i.test(text)) {
    return "Doing great! Tell me a product, category, or budget and I'll find it for you.";
  }

  if (/^(?:who are you|what are you|kaun ho|what(?:'s| is) your name)[.!?\s]*$/i.test(text)) {
    return "I'm the buyKaro Assistant — ask me about products, prices, or live stock!";
  }

  if (/^(?:thanks|thank you|thx|shukriya|dhanyawad)(?:\s+(?:so much|a lot|bro|ji))?[.!?\s]*$/i.test(text)) {
    return "You're welcome! Let me know if you want to explore anything else.";
  }

  if (/^(?:bye|goodbye|see you|alvida|ok bye)[.!?\s]*$/i.test(text)) {
    return "See you soon! Happy shopping on buyKaro.";
  }

  return null;
}

async function buildFallbackReply(matchedProducts, categories, userMessage = "") {
  if (!matchedProducts.length) {
    const smallTalk = getSmallTalkReply(userMessage);
    if (smallTalk) return smallTalk;

    const list = Array.isArray(categories) ? categories : await getCachedCategories();
    const topCategories = [...new Set(list)].slice(0, 5);
    const hint = topCategories.length
      ? ` Try a category like ${topCategories.join(", ")} or search by product name or budget (for example, "under 1000").`
      : " Try searching by product name or price budget.";
    return `I couldn't find any matching products right now.${hint}`;
  }

  const [first] = matchedProducts;
  if (matchedProducts.length === 1) {
    const stockNote = Number(first.stock) > 0 ? `(${Number(first.stock)} in stock)` : "(currently out of stock)";
    return `Found **${first.name}** at \u20b9${first.price} ${stockNote}. Tap below to view or add it to your cart!`;
  }

  const outOfStockCount = matchedProducts.filter((p) => Number(p.stock) <= 0).length;
  if (outOfStockCount === matchedProducts.length) {
    return `Found **${first.name}** at \u20b9${first.price} and ${matchedProducts.length - 1} more (currently out of stock) — check them out below!`;
  }
  if (outOfStockCount > 0) {
    return `Found **${first.name}** at \u20b9${first.price} and ${matchedProducts.length - 1} more (${outOfStockCount} out of stock) — check them out below!`;
  }
  return `Found **${first.name}** at \u20b9${first.price} and ${matchedProducts.length - 1} more — check them out below!`;
}

export {
  extractPriceBudget,
  extractBudgetNumbers,
  isExplicitStockQuery,
  normalizeToken,
  tokenizeQuery,
  getSmallTalkReply,
  findRelevantProducts,
  buildFallbackReply,
};
