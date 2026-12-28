import {
  SYSTEM_PROMPT,
  GEMINI_BASE_URL,
  DEFAULT_GEMINI_MODEL,
  OPENROUTER_TIMEOUT_MS,
} from "./prompt.js";
import { cleanAiReply } from "./guardrails.js";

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

async function askGemini(
  message,
  safeHistory,
  matchedProducts,
  { catalogNames = [], fetchImpl = fetch, timeoutMs = OPENROUTER_TIMEOUT_MS } = {},
) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  if (!apiKey) {
    console.warn("Gemini skipped: GEMINI_API_KEY is missing.");
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const suppliedProducts = matchedProducts.map(({ id, name, price, category, stock }) => ({
      id,
      name,
      price,
      category,
      stock,
      inStock: stock > 0,
    }));

    const systemContent = `${SYSTEM_PROMPT}\n\n<matched_products count="${suppliedProducts.length}">\n${JSON.stringify(suppliedProducts)}\n</matched_products>`;
    const url = `${GEMINI_BASE_URL}/${encodeURIComponent(model)}:generateContent`;

    const response = await fetchImpl(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemContent }],
        },
        contents: buildGeminiMessages(safeHistory, message),
        generationConfig: {
          maxOutputTokens: 260,
          thinkingConfig: {
            thinkingLevel: "MINIMAL",
          },
        },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      console.error("Gemini API error:", response.status, errText.slice(0, 250));
      return null;
    }

    const data = await response.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    let content = "";
    for (const part of parts) {
      if (part?.thought) continue;
      if (typeof part?.text === "string") content += part.text;
    }

    content = content.trim();
    if (!content) {
      console.error("Gemini returned empty content (finishReason:", data?.candidates?.[0]?.finishReason, ")");
      return null;
    }

    const cleaned = cleanAiReply(content, matchedProducts, message, catalogNames);
    if (!cleaned) {
      console.warn("Gemini reply rejected by guardrail:", content.slice(0, 200));
    }
    return cleaned;
  } catch (err) {
    console.error("Gemini request failed:", err?.name === "AbortError" ? "timeout" : err?.message);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export { askGemini };
