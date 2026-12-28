import { Product } from "../models/product.model.js";
import {
  sanitizeHistory,
  findRelevantProducts,
  buildFallbackReply,
  askOpenRouter,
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

async function handleChat(req, res) {
  const { message, history } = req.validated.body;
  const safeHistory = sanitizeHistory(history);
  const [matchedProducts, catalogNames] = await Promise.all([
    findRelevantProducts(message),
    getCatalogNames(),
  ]);
  const aiReply = await askOpenRouter(message, safeHistory, matchedProducts, { catalogNames });
  const reply = aiReply || await buildFallbackReply(matchedProducts, undefined, message);

  return res.json({ ok: true, reply, products: matchedProducts, source: aiReply ? "ai" : "fallback" });
}

export { handleChat };
