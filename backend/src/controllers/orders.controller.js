import crypto from "node:crypto";
import { Order } from "../models/order.model.js";
import {
  getRazorpayConfig,
  createRazorpayOrder,
  verifyRazorpaySignature,
} from "../services/razorpay.service.js";
import {
  validateCartAndSnapshot,
  createPendingOrderRecord,
  commitPaidOrder,
} from "../services/order.service.js";

function parsePositiveId(rawId) {
  if (typeof rawId !== "string" || !/^\d+$/.test(rawId)) return null;
  const id = Number(rawId);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

// Direct unpaid checkout is intentionally disabled to prevent bypassing Razorpay verification.
function directCheckoutDisabled(req, res) {
  return res.status(400).json({
    ok: false,
    message: "Direct unpaid checkout is disabled. Please complete payment with Razorpay.",
  });
}

async function createRazorpayCheckout(req, res) {
  const snapshot = await validateCartAndSnapshot(req.user.cart);
  if (snapshot.error) {
    return res.status(snapshot.status).json({ ok: false, message: snapshot.error });
  }

  const config = getRazorpayConfig();
  if (!config) {
    return res.status(503).json({
      ok: false,
      message: "Online payments are temporarily unavailable because Razorpay keys are not configured. Your cart is intact.",
    });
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

  const order = await Order.findOne({ razorpayOrderId, userId: req.user.id });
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

  const result = await commitPaidOrder(req.user, order, razorpayPaymentId);
  if (result.conflict || result.stockError) {
    return res.status(409).json({ ok: false, message: result.message });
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

  const order = await Order.findOne({ razorpayOrderId, userId: req.user.id });
  if (!order) {
    return res.status(404).json({ ok: false, message: "Payment order not found." });
  }

  if (order.status === "pending") {
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    order.status = "failed";
    order.failureReason = reason.slice(0, 200) || "Payment was not completed.";
    await order.save();
  }

  return res.json({
    ok: true,
    message: "Payment was not completed. Your cart is still intact.",
  });
}

async function listOrders(req, res) {
  const userOrders = await Order.find({ userId: req.user.id }, { _id: 0, __v: 0 })
    .sort({ id: -1 })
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
  listOrders,
  getOrderById,
};
