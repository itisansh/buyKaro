import { Product } from "../models/product.model.js";
import { MAX_MATCHED_PRODUCTS, STOP_WORDS, CATEGORY_SYNONYMS } from "./prompt.js";

function parsePriceValue(raw) {
  const num = Number(String(raw).replace(/,/g, ""));
  return Number.isFinite(num) && num >= 0 ? num : null;
}

function extractPriceBudget(text) {
  let minPrice = null;
  let maxPrice = null;

  const hasBudgetCue = /\b(budget|price|range|cost|priced|around)\b/i.test(text);
  const rangePattern =
    /(?:(between|from)\s+)?(₹|rs\.?\s*|inr\s*)?(\d[\d,]*(?:\.\d+)?)\s*(?:and|to|-)\s*(₹|rs\.?\s*|inr\s*)?(\d[\d,]*(?:\.\d+)?)(?:\s*(₹|rs\.?|inr))?/gi;
  for (const match of text.matchAll(rangePattern)) {
    const hasRangeKeyword = Boolean(match[1]);
    const hasCurrency = Boolean(match[2] || match[4] || match[6]);
    const low = parsePriceValue(match[3]);
    const high = parsePriceValue(match[5]);
    if (low !== null && high !== null && (hasRangeKeyword || hasCurrency || hasBudgetCue)) {
      return { minPrice: Math.min(low, high), maxPrice: Math.max(low, high) };
    }
  }

  const maxMatch = text.match(
    /(?:under|below|less than|within|up\s?to|max|budget(?:\s+of)?)\s*(?:₹|rs\.?\s*|inr\s*)?(\d[\d,]*(?:\.\d+)?)/i,
  );
  if (maxMatch) maxPrice = parsePriceValue(maxMatch[1]);

  // Hinglish budgets: "3000 ke andar", "500 tak", "1000 se kam".
  const hindiMaxMatch = text.match(/(₹|rs\.?\s*)?(\d[\d,]*(?:\.\d+)?)\s*(ke andar|tak|se kam|se neeche)/i);
  if (maxPrice === null && hindiMaxMatch) maxPrice = parsePriceValue(hindiMaxMatch[2]);

  const minMatch = text.match(
    /(?:above|over|more than|at least|min|starting from)\s*(?:₹|rs\.?\s*|inr\s*)?(\d[\d,]*(?:\.\d+)?)/i,
  );
  if (minMatch) minPrice = parsePriceValue(minMatch[1]);

  return { minPrice, maxPrice };
}

function normalizeToken(word) {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && /(s|x|z|ch|sh)es$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

function tokenizeQuery(text) {
  const cleaned = text
    .toLowerCase()
    .replace(/₹|\b\d[\d,]*(?:\.\d+)?\b/g, " ")
    .replace(/[^a-z0-9\s-]/g, " ");
  return [...new Set(cleaned.split(/\s+/).filter((word) => word.length >= 2 && !STOP_WORDS.has(word)))];
}

async function findRelevantProducts(message) {
  const { minPrice, maxPrice } = extractPriceBudget(message);
  const hasBudget = minPrice !== null || maxPrice !== null;
  const tokens = tokenizeQuery(message);
  const browseIntent = /\b(best|popular|trending|recommend|top|cheapest|lowest|all products|show everything|collection|catalog)\b/i.test(message);

  if (!tokens.length && !hasBudget && !browseIntent) return [];

  const filter = {};
  if (hasBudget) {
    filter.price = {};
    if (minPrice !== null) filter.price.$gte = minPrice;
    if (maxPrice !== null) filter.price.$lte = maxPrice;
  }
  const isStockCheck = /\b(in stock|out of stock|stock|available|availability)\b/i.test(message);
  if (!isStockCheck) filter.stock = { $gt: 0 };

  const products = await Product.find(filter, { _id: 0, __v: 0 })
    .sort({ stock: -1, id: 1 })
    .limit(200)
    .lean();

  const withinBudget = (product) =>
    (minPrice === null || product.price >= minPrice) &&
    (maxPrice === null || product.price <= maxPrice);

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
      else if (nameLower.includes(token)) score += 2;
      else if (categoryLower.includes(token)) score += 2;
    }

    if (hasBudget && !withinBudget(product)) continue;
    scored.push({ product, score });
  }

  const wordMatches = scored.filter((entry) => entry.score > 0);
  const kept = wordMatches.length || !hasBudget
    ? (tokens.length ? wordMatches : [...scored])
    : [...scored];
  scored.length = 0;
  scored.push(...kept);

  const cheapestIntent = /\b(cheapest|lowest price|minimum price)\b/i.test(message);
  scored.sort((a, b) => {
    const stockDiff = (b.product.stock > 0 ? 1 : 0) - (a.product.stock > 0 ? 1 : 0);
    if (stockDiff !== 0) return stockDiff;
    if (cheapestIntent && a.score === b.score) return a.product.price - b.product.price;
    if (b.score !== a.score) return b.score - a.score;
    if (a.product.price !== b.product.price) return a.product.price - b.product.price;
    return a.product.id - b.product.id;
  });

  return scored.slice(0, MAX_MATCHED_PRODUCTS).map(({ product }) => ({
    id: product.id,
    name: product.name,
    price: product.price,
    category: product.category,
    stock: product.stock,
    image: product.image,
  }));
}

