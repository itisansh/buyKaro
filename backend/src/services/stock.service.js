import { Product } from "../models/product.model.js";
import { Order } from "../models/order.model.js";
import { invalidateCatalogCache } from "../ai/catalog.js";
import { clearReplyCache } from "../ai/llm.js";

const RESERVATION_TTL_MS = 15 * 60 * 1000;

async function reserveStockForItems(items) {
  const reserved = [];
  for (const item of items) {
    const validQty = Number.isSafeInteger(item.quantity) && item.quantity >= 1;
    const res = validQty
      ? await Product.updateOne(
          { id: item.id, stock: { $gte: item.quantity } },
          { $inc: { stock: -item.quantity, __v: 1 } },
        )
      : { modifiedCount: 0 };

    if (res.modifiedCount !== 1) {
      await releaseStockForItems(reserved);
      return {
        ok: false,
        failedItem: item,
        message: `${item.name} is no longer available in that quantity. Please update your cart.`,
      };
    }
    reserved.push({ id: item.id, quantity: item.quantity });
  }
  if (reserved.length > 0) {
    invalidateCatalogCache();
    clearReplyCache();
  }
  return { ok: true, reserved };
}

async function releaseStockForItems(items) {
  if (!items?.length) return;
  for (const item of items) {
    await Product.updateOne(
      { id: item.id },
      { $inc: { stock: item.quantity, __v: 1 } },
    ).catch((err) => console.error("Stock release failed for product", item.id, err));
  }
  invalidateCatalogCache();
  clearReplyCache();
}

async function releaseExpiredReservations(limit = 20) {
  const now = new Date();
  for (let i = 0; i < limit; i++) {
    const expired = await Order.findOneAndUpdate(
      { status: "pending", stockReserved: true, expiresAt: { $lte: now } },
      {
        $set: {
          status: "expired",
          stockReserved: false,
          failureReason: "Payment session expired.",
        },
      },
      { returnDocument: "before" },
    );
    if (!expired) break;
    await releaseStockForItems(expired.items);
  }
}

async function releaseUserPendingReservations(userId) {
  while (true) {
    const prev = await Order.findOneAndUpdate(
      { userId, status: "pending", stockReserved: true },
      {
        $set: {
          status: "expired",
          stockReserved: false,
          failureReason: "Superseded by a newer checkout attempt.",
        },
      },
      { returnDocument: "before" },
    );
    if (!prev) break;
    await releaseStockForItems(prev.items);
  }
}

export {
  RESERVATION_TTL_MS,
  reserveStockForItems,
  releaseStockForItems,
  releaseExpiredReservations,
  releaseUserPendingReservations,
};
