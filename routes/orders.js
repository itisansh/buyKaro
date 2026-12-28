import crypto from "node:crypto";
import express from "express";
import Razorpay from "razorpay";
import { orders, orderIdCount, incrementOrderIdCount } from "../data/orders.js";
import { products } from "../data/products.js";
import auth from "../middleware/auth.js";

const router = express.Router();
router.use(auth);

function getRazorpayConfig() {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) return null;
  return { keyId, keySecret };
}

function validateCartAndSnapshot(cart) {
  if (!Array.isArray(cart) || !cart.length) {
    return { status: 400, error: "Your cart is empty." };
  }

  // Validate every item against live product data before creating an order.
  for (const item of cart) {
    const product = products.find(p => p.id === item.id);
    if (!product) {
      return {
        status: 409,
        error: `${item.name} is no longer available. Please remove it from your cart.`,
      };
    }
    if (!Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > product.stock) {
      return {
        status: 409,
        error: `${product.name} is no longer available in that quantity. Please update your cart.`,
      };
    }
  }

  const items = cart.map(item => ({
    ...products.find(p => p.id === item.id),
    quantity: item.quantity,
  }));
  const total = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const amountPaise = Math.round(total * 100);

  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
    return { status: 400, error: "Order total must be greater than zero." };
  }

  return { items, total, amountPaise };
}

function createPendingOrderRecord(userId, items, total, amountPaise, razorpayOrderId) {
  const orderObj = {
    id: orderIdCount,
    userId,
    items,
    total,
    amountPaise,
    currency: "INR",
    status: "pending",
    razorpayOrderId,
    razorpayPaymentId: null,
    createdAt: new Date().toISOString(),
    paidAt: null,
    failureReason: null,
  };
  incrementOrderIdCount();
  orders.push(orderObj);
  return orderObj;
}

function verifyRazorpaySignature(razorpayOrderId, razorpayPaymentId, signature, secret) {
  if (
    typeof razorpayOrderId !== "string" || !razorpayOrderId ||
    typeof razorpayPaymentId !== "string" || !razorpayPaymentId ||
    typeof signature !== "string" || !signature ||
    typeof secret !== "string" || !secret
  ) {
    return false;
  }

  const expectedHex = crypto
    .createHmac("sha256", secret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest("hex");

  const expectedBuf = Buffer.from(expectedHex, "utf8");
  const receivedBuf = Buffer.from(signature, "utf8");
  if (expectedBuf.length !== receivedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

function commitPaidOrder(user, pendingOrder, razorpayPaymentId) {
  if (pendingOrder.status === "paid") {
    if (pendingOrder.razorpayPaymentId === razorpayPaymentId) {
      return { alreadyPaid: true, order: pendingOrder };
    }
    return { conflict: true, message: "This order has already been paid." };
  }

  // Re-check live stock synchronously before mutating any stock or clearing the cart.
  for (const item of pendingOrder.items) {
    const product = products.find(p => p.id === item.id);
    if (!product || !Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > product.stock) {
      pendingOrder.status = "failed";
      pendingOrder.failureReason = `${item.name} is no longer available in that quantity.`;
      return {
        stockError: true,
        message: `${item.name} is no longer available in that quantity. Your cart is intact — please update it.`,
      };
    }
  }

  for (const item of pendingOrder.items) {
    products.find(p => p.id === item.id).stock -= item.quantity;
  }

  pendingOrder.status = "paid";
  pendingOrder.razorpayPaymentId = razorpayPaymentId;
  pendingOrder.paidAt = new Date().toISOString();
  pendingOrder.failureReason = null;
  user.cart.length = 0;

  return { alreadyPaid: false, order: pendingOrder };
}

// Direct unpaid checkout is intentionally disabled to prevent bypassing Razorpay verification.
router.post("/", (req, res) => {
  res.status(400).json({
    ok: false,
    message: "Direct unpaid checkout is disabled. Please complete payment with Razorpay.",
  });
});

router.post("/razorpay/create", async (req, res) => {
  const snapshot = validateCartAndSnapshot(req.user.cart);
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
    const razorpay = new Razorpay({ key_id: config.keyId, key_secret: config.keySecret });
    const razorpayOrder = await razorpay.orders.create({
      amount: snapshot.amountPaise,
      currency: "INR",
      receipt: `buykaro_${orderIdCount}_${Date.now()}`,
    });

    const orderObj = createPendingOrderRecord(
      req.user.id,
      snapshot.items,
      snapshot.total,
      snapshot.amountPaise,
      razorpayOrder.id,
    );

    res.status(201).json({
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
    res.status(502).json({
      ok: false,
      message: "Could not start payment right now. Your cart is intact — please try again.",
    });
  }
});

router.post("/razorpay/verify", (req, res) => {
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};
  if (
    typeof razorpay_order_id !== "string" || !razorpay_order_id.trim() ||
    typeof razorpay_payment_id !== "string" || !razorpay_payment_id.trim() ||
    typeof razorpay_signature !== "string" || !razorpay_signature.trim()
  ) {
    return res.status(400).json({ ok: false, message: "Missing payment verification details." });
  }

  const order = orders.find(
    o => o.razorpayOrderId === razorpay_order_id && o.userId === req.user.id,
  );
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
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
    config.keySecret,
  );
  if (!isValid) {
    return res.status(400).json({
      ok: false,
      message: "Payment verification failed. Your cart is intact and no order was confirmed.",
    });
  }

  const result = commitPaidOrder(req.user, order, razorpay_payment_id);
  if (result.conflict || result.stockError) {
    return res.status(409).json({ ok: false, message: result.message });
  }

  res.json({
    ok: true,
    message: result.alreadyPaid
      ? "Payment already verified."
      : "Payment verified and order placed successfully.",
    orderObj: result.order,
  });
});

router.post("/razorpay/failed", (req, res) => {
  const razorpayOrderId = req.body?.razorpay_order_id;
  if (typeof razorpayOrderId !== "string" || !razorpayOrderId.trim()) {
    return res.status(400).json({ ok: false, message: "Missing Razorpay order ID." });
  }

  const order = orders.find(
    o => o.razorpayOrderId === razorpayOrderId && o.userId === req.user.id,
  );
  if (!order) {
    return res.status(404).json({ ok: false, message: "Payment order not found." });
  }

  if (order.status === "pending") {
    const rawReason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    order.status = "failed";
    order.failureReason = rawReason.slice(0, 200) || "Payment was not completed.";
  }

  res.json({ ok: true, message: "Payment was not completed. Your cart is still intact." });
});

router.get("/", (req, res) => res.json({ ok: true, userOrders: orders.filter(order => order.userId === req.user.id) }));
router.get("/:id", (req, res) => {
  const order = orders.find(order => order.id === Number(req.params.id) && order.userId === req.user.id);
  if (!order) return res.status(404).json({ ok: false, message: "Order not found." });
  res.json({ ok: true, order });
});

export {
  validateCartAndSnapshot,
  createPendingOrderRecord,
  verifyRazorpaySignature,
  commitPaidOrder,
};
export default router;