async function buildFallbackReply(matchedProducts, categories, userMessage = "") {
  if (!matchedProducts.length) {
    const text = String(userMessage ?? "").trim();

    // Name introductions in English or Hinglish: "my name is Ansh", "mera naam ansh hai/haj"
    const nameMatch = text.match(/^(?:hi|hey|hello|namaste)?[\s,!]*(?:my name is|i am|i'm|mera naam|main)\s+([a-z]{2,24})(?:\s+(?:hai|haj|hoon|hu))?[.!]*$/i);
    if (nameMatch) {
      const name = nameMatch[1].charAt(0).toUpperCase() + nameMatch[1].slice(1).toLowerCase();
      return `Nice to meet you, ${name}! What are you looking for on buyKaro today?`;
    }

    if (/^(hi+|hello+|hey+|hlo+|namaste|hola|good\s+(morning|afternoon|evening)|sup|yo)[.!?\s]*$/i.test(text)) {
      return "Hi! What are you looking for on buyKaro today?";
    }

    if (/\b(how are you|kaise ho|kya haal|how's it going)\b/i.test(text)) {
      return "Doing great! Tell me a product, category, or budget and I'll find it for you.";
    }

    if (/\b(who are you|what are you|kaun ho|your name)\b/i.test(text)) {
      return "I'm the buyKaro Assistant — ask me about products, prices, or live stock!";
    }

    if (/\b(thanks|thank you|thx|shukriya|dhanyawad)\b/i.test(text)) {
      return "You're welcome! Let me know if you want to explore anything else.";
    }

    if (/^(bye|goodbye|see you|alvida|ok bye)[.!?\s]*$/i.test(text)) {
      return "See you soon! Happy shopping on buyKaro.";
    }

    const list = Array.isArray(categories) ? categories : await Product.distinct("category");
    const topCategories = [...new Set(list)].slice(0, 5);
    const hint = topCategories.length
      ? ` Try a category like ${topCategories.join(", ")} or search by product name or budget (for example, "under 1000").`
      : " Try searching by product name or price budget.";
    return `I couldn't find any matching products right now.${hint}`;
  }

  const [first] = matchedProducts;
  if (matchedProducts.length === 1) {
    const stockNote = Number(first.stock) > 0 ? `(${Number(first.stock)} in stock)` : "(currently out of stock)";
    return `Found **${first.name}** at ₹${first.price} ${stockNote}. Tap below to view or add it to your cart!`;
  }
  return `Found **${first.name}** at ₹${first.price} and ${matchedProducts.length - 1} more — check them out below!`;
}

export {
  extractPriceBudget,
  normalizeToken,
  tokenizeQuery,
  findRelevantProducts,
  buildFallbackReply,
};
