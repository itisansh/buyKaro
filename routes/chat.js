import express from "express";
import { products } from "../data/products.js";

const router = express.Router();

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const OPENROUTER_TIMEOUT_MS = 8000;
const MAX_MESSAGE_LENGTH = 500;
const MAX_HISTORY_ITEMS = 6;
const MAX_MATCHED_PRODUCTS = 5;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 20;

const SYSTEM_PROMPT =
  "You are the shopping assistant for buyKaro. Help users find products and answer questions about product names, prices, categories, and stock. Use only the product data supplied by the backend in this request. Never invent a product, price, discount, offer, delivery detail, or stock status. If no supplied product matches, clearly say you could not find it and suggest a category or search term. Keep replies short, friendly, and in the same language style as the user where possible. Mention exact product names and prices from the supplied data. For unrelated questions, politely return the conversation to shopping help.";

const STOP_WORDS = new Set([
  "a", "an", "and", "any", "are", "about", "above", "affordable", "available",
  "below", "best", "between", "budget", "buy", "can", "cheap", "cost", "do",
  "expensive", "find", "for", "from", "get", "give", "good", "have", "hello",
  "help", "hey", "hi", "how", "in", "inr", "is", "it", "item", "items", "less",
  "list", "looking", "max", "me", "min", "more", "much", "need", "of", "on",
  "or", "over", "please", "price", "prices", "product", "products", "range",
  "recommend", "rs", "rupee", "rupees", "search", "show", "some", "starting",
  "stock", "suggest", "tell", "than", "the", "this", "to", "under", "upto",
  "want", "what", "which", "with", "within", "you", "your",
]);

// Simple in-memory sliding-window rate limiter per session user or IP.
const requestBuckets = new Map();

function checkRateLimit(key) {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;

  if (requestBuckets.size > 500) {
    for (const [bucketKey, timestamps] of requestBuckets) {
      const recent = timestamps.filter(ts => ts > windowStart);
      if (recent.length) requestBuckets.set(bucketKey, recent);
      else requestBuckets.delete(bucketKey);
    }
  }

  const timestamps = (requestBuckets.get(key) || []).filter(ts => ts > windowStart);
  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    requestBuckets.set(key, timestamps);
    return false;
  }

  timestamps.push(now);
  requestBuckets.set(key, timestamps);
  return true;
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

function parsePriceValue(raw) {
  const num = Number(String(raw).replace(/,/g, ""));
  return Number.isFinite(num) && num >= 0 ? num : null;
}

function extractPriceBudget(text) {
  let minPrice = null;
  let maxPrice = null;

  const betweenMatch = text.match(
    /(?:between\s+)?(?:₹|rs\.?\s*|inr\s*)?(\d[\d,]*(?:\.\d+)?)\s*(?:and|to|-)\s*(?:₹|rs\.?\s*|inr\s*)?(\d[\d,]*(?:\.\d+)?)/i,
  );
  if (betweenMatch) {
    const low = parsePriceValue(betweenMatch[1]);
    const high = parsePriceValue(betweenMatch[2]);
    if (low !== null && high !== null) {
      return { minPrice: Math.min(low, high), maxPrice: Math.max(low, high) };
    }
  }

  const maxMatch = text.match(
    /(?:under|below|less than|within|up\s?to|max|budget(?:\s+of)?)\s*(?:₹|rs\.?\s*|inr\s*)?(\d[\d,]*(?:\.\d+)?)/i,
  );
  if (maxMatch) maxPrice = parsePriceValue(maxMatch[1]);

  const minMatch = text.match(
    /(?:above|over|more than|at least|min|starting from)\s*(?:₹|rs\.?\s*|inr\s*)?(\d[\d,]*(?:\.\d+)?)/i,
  );
  if (minMatch) minPrice = parsePriceValue(minMatch[1]);

  return { minPrice, maxPrice };
}

