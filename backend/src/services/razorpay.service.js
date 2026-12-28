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

export { getRazorpayConfig, createRazorpayOrder, verifyRazorpaySignature };
