import crypto from "node:crypto";
import { Order } from "../models/order.model.js";
import {
  getRazorpayConfig,
  getRazorpayWebhookSecret,
  createRazorpayOrder,
  verifyRazorpaySignature,
  verifyRazorpayWebhookSignature,
} from "../services/razorpay.service.js";
import {
  reserveStockForItems,
  releaseStockForItems,
  releaseExpiredReservations,
  releaseUserPendingReservations,
  validateCartAndSnapshot,
  createPendingOrderRecord,
  commitPaidOrder,
} from "../services/order.service.js";

function parsePositiveId(rawId) {
  if (typeof rawId !== "string" || !/^\d+$/.test(rawId)) return null;
  const id = Number(rawId);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function normalizeIdempotencyKey(req) {
  const raw = req.get("Idempotency-Key") ?? req.body?.idempotencyKey;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 80) return null;
  return trimmed;
}

// Direct unpaid checkout is intentionally disabled to prevent bypassing Razorpay verification.
function directCheckoutDisabled(req, res) {
  return res.status(400).json({
    ok: false,
    message: "Direct unpaid checkout is disabled. Please complete payment with Razorpay.",
  });
}

async function createRazorpayCheckout(req, res) {
  const idempotencyKey = normalizeIdempotencyKey(req);
  await releaseExpiredReservations();

  const config = getRazorpayConfig();
  if (idempotencyKey) {
    const existing = await Order.findOne(
      {
        userId: req.user.id,
        idempotencyKey,
        status: "pending",
        expiresAt: { $gt: new Date() },
      },
      { _id: 0, __v: 0 },
    ).lean();

    if (existing) {
      if (!config) {
        return res.status(503).json({
          ok: false,
          message: "Online payments are temporarily unavailable because Razorpay keys are not configured. Your cart is intact.",
        });
      }
      return res.status(200).json({
        ok: true,
        keyId: config.keyId,
        orderObj: existing,
        razorpayOrder: {
          id: existing.razorpayOrderId,
          amount: existing.amountPaise,
          currency: existing.currency,
        },
      });
    }
  }

  await releaseUserPendingReservations(req.user.id);

  const snapshot = await validateCartAndSnapshot(req.user.cart);
  if (snapshot.error) {
    return res.status(snapshot.status).json({ ok: false, message: snapshot.error });
  }

  if (!config) {
    return res.status(503).json({
      ok: false,
      message: "Online payments are temporarily unavailable because Razorpay keys are not configured. Your cart is intact.",
    });
  }

  const reservation = await reserveStockForItems(snapshot.items);
  if (!reservation.ok) {
    return res.status(409).json({ ok: false, message: reservation.message });
  }

  try {
    const receipt = `buykaro_${req.user.id}_${crypto.randomUUID().slice(0, 8)}`;
    const razorpayOrder = await createRazorpayOrder(snapshot.amountPaise, receipt);
    const orderObj = await createPendingOrderRecord(
      req.user.id,
      snapshot.items,
      snapshot.total,
      snapshot.amountPaise,
      razorpayOrder.id,
      { stockReserved: true, idempotencyKey },
    );

    return res.status(201).json({
      ok: true,
      keyId: config.keyId,
      orderObj,
      razorpayOrder: {
        id: razorpayOrder.id,
        amount: razorpayOrder.amount,
        currency: razorpayOrder.currency,
      },
    });
  } catch (err) {
    await releaseStockForItems(snapshot.items);
    console.error("Razorpay order creation failed:", err?.error?.description || err?.message || err);
    return res.status(502).json({
      ok: false,
      message: "Could not start payment right now. Your cart is intact — please try again.",
    });
  }
}

