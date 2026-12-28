import { Product } from "../models/product.model.js";
import { Order } from "../models/order.model.js";
import { User } from "../models/user.model.js";
import { getNextId } from "../models/counter.model.js";
import { refundRazorpayPayment } from "./razorpay.service.js";
import {
  RESERVATION_TTL_MS,
  reserveStockForItems,
  releaseStockForItems,
  releaseExpiredReservations,
  releaseUserPendingReservations,
} from "./stock.service.js";

function roundCurrency(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function stripMongoFields(doc) {
  const plain = doc?.toObject ? doc.toObject() : { ...doc };
  delete plain._id;
  delete plain.__v;
  return plain;
}

async function buildCartView(userCart) {
  if (!Array.isArray(userCart) || !userCart.length) return [];

  const ids = [...new Set(userCart.map((item) => item.id))];
  const products = await Product.find({ id: { $in: ids } }, { _id: 0, __v: 0 }).lean();
  const productMap = new Map(products.map((product) => [product.id, product]));

  return userCart.map((item) => {
    const product = productMap.get(item.id);
    if (!product) {
      return {
        id: item.id,
        name: "Unavailable product",
        price: 0,
        quantity: item.quantity,
        stock: 0,
        available: false,
      };
    }

    return { ...product, quantity: item.quantity, available: true };
  });
}

function computeOrderSnapshot(cart, productMap) {
  if (!Array.isArray(cart) || !cart.length) {
    return { status: 400, error: "Your cart is empty." };
  }

  for (const item of cart) {
    const product = productMap.get(item.id);
    if (!product) {
      return {
        status: 409,
        error: `${item.name || "An item"} is no longer available. Please remove it from your cart.`,
      };
    }
    if (!Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > product.stock) {
      return {
        status: 409,
        error: `${product.name} is no longer available in that quantity. Please update your cart.`,
      };
    }
  }

  const items = cart.map((item) => {
    const product = productMap.get(item.id);
    return { id: product.id, name: product.name, price: product.price, quantity: item.quantity };
  });

  const total = roundCurrency(items.reduce((sum, item) => sum + item.price * item.quantity, 0));
  const amountPaise = Math.round(total * 100);

  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
    return { status: 400, error: "Order total must be greater than zero." };
  }
  if (amountPaise < 100) {
    return { status: 400, error: "Order total must be at least ₹1." };
  }

  return { items, total, amountPaise };
}

async function validateCartAndSnapshot(userCart) {
  if (!Array.isArray(userCart) || !userCart.length) {
    return { status: 400, error: "Your cart is empty." };
  }
  const ids = [...new Set(userCart.map((item) => item.id))];
  const products = await Product.find({ id: { $in: ids } }, { _id: 0, __v: 0 }).lean();
  const productMap = new Map(products.map((product) => [product.id, product]));
  return computeOrderSnapshot(userCart, productMap);
}

async function subtractPurchasedFromCart(userId, purchasedItems) {
  for (const item of purchasedItems) {
    await User.updateOne(
      { id: userId, "cart.id": item.id },
      { $inc: { "cart.$.quantity": -item.quantity } },
    );
  }
  await User.updateOne({ id: userId }, { $pull: { cart: { quantity: { $lte: 0 } } } });
}

async function createPendingOrderRecord(
  userId,
  items,
  total,
  amountPaise,
  razorpayOrderId,
  { stockReserved = true, idempotencyKey = null } = {},
) {
  const id = await getNextId("order");
  const orderDoc = await Order.create({
    id,
    userId,
    items,
    total,
    amountPaise,
    currency: "INR",
    status: "pending",
    stockReserved,
    expiresAt: new Date(Date.now() + RESERVATION_TTL_MS),
    idempotencyKey,
    razorpayOrderId,
    razorpayPaymentId: null,
    refundId: null,
    createdAt: new Date().toISOString(),
    paidAt: null,
    failureReason: null,
  });

  return stripMongoFields(orderDoc);
}

