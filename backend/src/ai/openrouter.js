import { OPENROUTER_URL, PROVIDER_TIMEOUT_MS } from "./prompt.js";
import { callOpenAiCompatible } from "./http.js";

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

export { callOpenRouter, askOpenRouter };
