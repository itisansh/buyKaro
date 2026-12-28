import {
  SYSTEM_PROMPT,
  NVIDIA_URL,
  DEFAULT_NVIDIA_MODEL,
  OPENROUTER_TIMEOUT_MS,
} from "./prompt.js";
import { cleanAiReply } from "./guardrails.js";

async function askNvidia(
  message,
  safeHistory,
  matchedProducts,
  { catalogNames = [], fetchImpl = fetch, timeoutMs = OPENROUTER_TIMEOUT_MS } = {},
) {
  const apiKey = process.env.NVIDIA_API_KEY?.trim();
  const model = process.env.NVIDIA_MODEL?.trim() || DEFAULT_NVIDIA_MODEL;
  if (!apiKey) {
    console.warn("NVIDIA skipped: NVIDIA_API_KEY is missing.");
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

    const response = await fetchImpl(NVIDIA_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        max_tokens: 260,
        chat_template_kwargs: {
          enable_thinking: false,
        },
        messages: [
          { role: "system", content: systemContent },
          ...safeHistory,
          { role: "user", content: message },
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      console.error("NVIDIA API error:", response.status, errText.slice(0, 250));
      return null;
    }

    const data = await response.json();
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      console.error("NVIDIA returned empty content (finish_reason:", data?.choices?.[0]?.finish_reason, ")");
      return null;
    }

    const cleaned = cleanAiReply(content, matchedProducts, message, catalogNames);
    if (!cleaned) {
      console.warn("NVIDIA reply rejected by guardrail:", content.slice(0, 200));
    }
    return cleaned;
  } catch (err) {
    console.error("NVIDIA request failed:", err?.name === "AbortError" ? "timeout" : err?.message);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export { askNvidia };
