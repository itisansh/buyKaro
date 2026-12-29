import { getAvailableProviders } from "../ai/llm.js";
import { generateChatReply } from "../ai/service.js";

function handleGetModels(_req, res) {
  res.set("Cache-Control", "no-store");
  return res.json({
    ok: true,
    defaultProvider: "auto",
    models: getAvailableProviders(),
  });
}

async function handleChat(req, res) {
  const { message, provider } = req.validated.body;
  const result = await generateChatReply({
    message,
    session: req.session,
    provider,
  });

  if (result.quotaExceeded) {
    return res.status(429).json({
      ok: false,
      message: "Daily assistant limit reached. Please try again tomorrow or browse products directly.",
    });
  }

  return res.json(result);
}

export { handleGetModels, handleChat };
