import crypto from "node:crypto";
import Razorpay from "razorpay";

let cachedClient = null;
let cachedClientKey = null;

function getRazorpayConfig() {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) return null;
  return { keyId, keySecret };
}

function getRazorpayClient() {
  const config = getRazorpayConfig();
  if (!config) {
    throw new Error("Razorpay keys are not configured.");
  }

  const cacheKey = `${config.keyId}:${config.keySecret}`;
  if (!cachedClient || cachedClientKey !== cacheKey) {
    cachedClient = new Razorpay({
      key_id: config.keyId,
      key_secret: config.keySecret,
    });
    cachedClientKey = cacheKey;
  }

  return cachedClient;
}

async function createRazorpayOrder(amountPaise, receipt) {
  const razorpay = getRazorpayClient();
  return razorpay.orders.create({
    amount: amountPaise,
    currency: "INR",
    receipt,
  });
}

function verifyRazorpaySignature(razorpayOrderId, razorpayPaymentId, signature, secret) {
  if (
    typeof razorpayOrderId !== "string" ||
    typeof razorpayPaymentId !== "string" ||
    typeof signature !== "string" ||
    typeof secret !== "string" ||
    !secret
  ) {
    return false;
  }

  const orderId = razorpayOrderId.trim();
  const paymentId = razorpayPaymentId.trim();
  const trimmedSignature = signature.trim();
  if (!orderId || !paymentId || !trimmedSignature) return false;
  if (!/^[a-f0-9]{64}$/i.test(trimmedSignature)) return false;

  const expectedHex = crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");

  const expectedBuf = Buffer.from(expectedHex.toLowerCase(), "hex");
  const receivedBuf = Buffer.from(trimmedSignature.toLowerCase(), "hex");
  if (expectedBuf.length !== receivedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

// Reuses RAZORPAY_KEY_SECRET intentionally so no extra env var is required.
// When enabling webhooks in Razorpay Dashboard, set the webhook secret to the same value.
function getRazorpayWebhookSecret() {
  return process.env.RAZORPAY_KEY_SECRET?.trim() || "";
}

function verifyRazorpayWebhookSignature(rawBody, signature, secret) {
  if (
    (!Buffer.isBuffer(rawBody) && typeof rawBody !== "string") ||
    typeof signature !== "string" ||
    typeof secret !== "string" ||
    !secret
  ) {
    return false;
  }
  const trimmedSig = signature.trim();
  if (!/^[a-f0-9]{64}$/i.test(trimmedSig)) return false;

  const expectedHex = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex");

  const expectedBuf = Buffer.from(expectedHex.toLowerCase(), "hex");
  const receivedBuf = Buffer.from(trimmedSig.toLowerCase(), "hex");
  if (expectedBuf.length !== receivedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

async function refundRazorpayPayment(paymentId, amountPaise, notes = {}) {
  const razorpay = getRazorpayClient();
  return razorpay.payments.refund(paymentId, {
    amount: amountPaise,
    speed: "normal",
    notes,
  });
}

export {
  getRazorpayConfig,
  getRazorpayWebhookSecret,
  createRazorpayOrder,
  verifyRazorpaySignature,
  verifyRazorpayWebhookSignature,
  refundRazorpayPayment,
};
