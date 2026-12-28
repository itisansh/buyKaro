import { AUTO_PROVIDER_TIMEOUT_MS, OPENROUTER_TIMEOUT_MS } from "./prompt.js";
import { askGemini } from "./gemini.js";
import { askNvidia } from "./nvidia.js";
import { askOpenRouter } from "./openrouter.js";

function hasGeminiKey() {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

function hasNvidiaKey() {
  return Boolean(process.env.NVIDIA_API_KEY?.trim());
}

function hasOpenRouterKey() {
  return Boolean(process.env.OPENROUTER_API_KEY?.trim() && process.env.OPENROUTER_MODEL?.trim());
}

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
  { provider = "auto", catalogNames = [], fetchImpl = fetch, timeoutMs } = {},
) {
  const directOptions = {
    catalogNames,
    fetchImpl,
    timeoutMs: timeoutMs ?? OPENROUTER_TIMEOUT_MS,
  };

  if (provider === "gemini") {
    const reply = await askGemini(message, safeHistory, matchedProducts, directOptions);
    return { reply, provider: reply ? "gemini" : null, attempted: ["gemini"] };
  }

  if (provider === "nvidia") {
    const reply = await askNvidia(message, safeHistory, matchedProducts, directOptions);
    return { reply, provider: reply ? "nvidia" : null, attempted: ["nvidia"] };
  }

  if (provider === "openrouter") {
    const reply = await askOpenRouter(message, safeHistory, matchedProducts, directOptions);
    return { reply, provider: reply ? "openrouter" : null, attempted: ["openrouter"] };
  }

  // Auto mode order: Gemini (primary) -> NVIDIA (fallback) -> OpenRouter (backup).
  const autoOptions = {
    catalogNames,
    fetchImpl,
    timeoutMs: timeoutMs ?? AUTO_PROVIDER_TIMEOUT_MS,
  };
  const attempted = [];

  if (hasGeminiKey()) {
    attempted.push("gemini");
    const reply = await askGemini(message, safeHistory, matchedProducts, autoOptions);
    if (reply) return { reply, provider: "gemini", attempted };
  }

  if (hasNvidiaKey()) {
    attempted.push("nvidia");
    const reply = await askNvidia(message, safeHistory, matchedProducts, autoOptions);
    if (reply) return { reply, provider: "nvidia", attempted };
  }

  if (hasOpenRouterKey()) {
    attempted.push("openrouter");
    const reply = await askOpenRouter(message, safeHistory, matchedProducts, autoOptions);
    if (reply) return { reply, provider: "openrouter", attempted };
  }

  return { reply: null, provider: null, attempted };
}

export { getAvailableProviders, askAI };
