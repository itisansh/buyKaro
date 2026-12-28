import mongoose from "mongoose";

const rateLimitSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true, index: { expires: 0 } },
});

const RateLimit = mongoose.model("RateLimit", rateLimitSchema);

async function consumePersistentQuota(key, maxCount, ttlMs) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMs);

  // Reset expired doc if TTL monitor hasn't reaped it yet, then increment atomically.
  await RateLimit.deleteOne({ _id: key, expiresAt: { $lte: now } });

  const doc = await RateLimit.findOneAndUpdate(
    { _id: key },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
    { returnDocument: "after", upsert: true },
  );
  return doc.count <= maxCount;
}

export { RateLimit, consumePersistentQuota };
