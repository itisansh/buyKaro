import { Product } from "../models/product.model.js";
import {
  sanitizeHistory,
  getSmallTalkReply,
  findRelevantProducts,
  buildFallbackReply,
  getAvailableProviders,
  askAI,
} from "../ai/index.js";

const CATALOG_NAMES_TTL_MS = 60 * 1000;
let cachedCatalogNames = [];
let cachedCatalogNamesExpiresAt = 0;

async function getCatalogNames() {
  const now = Date.now();
  if (now < cachedCatalogNamesExpiresAt) return cachedCatalogNames;
  const names = await Product.distinct("name");
  cachedCatalogNames = Array.isArray(names) ? names.filter((n) => typeof n === "string") : [];
  cachedCatalogNamesExpiresAt = now + CATALOG_NAMES_TTL_MS;
  return cachedCatalogNames;
}

function handleGetModels(_req, res) {
  res.set("Cache-Control", "no-store");
  return res.json({
    ok: true,
    defaultProvider: "auto",
    models: getAvailableProviders(),
  });
}

async function handleChat(req, res) {
  const { message, history, provider } = req.validated.body;

  // Skip DB and LLM calls entirely for pure small talk (0 tokens).
  const smallTalkReply = getSmallTalkReply(message);
  if (smallTalkReply) {
    return res.json({
      ok: true,
      reply: smallTalkReply,
      products: [],
      source: "fallback",
      provider: "fallback",
      requestedProvider: provider,
    });
  }

  const safeHistory = sanitizeHistory(history);
  const [matchedProducts, catalogNames] = await Promise.all([
    findRelevantProducts(message),
    getCatalogNames(),
  ]);
  const aiResult = await askAI(message, safeHistory, matchedProducts, {
    provider,
    catalogNames,
  });
  const reply = aiResult.reply || await buildFallbackReply(matchedProducts, undefined, message);

  return res.json({
    ok: true,
    reply,
    products: matchedProducts,
    source: aiResult.reply ? "ai" : "fallback",
    provider: aiResult.reply ? aiResult.provider : "fallback",
    requestedProvider: provider,
  });
}

export { handleGetModels, handleChat };
