import { Product } from "../models/product.model.js";
import {
  MAX_MATCHED_PRODUCTS,
  STOP_WORDS,
  CATEGORY_SYNONYMS,
  CATALOG_CACHE_TTL_MS,
} from "./prompt.js";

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

const EMPTY_SNAPSHOT = { products: [], catalogNames: [], categories: [] };
let cachedSnapshot = EMPTY_SNAPSHOT;
let cachedSnapshotExpiresAt = 0;

function toCleanProduct(product) {
  return {
    id: product.id,
    name: String(product.name ?? ""),
    price: product.price,
    category: String(product.category ?? ""),
    stock: product.stock,
    image: product.image,
  };
}

async function getCatalogSnapshot() {
  const now = Date.now();
  if (now < cachedSnapshotExpiresAt) return cachedSnapshot;

  try {
    const rawProducts = await Product.find(
      {},
      { _id: 0, id: 1, name: 1, price: 1, category: 1, stock: 1, image: 1 },
    )
      .sort({ stock: -1, id: 1 })
      .lean();

    const products = Array.isArray(rawProducts)
      ? rawProducts.filter(Boolean).map(toCleanProduct)
      : [];
    const catalogNames = products.map((p) => p.name).filter(Boolean);
    const categories = [...new Set(products.map((p) => p.category).filter(Boolean))];

    cachedSnapshot = { products, catalogNames, categories };
    cachedSnapshotExpiresAt = now + CATALOG_CACHE_TTL_MS;
    return cachedSnapshot;
  } catch (err) {
    console.error("Failed to load product catalog snapshot:", err?.message || err);
    return cachedSnapshot;
  }
}