function normalizeToken(word) {
  if (word.length > 4 && word.endsWith("es")) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s")) return word.slice(0, -1);
  return word;
}

function tokenizeQuery(text) {
  const cleaned = text
    .toLowerCase()
    .replace(/₹|\b\d[\d,]*(?:\.\d+)?\b/g, " ")
    .replace(/[^a-z0-9\s-]/g, " ");
  return [...new Set(cleaned.split(/\s+/).filter(word => word.length >= 2 && !STOP_WORDS.has(word)))];
}

function findRelevantProducts(message) {
  const { minPrice, maxPrice } = extractPriceBudget(message);
  const hasBudget = minPrice !== null || maxPrice !== null;
  const tokens = tokenizeQuery(message);

  if (!tokens.length && !hasBudget) return [];

  const withinBudget = product =>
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
      if (nameWords.includes(normalized)) score += 5;
      else if (nameLower.includes(token)) score += 2;
      else if (categoryLower.includes(token)) score += 2;
    }

    if (hasBudget && !withinBudget(product)) continue;
    if (tokens.length && score === 0) continue;

    scored.push({ product, score });
  }

  scored.sort((a, b) => {
    const stockDiff = (b.product.stock > 0 ? 1 : 0) - (a.product.stock > 0 ? 1 : 0);
    if (stockDiff !== 0) return stockDiff;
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

function buildFallbackReply(matchedProducts) {
  if (!matchedProducts.length) {
    const categories = [...new Set(products.map(p => p.category))].slice(0, 5);
    const hint = categories.length
      ? ` Try a category like ${categories.join(", ")} or search by product name or budget (for example, "under 1000").`
      : " Try searching by product name or price budget.";
    return `I couldn't find any matching products right now.${hint}`;
  }

  const lines = matchedProducts.map(
    p => `• ${p.name} — ₹${p.price} (${p.stock > 0 ? `${p.stock} in stock` : "out of stock"})`,
  );
  return `Here are the matching products from buyKaro:\n${lines.join("\n")}`;
}

async function askOpenRouter(message, safeHistory, matchedProducts) {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  const model = process.env.OPENROUTER_MODEL?.trim();
  if (!apiKey || !model) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OPENROUTER_TIMEOUT_MS);

  try {
    const suppliedProducts = matchedProducts.map(({ id, name, price, category, stock }) => ({
      id,
      name,
      price,
      category,
      stock,
      inStock: stock > 0,
    }));

    const response = await fetch(OPENROUTER_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": `http://localhost:${process.env.PORT || 3000}`,
        "X-Title": "buyKaro",
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 220,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "system",
            content: `Supplied buyKaro products for this request (JSON only, ${suppliedProducts.length} items):\n${JSON.stringify(suppliedProducts)}`,
          },
          ...safeHistory,
          { role: "user", content: message },
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) return null;
    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) return null;
    return content.trim().slice(0, 1200);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

router.post("/", async (req, res) => {
  const clientKey = req.session?.userId ? `user:${req.session.userId}` : `ip:${req.ip || "unknown"}`;
  if (!checkRateLimit(clientKey)) {
    return res.status(429).json({ ok: false, message: "Too many messages. Please wait a moment and try again." });
  }

  if (typeof req.body?.message !== "string") {
    return res.status(400).json({ ok: false, message: "Enter a message to ask the shopping assistant." });
  }

  const message = req.body.message.trim();
  if (!message || message.length > MAX_MESSAGE_LENGTH) {
    return res.status(400).json({
      ok: false,
      message: `Enter a message between 1 and ${MAX_MESSAGE_LENGTH} characters.`,
    });
  }

  const safeHistory = sanitizeHistory(req.body?.history);
  const matchedProducts = findRelevantProducts(message);
  const aiReply = await askOpenRouter(message, safeHistory, matchedProducts);
  const reply = aiReply || buildFallbackReply(matchedProducts);

  res.json({ ok: true, reply, products: matchedProducts });
});

export default router;
