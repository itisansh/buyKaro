import mongoose from "mongoose";
import { consumePersistentQuota } from "../models/rate-limit.model.js";
import { getChatDailyCap } from "../config/env.js";
import {
  SYSTEM_PROMPT,
  OPENROUTER_URL,
  NVIDIA_URL,
  GEMINI_BASE_URL,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_NVIDIA_MODEL,
  DEFAULT_PROVIDER_ORDER,
  PROVIDER_TIMEOUT_MS,
  AUTO_PROVIDER_TIMEOUT_MS,
  LLM_TEMPERATURE,
  GEMINI_MAX_OUTPUT_TOKENS,
  OPENAI_MAX_OUTPUT_TOKENS,
  RESPONSE_CACHE_TTL_MS,
  RESPONSE_CACHE_MAX_SIZE,
} from "./prompt.js";
import { isExplicitStockQuery } from "./catalog.js";
import { cleanAiReply } from "./guardrails.js";

const DAY_MS = 24 * 60 * 60 * 1000;

// --- Context & delimiter helpers ---

function formatProductContext(matchedProducts) {
  return matchedProducts
    .map(({ name, price, category, stock }) => {
      const stockText = Number(stock) > 0 ? `stock: ${stock}` : "OUT OF STOCK";
      return `${name} | \u20b9${price} | ${category} | ${stockText}`;
    })
    .join("\n");
}

function buildSystemContent(matchedProducts) {
  const count = matchedProducts.length;
  const list = count ? formatProductContext(matchedProducts) : "";
  return `${SYSTEM_PROMPT}\n\n<matched_products count="${count}">\n${list}\n</matched_products>`;
}

function buildUserContent(message) {
  return `<user_message>${message}</user_message>`;
}

// Gemini expects roles "user" and "model", starting and ending with "user".
function buildGeminiMessages(safeHistory, message) {
  const contents = [];
  const wrappedMessage = buildUserContent(message);

  for (const item of safeHistory || []) {
    const role = item.role === "assistant" ? "model" : "user";
    if (contents.length === 0 && role === "model") continue;

    const last = contents[contents.length - 1];
    if (last && last.role === role) {
      last.parts.push({ text: item.content });
    } else {
      contents.push({ role, parts: [{ text: item.content }] });
    }
  }

  const last = contents[contents.length - 1];
  if (last && last.role === "user") {
    last.parts.push({ text: wrappedMessage });
  } else {
    contents.push({ role: "user", parts: [{ text: wrappedMessage }] });
  }

  return contents;
}

// --- Response cache (short TTL, skips multi-turn & stock queries) ---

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

// --- Daily LLM quota (charged only right before an external HTTP call) ---

let memDailyKey = "";
let memDailyCount = 0;

function todayUtcKey() {
  return `chat:daily:${new Date().toISOString().slice(0, 10)}`;
}

async function consumeLlmDailyQuota() {
  const cap = getChatDailyCap();
  const key = todayUtcKey();

  if (mongoose.connection.readyState === 1) {
    return consumePersistentQuota(key, cap, DAY_MS * 2);
  }

  if (memDailyKey !== key) {
    memDailyKey = key;
    memDailyCount = 0;
  }
  memDailyCount += 1;
  return memDailyCount <= cap;
}

// --- Shared HTTP helper ---

async function postJsonWithTimeout(
  url,
  headers,
  body,
  { fetchImpl = fetch, timeoutMs = PROVIDER_TIMEOUT_MS, label = "AI" } = {},
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      console.error(`${label} API error:`, response.status, errText.slice(0, 250));
      return { ok: false, statusCode: response.status, errorText: errText };
    }

    const data = await response.json();
    return { ok: true, data };
  } catch (err) {
    console.error(`${label} request failed:`, err?.name === "AbortError" ? "timeout" : err?.message);
    return { ok: false, statusCode: 0, errorText: "" };
  } finally {
    clearTimeout(timer);
  }
}

// --- Provider callers ---