async function commitPaidOrder({
  razorpayOrderId,
  razorpayPaymentId,
  userId = null,
  expectedAmountPaise = null,
  refundFn = refundRazorpayPayment,
}) {
  const baseQuery = userId !== null ? { razorpayOrderId, userId } : { razorpayOrderId };

  const claimQuery = { ...baseQuery, status: "pending", stockReserved: true };
  if (expectedAmountPaise !== null) claimQuery.amountPaise = expectedAmountPaise;

  const claimed = await Order.findOneAndUpdate(
    claimQuery,
    {
      $set: {
        status: "paid",
        stockReserved: false,
        razorpayPaymentId,
        paidAt: new Date().toISOString(),
        failureReason: null,
      },
    },
    { returnDocument: "after" },
  );

  if (claimed) {
    await subtractPurchasedFromCart(claimed.userId, claimed.items);
    return { alreadyPaid: false, order: stripMongoFields(claimed) };
  }

  const existing = await Order.findOne(baseQuery);
  if (!existing) return { notFound: true, message: "Payment order not found." };

  if (expectedAmountPaise !== null && existing.amountPaise !== expectedAmountPaise) {
    return { conflict: true, message: "Payment amount does not match order total." };
  }

  if (existing.status === "paid") {
    if (existing.razorpayPaymentId === razorpayPaymentId) {
      return { alreadyPaid: true, order: stripMongoFields(existing) };
    }
    return { conflict: true, message: "This order has already been paid." };
  }

  if (existing.status === "refunded") {
    return {
      stockError: true,
      refunded: true,
      message: existing.failureReason || "Payment was refunded because stock ran out.",
      order: stripMongoFields(existing),
    };
  }

  const lateClaim = await Order.findOneAndUpdate(
    {
      ...baseQuery,
      status: { $in: ["pending", "expired", "failed"] },
      stockReserved: false,
      razorpayPaymentId: null,
    },
    { $set: { razorpayPaymentId } },
    { returnDocument: "after" },
  );

  if (!lateClaim) {
    const refreshed = await Order.findOne(baseQuery);
    if (refreshed?.status === "paid" && refreshed.razorpayPaymentId === razorpayPaymentId) {
      return { alreadyPaid: true, order: stripMongoFields(refreshed) };
    }
    return { conflict: true, message: "Order is currently being processed. Please check your Orders page." };
  }

  const reservation = await reserveStockForItems(lateClaim.items);
  if (reservation.ok) {
    const finalized = await Order.findOneAndUpdate(
      { _id: lateClaim._id, razorpayPaymentId },
      {
        $set: {
          status: "paid",
          stockReserved: false,
          paidAt: new Date().toISOString(),
          failureReason: null,
        },
      },
      { returnDocument: "after" },
    );
    await subtractPurchasedFromCart(finalized.userId, finalized.items);
    return { alreadyPaid: false, order: stripMongoFields(finalized) };
  }

  let refundId = null;
  try {
    const refund = await refundFn(razorpayPaymentId, lateClaim.amountPaise, {
      orderId: String(lateClaim.id),
      reason: "out_of_stock_after_expiry",
    });
    refundId = refund?.id || "initiated";
  } catch (err) {
    console.error("Automatic Razorpay refund failed:", err?.error?.description || err?.message || err);
  }

  const failedStatus = refundId ? "refunded" : "failed";
  const reason = refundId
    ? `${reservation.failedItem.name} sold out after checkout expired. Refund (${refundId}) initiated.`
    : `${reservation.failedItem.name} sold out after checkout expired. Please contact support with Payment ID ${razorpayPaymentId} for a refund.`;

  const updated = await Order.findOneAndUpdate(
    { _id: lateClaim._id },
    { $set: { status: failedStatus, refundId, failureReason: reason } },
    { returnDocument: "after" },
  );

  return {
    stockError: true,
    refunded: Boolean(refundId),
    message: reason,
    order: stripMongoFields(updated),
  };
}

export {
  RESERVATION_TTL_MS,
  reserveStockForItems,
  releaseStockForItems,
  releaseExpiredReservations,
  releaseUserPendingReservations,
  subtractPurchasedFromCart,
  roundCurrency,
  buildCartView,
  computeOrderSnapshot,
  validateCartAndSnapshot,
  createPendingOrderRecord,
  commitPaidOrder,
};
