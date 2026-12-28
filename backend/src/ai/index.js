import {
  SYSTEM_PROMPT,
  MAX_MESSAGE_LENGTH,
  DEFAULT_PROVIDER_ORDER,
  PROVIDER_IDS,
} from "./prompt.js";
import {
  extractPriceBudget,
  extractBudgetNumbers,
  isExplicitStockQuery,
  normalizeToken,
  tokenizeQuery,
  getSmallTalkReply,
  findRelevantProducts,
  buildFallbackReply,
} from "./search.js";
import { sanitizeHistory, cleanAiReply } from "./guardrails.js";
import { clearReplyCache } from "./cache.js";
import { askGemini } from "./gemini.js";
import { askNvidia } from "./nvidia.js";
import { askOpenRouter } from "./openrouter.js";
import { getAvailableProviders, askAI } from "./providers.js";

export {
  SYSTEM_PROMPT,
  MAX_MESSAGE_LENGTH,
  DEFAULT_PROVIDER_ORDER,
  PROVIDER_IDS,
  extractPriceBudget,
  extractBudgetNumbers,
  isExplicitStockQuery,
  normalizeToken,
  tokenizeQuery,
  getSmallTalkReply,
  findRelevantProducts,
  buildFallbackReply,
  sanitizeHistory,
  cleanAiReply,
  clearReplyCache,
  askGemini,
  askNvidia,
  askOpenRouter,
  getAvailableProviders,
  askAI,
};