async function callGemini(
  message,
  safeHistory,
  matchedProducts,
  { catalogNames = [], fetchImpl = fetch, timeoutMs = PROVIDER_TIMEOUT_MS } = {},
) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  if (!apiKey) {
    console.warn("Gemini skipped: GEMINI_API_KEY is missing.");
    return { reply: null, status: "error" };
  }

  const systemContent = buildSystemContent(matchedProducts);
  const contents = buildGeminiMessages(safeHistory, message);
  const cleanModel = model.replace(/^models\//, "");
  const url = `${GEMINI_BASE_URL}/${encodeURIComponent(cleanModel)}:generateContent`;
  const headers = {
    "Content-Type": "application/json",
    "x-goog-api-key": apiKey,
  };
  const buildBody = (thinkingConfig) => ({
    systemInstruction: {
      parts: [{ text: systemContent }],
    },
    contents,
    generationConfig: {
      temperature: LLM_TEMPERATURE,
      maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS,
      thinkingConfig,
    },
  });

  let result = await postJsonWithTimeout(
    url,
    headers,
    buildBody({ thinkingBudget: 0 }),
    { fetchImpl, timeoutMs, label: "Gemini" },
  );

  // Some Gemini models reject thinkingBudget and only accept thinkingLevel.
  if (
    !result.ok &&
    result.statusCode === 400 &&
    /thinking|thinkingBudget/i.test(result.errorText || "")
  ) {
    result = await postJsonWithTimeout(
      url,
      headers,
      buildBody({ thinkingLevel: "MINIMAL" }),
      { fetchImpl, timeoutMs, label: "Gemini" },
    );
  }

  if (!result.ok) return { reply: null, status: "error" };

  const parts = result.data?.candidates?.[0]?.content?.parts || [];
  let content = "";
  for (const part of parts) {
    if (part?.thought) continue;
    if (typeof part?.text === "string") content += part.text;
  }

  content = content.trim();
  if (!content) {
    const reason =
      result.data?.candidates?.[0]?.finishReason ||
      result.data?.promptFeedback?.blockReason;
    console.error("Gemini returned empty content (reason:", reason, ")");
    return { reply: null, status: "error" };
  }

  const cleaned = cleanAiReply(content, matchedProducts, message, catalogNames);
  if (!cleaned) {
    console.warn("Gemini reply rejected by guardrail:", content.slice(0, 200));
    return { reply: null, status: "guardrail" };
  }

  return { reply: cleaned, status: "ok" };
}

async function askGemini(message, safeHistory, matchedProducts, options) {
  const result = await callGemini(message, safeHistory, matchedProducts, options);
  return result.reply;
}

async function callOpenAiCompatible({
  url,
  apiKey,
  model,
  headers = {},
  extraBody = {},
  message,
  safeHistory,
  matchedProducts,
  catalogNames = [],
  fetchImpl = fetch,
  timeoutMs = PROVIDER_TIMEOUT_MS,
  label = "AI",
}) {
  const systemContent = buildSystemContent(matchedProducts);
  const result = await postJsonWithTimeout(
    url,
    {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      ...headers,
    },
    {
      model,
      temperature: LLM_TEMPERATURE,
      max_tokens: OPENAI_MAX_OUTPUT_TOKENS,
      ...extraBody,
      messages: [
        { role: "system", content: systemContent },
        ...(safeHistory || []),
        { role: "user", content: buildUserContent(message) },
      ],
    },
    { fetchImpl, timeoutMs, label },
  );

  if (!result.ok) return { reply: null, status: "error" };

  const content = result.data?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    console.error(`${label} returned empty content (finish_reason:`, result.data?.choices?.[0]?.finish_reason, ")");
    return { reply: null, status: "error" };
  }

  const cleaned = cleanAiReply(content, matchedProducts, message, catalogNames);
  if (!cleaned) {
    console.warn(`${label} reply rejected by guardrail:`, content.slice(0, 200));
    return { reply: null, status: "guardrail" };
  }

  return { reply: cleaned, status: "ok" };
}