async function verifyRazorpayPayment(req, res) {
  const razorpayOrderId = typeof req.body?.razorpay_order_id === "string"
    ? req.body.razorpay_order_id.trim()
    : "";
  const razorpayPaymentId = typeof req.body?.razorpay_payment_id === "string"
    ? req.body.razorpay_payment_id.trim()
    : "";
  const razorpaySignature = typeof req.body?.razorpay_signature === "string"
    ? req.body.razorpay_signature.trim()
    : "";

  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    return res.status(400).json({ ok: false, message: "Missing payment verification details." });
  }

  const order = await Order.findOne({ razorpayOrderId, userId: req.user.id }).select("id").lean();
  if (!order) {
    return res.status(404).json({ ok: false, message: "Payment order not found." });
  }

  const config = getRazorpayConfig();
  if (!config) {
    return res.status(503).json({
      ok: false,
      message: "Online payments are temporarily unavailable because Razorpay keys are not configured. Your cart is intact.",
    });
  }

  const isValid = verifyRazorpaySignature(
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
    config.keySecret,
  );
  if (!isValid) {
    return res.status(400).json({
      ok: false,
      message: "Payment verification failed. Your cart is intact and no order was confirmed.",
    });
  }

  const result = await commitPaidOrder({
    razorpayOrderId,
    razorpayPaymentId,
    userId: req.user.id,
  });
  if (result.notFound) {
    return res.status(404).json({ ok: false, message: result.message });
  }
  if (result.conflict || result.stockError) {
    return res.status(409).json({ ok: false, message: result.message, refunded: Boolean(result.refunded) });
  }

  return res.json({
    ok: true,
    message: result.alreadyPaid
      ? "Payment already verified."
      : "Payment verified and order placed successfully.",
    orderObj: result.order,
  });
}

async function markRazorpayFailed(req, res) {
  const razorpayOrderId = typeof req.body?.razorpay_order_id === "string"
    ? req.body.razorpay_order_id.trim()
    : "";
  if (!razorpayOrderId) {
    return res.status(400).json({ ok: false, message: "Missing Razorpay order ID." });
  }

  const rawReason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
  const failureReason = rawReason.slice(0, 200) || "Payment was not completed.";

  const prev = await Order.findOneAndUpdate(
    { razorpayOrderId, userId: req.user.id, status: "pending" },
    { $set: { status: "failed", stockReserved: false, failureReason } },
    { returnDocument: "before" },
  );

  if (prev) {
    if (prev.stockReserved) {
      await releaseStockForItems(prev.items);
    }
    return res.json({
      ok: true,
      message: "Payment was not completed. Your cart is still intact.",
    });
  }

  const exists = await Order.exists({ razorpayOrderId, userId: req.user.id });
  if (!exists) {
    return res.status(404).json({ ok: false, message: "Payment order not found." });
  }

  return res.json({
    ok: true,
    message: "Payment was not completed. Your cart is still intact.",
  });
}

async function handleRazorpayWebhook(req, res) {
  const secret = getRazorpayWebhookSecret();
  if (!secret) {
    return res.status(503).json({ ok: false, message: "Webhook secret not configured." });
  }

  const signature = req.get("x-razorpay-signature") || "";
  if (!verifyRazorpayWebhookSignature(req.body, signature, secret)) {
    return res.status(400).json({ ok: false, message: "Invalid webhook signature." });
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.isBuffer(req.body) ? req.body.toString("utf8") : String(req.body));
  } catch {
    return res.status(400).json({ ok: false, message: "Invalid webhook payload." });
  }

  const event = payload?.event;
  if (event !== "payment.captured" && event !== "order.paid") {
    return res.json({ ok: true, ignored: true });
  }

  const payment = payload?.payload?.payment?.entity;
  const orderEntity = payload?.payload?.order?.entity;
  const razorpayOrderId = payment?.order_id || orderEntity?.id;
  const razorpayPaymentId = payment?.id;
  const amountPaise = Number.isSafeInteger(payment?.amount) ? payment.amount : null;

  if (!razorpayOrderId || !razorpayPaymentId) {
    return res.json({ ok: true, ignored: true });
  }

  await commitPaidOrder({
    razorpayOrderId,
    razorpayPaymentId,
    expectedAmountPaise: amountPaise,
  });

  return res.json({ ok: true });
}

async function listOrders(req, res) {
  const rawLimit = Number(req.query?.limit);
  const limit = Number.isSafeInteger(rawLimit) && rawLimit >= 1 && rawLimit <= 50 ? rawLimit : 50;

  const userOrders = await Order.find({ userId: req.user.id }, { _id: 0, __v: 0 })
    .sort({ id: -1 })
    .limit(limit)
    .lean();
  return res.json({ ok: true, userOrders });
}

async function getOrderById(req, res) {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    return res.status(404).json({ ok: false, message: "Order not found." });
  }

  const order = await Order.findOne({ id, userId: req.user.id }, { _id: 0, __v: 0 }).lean();
  if (!order) {
    return res.status(404).json({ ok: false, message: "Order not found." });
  }

  return res.json({ ok: true, order });
}

export {
  directCheckoutDisabled,
  createRazorpayCheckout,
  verifyRazorpayPayment,
  markRazorpayFailed,
  handleRazorpayWebhook,
  listOrders,
  getOrderById,
};
