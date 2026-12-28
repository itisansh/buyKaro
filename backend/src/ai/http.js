import {
  SYSTEM_PROMPT,
  OPENAI_MAX_OUTPUT_TOKENS,
  PROVIDER_TIMEOUT_MS,
} from "./prompt.js";
import { cleanAiReply } from "./guardrails.js";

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

async function postJsonWithTimeout(url, headers, body, { fetchImpl = fetch, timeoutMs = PROVIDER_TIMEOUT_MS, label = "AI" } = {}) {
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
      return { ok: false, statusCode: response.status };
    }

    const data = await response.json();
    return { ok: true, data };
  } catch (err) {
    console.error(`${label} request failed:`, err?.name === "AbortError" ? "timeout" : err?.message);
    return { ok: false, statusCode: 0 };
  } finally {
    clearTimeout(timer);
  }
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
      temperature: 0.2,
      max_tokens: OPENAI_MAX_OUTPUT_TOKENS,
      ...extraBody,
      messages: [
        { role: "system", content: systemContent },
        ...safeHistory,
        { role: "user", content: message },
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

export {
  formatProductContext,
  buildSystemContent,
  postJsonWithTimeout,
  callOpenAiCompatible,
};