async function callNvidia(
  message,
  safeHistory,
  matchedProducts,
  { catalogNames = [], fetchImpl = fetch, timeoutMs = PROVIDER_TIMEOUT_MS } = {},
) {
  const apiKey = process.env.NVIDIA_API_KEY?.trim();
  const model = process.env.NVIDIA_MODEL?.trim() || DEFAULT_NVIDIA_MODEL;
  if (!apiKey) {
    console.warn("NVIDIA skipped: NVIDIA_API_KEY is missing.");
    return { reply: null, status: "error" };
  }

  return callOpenAiCompatible({
    url: NVIDIA_URL,
    apiKey,
    model,
    extraBody: {
      chat_template_kwargs: {
        enable_thinking: false,
      },
    },
    message,
    safeHistory,
    matchedProducts,
    catalogNames,
    fetchImpl,
    timeoutMs,
    label: "NVIDIA",
  });
}

async function askNvidia(message, safeHistory, matchedProducts, options) {
  const result = await callNvidia(message, safeHistory, matchedProducts, options);
  return result.reply;
}

async function callOpenRouter(
  message,
  safeHistory,
  matchedProducts,
  { catalogNames = [], fetchImpl = fetch, timeoutMs = PROVIDER_TIMEOUT_MS } = {},
) {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  const model = process.env.OPENROUTER_MODEL?.trim();
  if (!apiKey || !model) {
    console.warn("OpenRouter skipped: OPENROUTER_API_KEY or OPENROUTER_MODEL is missing.");
    return { reply: null, status: "error" };
  }

  const referer = process.env.APP_URL?.trim() || `http://localhost:${process.env.PORT || 3000}`;

  return callOpenAiCompatible({
    url: OPENROUTER_URL,
    apiKey,
    model,
    headers: {
      "HTTP-Referer": referer,
      "X-Title": "buyKaro",
    },
    message,
    safeHistory,
    matchedProducts,
    catalogNames,
    fetchImpl,
    timeoutMs,
    label: "OpenRouter",
  });
}

async function askOpenRouter(message, safeHistory, matchedProducts, options) {
  const result = await callOpenRouter(message, safeHistory, matchedProducts, options);
  return result.reply;
}

// --- Provider registry & waterfall orchestrator ---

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
    checkQuota = fetchImpl === fetch,
  } = {},
) {
  const historyList = Array.isArray(safeHistory) ? safeHistory : [];
  const canCache =
    useCache &&
    historyList.length === 0 &&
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
    // Only consume daily quota when an external HTTP request will actually be made.
    if (direct.isConfigured() && checkQuota) {
      const allowed = await consumeLlmDailyQuota();
      if (!allowed) {
        return { reply: null, provider: null, attempted: [], reason: "quota_exceeded" };
      }
    }

    const result = await direct.call(message, historyList, matchedProducts, {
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
  const configuredIds = DEFAULT_PROVIDER_ORDER.filter((id) => PROVIDER_MAP[id]?.isConfigured());
  if (configuredIds.length === 0) {
    return { reply: null, provider: null, attempted: [], reason: "unconfigured" };
  }

  // Charge daily quota once per askAI invocation, not once per fallback provider.
  if (checkQuota) {
    const allowed = await consumeLlmDailyQuota();
    if (!allowed) {
      return { reply: null, provider: null, attempted: [], reason: "quota_exceeded" };
    }
  }

  const autoOptions = {
    catalogNames,
    fetchImpl,
    timeoutMs: timeoutMs ?? AUTO_PROVIDER_TIMEOUT_MS,
  };
  const attempted = [];
  let lastReason = "unconfigured";

  for (const id of configuredIds) {
    attempted.push(id);
    const result = await PROVIDER_MAP[id].call(message, historyList, matchedProducts, autoOptions);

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

export {
  buildSystemContent,
  buildUserContent,
  getAvailableProviders,
  clearReplyCache,
  consumeLlmDailyQuota,
  callGemini,
  callNvidia,
  callOpenRouter,
  askGemini,
  askNvidia,
  askOpenRouter,
  askAI,
};
