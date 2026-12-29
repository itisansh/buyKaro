import {
  MAX_HISTORY_MESSAGES,
  MAX_HISTORY_ITEM_LENGTH,
} from "./prompt.js";
import { findRelevantProducts, buildFallbackReply } from "./catalog.js";
import {
  detectPromptInjection,
  buildInjectionReply,
  getSmallTalkReply,
  sanitizeHistory,
} from "./guardrails.js";
import { askAI } from "./llm.js";

async function generateChatReply({
  message,
  session,
  provider = "auto",
  fetchImpl = fetch,
  useCache,
  checkQuota,
}) {
  // 1. Small talk fast-path (0ms, 0 DB, 0 LLM).
  // Do not push pure small-talk turns into session.chatHistory.
  const smallTalkReply = getSmallTalkReply(message);
  if (smallTalkReply) {
    return {
      ok: true,
      reply: smallTalkReply,
      products: [],
      source: "fallback",
      provider: "fallback",
      requestedProvider: provider,
    };
  }

  // 2. In-memory catalog search + follow-up context resolution (<1ms).
  const chatContext = session?.chatContext || {};
  const { matchedProducts, catalogNames, categories } = await findRelevantProducts(
    message,
    chatContext,
  );

  // 3. Pre-LLM injection / persona-hijack fast-path (0ms, 0 LLM).
  // Do not mutate session.chatHistory or session.chatContext on injection attempts.
  if (detectPromptInjection(message)) {
    return {
      ok: true,
      reply: buildInjectionReply(matchedProducts),
      products: matchedProducts,
      source: "guardrail",
      provider: "fallback",
      requestedProvider: provider,
    };
  }

  // 4. Server-side history retrieval (immune to forged client history).
  const safeHistory = sanitizeHistory(
    Array.isArray(session?.chatHistory)
      ? session.chatHistory.slice(-MAX_HISTORY_MESSAGES)
      : [],
  );

  // 5. External LLM call with waterfall, cache, and lazy daily quota check.
  const aiResult = await askAI(message, safeHistory, matchedProducts, {
    provider,
    catalogNames,
    fetchImpl,
    useCache,
    checkQuota,
  });

  if (aiResult.reason === "quota_exceeded") {
    return { quotaExceeded: true };
  }

  // 6. Synchronous deterministic fallback reply.
  const reply = aiResult.reply || buildFallbackReply(matchedProducts, categories, message);

  // 7. Update server-side session state.
  if (session) {
    const history = Array.isArray(session.chatHistory) ? session.chatHistory : [];
    history.push(
      { role: "user", content: message.slice(0, MAX_HISTORY_ITEM_LENGTH) },
      { role: "assistant", content: reply.slice(0, MAX_HISTORY_ITEM_LENGTH) },
    );
    session.chatHistory = history.slice(-MAX_HISTORY_MESSAGES);

    if (matchedProducts.length > 0) {
      session.chatContext = {
        lastProductIds: matchedProducts.map((p) => p.id),
        lastCategory: matchedProducts[0].category,
      };
    }
  }

  return {
    ok: true,
    reply,
    products: matchedProducts,
    source: aiResult.reply ? "ai" : "fallback",
    provider: aiResult.reply ? aiResult.provider : "fallback",
    requestedProvider: provider,
  };
}

export { generateChatReply };
