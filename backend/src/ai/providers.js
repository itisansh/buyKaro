import {
  DEFAULT_PROVIDER_ORDER,
  AUTO_PROVIDER_TIMEOUT_MS,
  PROVIDER_TIMEOUT_MS,
} from "./prompt.js";
import { isExplicitStockQuery } from "./search.js";
import { buildCacheKey, getCachedReply, setCachedReply } from "./cache.js";
import { callGemini } from "./gemini.js";
import { callNvidia } from "./nvidia.js";
import { callOpenRouter } from "./openrouter.js";

function hasGeminiKey() {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

function hasNvidiaKey() {
  return Boolean(process.env.NVIDIA_API_KEY?.trim());
}

function hasOpenRouterKey() {
  return Boolean(process.env.OPENROUTER_API_KEY?.trim() && process.env.OPENROUTER_MODEL?.trim());
}

const PROVIDER_MAP = {
  gemini: { isConfigured: hasGeminiKey, call: callGemini },
  nvidia: { isConfigured: hasNvidiaKey, call: callNvidia },
  openrouter: { isConfigured: hasOpenRouterKey, call: callOpenRouter },
};

function getAvailableProviders() {
  const geminiReady = hasGeminiKey();
  const nvidiaReady = hasNvidiaKey();
  const openrouterReady = hasOpenRouterKey();

  return [
    {
      id: "auto",
      label: "Auto",
      description: "Gemini → Nemotron → OpenRouter",
      configured: geminiReady || nvidiaReady || openrouterReady,
    },
    {
      id: "gemini",
      label: "Gemini Flash-Lite",
      description: "Primary",
      configured: geminiReady,
    },
    {
      id: "nvidia",
      label: "Nemotron Lightning",
      description: "Fallback",
      configured: nvidiaReady,
    },
    {
      id: "openrouter",
      label: "OpenRouter",
      description: "Backup",
      configured: openrouterReady,
    },
  ];
}

async function askAI(
  message,
  safeHistory,
  matchedProducts,
  {
    provider = "auto",
    catalogNames = [],
    fetchImpl = fetch,
    timeoutMs,
    useCache = fetchImpl === fetch,
  } = {},
) {
  const canCache =
    useCache &&
    Array.isArray(safeHistory) &&
    safeHistory.length === 0 &&
    !isExplicitStockQuery(message);
  const cacheKey = canCache ? buildCacheKey(provider, message, matchedProducts) : null;

  if (cacheKey) {
    const cached = getCachedReply(cacheKey);
    if (cached) {
      return {
        reply: cached.reply,
        provider: cached.provider,
        attempted: [],
        reason: "cache",
      };
    }
  }

  const direct = PROVIDER_MAP[provider];
  if (direct) {
    const result = await direct.call(message, safeHistory, matchedProducts, {
      catalogNames,
      fetchImpl,
      timeoutMs: timeoutMs ?? PROVIDER_TIMEOUT_MS,
    });
    if (result.reply && cacheKey) setCachedReply(cacheKey, result.reply, provider);
    return {
      reply: result.reply,
      provider: result.reply ? provider : null,
      attempted: [provider],
      reason: result.status,
    };
  }

  // Auto mode order follows DEFAULT_PROVIDER_ORDER.
  const autoOptions = {
    catalogNames,
    fetchImpl,
    timeoutMs: timeoutMs ?? AUTO_PROVIDER_TIMEOUT_MS,
  };
  const attempted = [];
  let lastReason = "unconfigured";

  for (const id of DEFAULT_PROVIDER_ORDER) {
    const entry = PROVIDER_MAP[id];
    if (!entry?.isConfigured()) continue;

    attempted.push(id);
    const result = await entry.call(message, safeHistory, matchedProducts, autoOptions);

    if (result.reply) {
      if (cacheKey) setCachedReply(cacheKey, result.reply, id);
      return { reply: result.reply, provider: id, attempted, reason: "ok" };
    }

    // Do NOT waste tokens calling another LLM when HTTP 200 content only failed guardrails.
    if (result.status === "guardrail") {
      return { reply: null, provider: null, attempted, reason: "guardrail" };
    }

    lastReason = result.status;
  }

  return { reply: null, provider: null, attempted, reason: lastReason };
}

export { getAvailableProviders, askAI };
