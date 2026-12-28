import {
  GEMINI_BASE_URL,
  DEFAULT_GEMINI_MODEL,
  PROVIDER_TIMEOUT_MS,
  GEMINI_MAX_OUTPUT_TOKENS,
} from "./prompt.js";
import { cleanAiReply } from "./guardrails.js";
import { buildSystemContent, postJsonWithTimeout } from "./http.js";

// Gemini expects roles "user" and "model", starting and ending with "user".
function buildGeminiMessages(safeHistory, message) {
  const contents = [];

  for (const item of safeHistory) {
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
    last.parts.push({ text: message });
  } else {
    contents.push({ role: "user", parts: [{ text: message }] });
  }

  return contents;
}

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
  const cleanModel = model.replace(/^models\//, "");
  const url = `${GEMINI_BASE_URL}/${encodeURIComponent(cleanModel)}:generateContent`;

  const result = await postJsonWithTimeout(
    url,
    {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    {
      systemInstruction: {
        parts: [{ text: systemContent }],
      },
      contents: buildGeminiMessages(safeHistory, message),
      generationConfig: {
        maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS,
        thinkingConfig: {
          thinkingLevel: "MINIMAL",
        },
      },
    },
    { fetchImpl, timeoutMs, label: "Gemini" },
  );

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

export { callGemini, askGemini };