function invalidateCatalogCache() {
  cachedSnapshot = EMPTY_SNAPSHOT;
  cachedSnapshotExpiresAt = 0;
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
  const str = String(text ?? "");
  let minPrice = null;
  let maxPrice = null;

  const hasBudgetCue = BUDGET_CUE_RE.test(str);
  for (const match of str.matchAll(RANGE_BUDGET_RE)) {
    const hasRangeKeyword = Boolean(match[1]);
    const hasCurrency = Boolean(match[2] || match[4] || match[6]);
    const low = parsePriceValue(match[3]);
    const high = parsePriceValue(match[5]);
    if (low !== null && high !== null && (hasRangeKeyword || hasCurrency || hasBudgetCue)) {
      return { minPrice: Math.min(low, high), maxPrice: Math.max(low, high) };
    }
  }

  const maxMatch = str.match(MAX_BUDGET_RE);
  if (maxMatch) maxPrice = parsePriceValue(maxMatch[1]);

  // Hinglish budgets: "3000 ke andar", "500 tak", "1000 se kam".
  const hindiMaxMatch = str.match(HINDI_MAX_BUDGET_RE);
  if (maxPrice === null && hindiMaxMatch) maxPrice = parsePriceValue(hindiMaxMatch[1]);

  const minMatch = str.match(MIN_BUDGET_RE);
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

function matchesPriceAndStock(product, minPrice, maxPrice, explicitStock) {
  const priceNum = Number(product.price);
  if (minPrice !== null && !(priceNum >= minPrice)) return false;
  if (maxPrice !== null && !(priceNum <= maxPrice)) return false;
  if (!explicitStock && !(Number(product.stock) > 0)) return false;
  return true;
}

async function findRelevantProducts(message, chatContext = {}) {
  const text = String(message ?? "");
  const { minPrice, maxPrice } = extractPriceBudget(text);
  const hasBudget = minPrice !== null || maxPrice !== null;
  const tokens = tokenizeQuery(text);
  const browseIntent = BROWSE_INTENT_RE.test(text);
  const explicitStock = isExplicitStockQuery(text);

  const { products, catalogNames, categories } = await getCatalogSnapshot();

  const isFollowUpTokens =
    tokens.length > 0 &&
    tokens.every((t) =>
      /^(cheaper|lower|same|its|this|that|these|those|them|one|ones|first|second|third|another|other|else|instead)$/.test(
        t,
      ),
    );
  const cheaperFollowUp = /\b(cheaper|lower|less expensive|budget)\b/i.test(text);

  // Follow-up context resolution when no new product/category token or browse intent is present.
  if ((tokens.length === 0 || isFollowUpTokens) && !browseIntent) {
    if ((hasBudget || cheaperFollowUp) && chatContext?.lastCategory) {
      const targetCategory = String(chatContext.lastCategory).trim().toLowerCase();
      const filtered = products
        .filter(
          (product) =>
            product.category.toLowerCase() === targetCategory &&
            matchesPriceAndStock(product, minPrice, maxPrice, explicitStock),
        )
        .sort((a, b) => {
          const stockDiff = (Number(b.stock) > 0 ? 1 : 0) - (Number(a.stock) > 0 ? 1 : 0);
          if (stockDiff !== 0) return stockDiff;
          if (Number(a.price) !== Number(b.price)) return Number(a.price) - Number(b.price);
          return Number(a.id) - Number(b.id);
        })
        .slice(0, MAX_MATCHED_PRODUCTS)
        .map(toCleanProduct);

      return { matchedProducts: filtered, catalogNames, categories, usedContext: true };
    }

    if (Array.isArray(chatContext?.lastProductIds) && chatContext.lastProductIds.length > 0) {
      const byId = new Map(products.map((p) => [String(p.id), p]));
      const matched = [];
      const seenIds = new Set();

      // Intentionally ignore stock > 0 so OOS follow-ups ("Is it in stock?") still resolve.
      for (const rawId of chatContext.lastProductIds) {
        const key = String(rawId);
        if (seenIds.has(key)) continue;
        const found = byId.get(key);
        if (found) {
          seenIds.add(key);
          matched.push(toCleanProduct(found));
        }
        if (matched.length >= MAX_MATCHED_PRODUCTS) break;
      }

      if (matched.length > 0) {
        return { matchedProducts: matched, catalogNames, categories, usedContext: true };
      }
    }

    if (!hasBudget) {
      return { matchedProducts: [], catalogNames, categories, usedContext: false };
    }
  }

  const scored = [];
  for (const product of products) {
    if (!matchesPriceAndStock(product, minPrice, maxPrice, explicitStock)) continue;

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

  const cheapestIntent = /\b(cheapest|lowest price|minimum price)\b/i.test(text);
  results.sort((a, b) => {
    const stockDiff = (Number(b.product.stock) > 0 ? 1 : 0) - (Number(a.product.stock) > 0 ? 1 : 0);
    if (stockDiff !== 0) return stockDiff;
    if (cheapestIntent && a.score === b.score) return Number(a.product.price) - Number(b.product.price);
    if (b.score !== a.score) return b.score - a.score;
    if (Number(a.product.price) !== Number(b.product.price)) return Number(a.product.price) - Number(b.product.price);
    return Number(a.product.id) - Number(b.product.id);
  });

  const matchedProducts = results.slice(0, MAX_MATCHED_PRODUCTS).map(({ product }) => toCleanProduct(product));
  return { matchedProducts, catalogNames, categories, usedContext: false };
}

function buildFallbackReply(matchedProducts = [], categories = [], _userMessage = "") {
  if (!Array.isArray(matchedProducts) || matchedProducts.length === 0) {
    const list = Array.isArray(categories) ? categories : [];
    const topCategories = [...new Set(list.filter(Boolean))].slice(0, 5);
    const hint = topCategories.length
      ? ` Try a category like ${topCategories.join(", ")} or drop a product name or budget (for example, "under 1000").`
      : " Try searching by product name or price budget.";
    return `Couldn't find any matching products right now.${hint}`;
  }

  const [first] = matchedProducts;
  if (matchedProducts.length === 1) {
    const stockNum = Number(first.stock);
    const stockNote = stockNum > 0 ? `(${stockNum} in stock)` : "(currently out of stock)";
    return `Got **${first.name}** at \u20b9${first.price} ${stockNote}. Card's right below if you want to check it out!`;
  }

  const outOfStockCount = matchedProducts.filter((p) => Number(p.stock) <= 0).length;
  if (outOfStockCount === matchedProducts.length) {
    return `Found **${first.name}** at \u20b9${first.price} and ${matchedProducts.length - 1} more (currently out of stock) \u2014 take a look below!`;
  }
  if (outOfStockCount > 0) {
    return `Found **${first.name}** at \u20b9${first.price} and ${matchedProducts.length - 1} more (${outOfStockCount} out of stock) \u2014 check them out below!`;
  }
  return `Found **${first.name}** at \u20b9${first.price} and ${matchedProducts.length - 1} more \u2014 check them out below!`;
}

export {
  getCatalogSnapshot,
  invalidateCatalogCache,
  extractPriceBudget,
  extractBudgetNumbers,
  isExplicitStockQuery,
  normalizeToken,
  tokenizeQuery,
  findRelevantProducts,
  buildFallbackReply,
};
