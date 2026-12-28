import {
  MAX_MESSAGE_LENGTH,
  checkRateLimit,
  sanitizeHistory,
  findRelevantProducts,
  buildFallbackReply,
  askOpenRouter,
} from "../services/chat.service.js";

async function handleChat(req, res) {
  const clientKey = req.session?.userId ? `user:${req.session.userId}` : `ip:${req.ip || "unknown"}`;
  if (!checkRateLimit(clientKey)) {
    return res.status(429).json({
      ok: false,
      message: "Too many messages. Please wait a moment and try again.",
    });
  }

  if (typeof req.body?.message !== "string") {
    return res.status(400).json({
      ok: false,
      message: "Enter a message to ask the shopping assistant.",
    });
  }

  const message = req.body.message.trim();
  if (!message || message.length > MAX_MESSAGE_LENGTH) {
    return res.status(400).json({
      ok: false,
      message: `Enter a message between 1 and ${MAX_MESSAGE_LENGTH} characters.`,
    });
  }

  const safeHistory = sanitizeHistory(req.body?.history);
  const matchedProducts = await findRelevantProducts(message);
  const aiReply = await askOpenRouter(message, safeHistory, matchedProducts);
  const reply = aiReply || await buildFallbackReply(matchedProducts);

  return res.json({ ok: true, reply, products: matchedProducts });
}

export { handleChat };
