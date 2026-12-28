import {
  NVIDIA_URL,
  DEFAULT_NVIDIA_MODEL,
  PROVIDER_TIMEOUT_MS,
} from "./prompt.js";
import { callOpenAiCompatible } from "./http.js";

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

export { callNvidia, askNvidia };
