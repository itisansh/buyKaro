import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { createApp } from "../src/app.js";
import { Order } from "../src/models/order.model.js";
import { Product } from "../src/models/product.model.js";
import { User } from "../src/models/user.model.js";
import {
  getRazorpayWebhookSecret,
  verifyRazorpayWebhookSignature,
} from "../src/services/razorpay.service.js";
import {
  computeOrderSnapshot,
  commitPaidOrder,
  subtractPurchasedFromCart,
} from "../src/services/order.service.js";

test("getRazorpayWebhookSecret reuses RAZORPAY_KEY_SECRET without requiring a separate env var", () => {
  const prevKeySecret = process.env.RAZORPAY_KEY_SECRET;
  const prevWebhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  try {
    process.env.RAZORPAY_KEY_SECRET = "  rzp_key_secret_test  ";
    process.env.RAZORPAY_WEBHOOK_SECRET = "should_be_ignored";
    assert.equal(getRazorpayWebhookSecret(), "rzp_key_secret_test");

    process.env.RAZORPAY_KEY_SECRET = "";
    assert.equal(getRazorpayWebhookSecret(), "");
  } finally {
    if (prevKeySecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = prevKeySecret;
    if (prevWebhookSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
    else process.env.RAZORPAY_WEBHOOK_SECRET = prevWebhookSecret;
  }
});

test("verifyRazorpayWebhookSignature validates raw-buffer HMAC-SHA256 safely", () => {
  const secret = "webhook_test_secret";
  const rawBody = Buffer.from(JSON.stringify({ event: "payment.captured", payload: {} }), "utf8");
  const validSig = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");

  assert.equal(verifyRazorpayWebhookSignature(rawBody, validSig, secret), true);
  assert.equal(verifyRazorpayWebhookSignature(Buffer.from('{"event":"tampered"}'), validSig, secret), false);
  assert.equal(verifyRazorpayWebhookSignature(rawBody, validSig, "wrong_secret"), false);
  assert.equal(verifyRazorpayWebhookSignature(rawBody, "not-hex!", secret), false);
  assert.equal(verifyRazorpayWebhookSignature(rawBody, validSig, ""), false);
});

test("computeOrderSnapshot rejects order totals below ₹1 (100 paise)", () => {
  const productMap = new Map([
    [1, { id: 1, name: "Sticker", price: 0.5, stock: 10 }],
  ]);
  const snap = computeOrderSnapshot([{ id: 1, quantity: 1 }], productMap);
  assert.equal(snap.status, 400);
  assert.match(snap.error, /₹1/);
});

test("commitPaidOrder commits reserved pending order exactly once under parallel calls", async () => {
  const originalOrderFindOneAndUpdate = Order.findOneAndUpdate;
  const originalOrderFindOne = Order.findOne;
  const originalProductUpdateOne = Product.updateOne;
  const originalUserUpdateOne = User.updateOne;

  let orderState = {
    _id: "obj_1",
    __v: 0,
    id: 10,
    userId: 2,
    items: [{ id: 1, name: "Wireless Mouse", price: 799, quantity: 2 }],
    total: 1598,
    amountPaise: 159800,
    currency: "INR",
    status: "pending",
    stockReserved: true,
    razorpayOrderId: "order_parallel_1",
    razorpayPaymentId: null,
    paidAt: null,
    failureReason: null,
  };
  let productStockUpdates = 0;
  const userUpdates = [];

  Order.findOneAndUpdate = async (filter, update) => {
    if (
      filter.razorpayOrderId === orderState.razorpayOrderId &&
      filter.status === "pending" &&
      filter.stockReserved === true &&
      orderState.status === "pending" &&
      orderState.stockReserved === true
    ) {
      orderState = { ...orderState, ...update.$set };
      return { ...orderState };
    }
    return null;
  };
  Order.findOne = async (filter) => {
    if (filter.razorpayOrderId === orderState.razorpayOrderId) return { ...orderState };
    return null;
  };
  Product.updateOne = async () => {
    productStockUpdates += 1;
    return { modifiedCount: 1 };
  };
  User.updateOne = async (filter, update) => {
    userUpdates.push({ filter, update });
    return { modifiedCount: 1 };
  };

  try {
    const [r1, r2] = await Promise.all([
      commitPaidOrder({ razorpayOrderId: "order_parallel_1", razorpayPaymentId: "pay_1", userId: 2 }),
      commitPaidOrder({ razorpayOrderId: "order_parallel_1", razorpayPaymentId: "pay_1", userId: 2 }),
    ]);

    const flags = [r1.alreadyPaid, r2.alreadyPaid].sort();
    assert.deepEqual(flags, [false, true]);
    assert.equal(productStockUpdates, 0);
    assert.equal(orderState.status, "paid");
    assert.equal(orderState.stockReserved, false);
    // subtractPurchasedFromCart ran only for the winning commit (1 $inc + 1 $pull).
    assert.equal(userUpdates.length, 2);
  } finally {
    Order.findOneAndUpdate = originalOrderFindOneAndUpdate;
    Order.findOne = originalOrderFindOne;
    Product.updateOne = originalProductUpdateOne;
    User.updateOne = originalUserUpdateOne;
  }
});

test("commitPaidOrder auto-refunds late payment on expired order when stock is sold out", async () => {
  const originalOrderFindOneAndUpdate = Order.findOneAndUpdate;
  const originalOrderFindOne = Order.findOne;
  const originalProductUpdateOne = Product.updateOne;

  let orderState = {
    _id: "obj_2",
    __v: 0,
    id: 11,
    userId: 2,
    items: [{ id: 1, name: "Wireless Mouse", price: 799, quantity: 2 }],
    total: 1598,
    amountPaise: 159800,
    currency: "INR",
    status: "expired",
    stockReserved: false,
    razorpayOrderId: "order_expired_1",
    razorpayPaymentId: null,
    refundId: null,
    paidAt: null,
    failureReason: "Payment session expired.",
  };
  let refundCalls = 0;

  Order.findOneAndUpdate = async (filter, update) => {
    if (filter._id === orderState._id) {
      orderState = { ...orderState, ...update.$set };
      return { ...orderState };
    }
    if (
      filter.razorpayOrderId === orderState.razorpayOrderId &&
      filter.status?.$in?.includes(orderState.status) &&
      filter.stockReserved === false &&
      orderState.stockReserved === false &&
      orderState.razorpayPaymentId === null
    ) {
      orderState = { ...orderState, ...update.$set };
      return { ...orderState };
    }
    return null;
  };
  Order.findOne = async () => ({ ...orderState });
  Product.updateOne = async () => ({ modifiedCount: 0 });

  try {
    const result = await commitPaidOrder({
      razorpayOrderId: "order_expired_1",
      razorpayPaymentId: "pay_late_1",
      refundFn: async (paymentId, amountPaise) => {
        refundCalls += 1;
        assert.equal(paymentId, "pay_late_1");
        assert.equal(amountPaise, 159800);
        return { id: "rfnd_test_123" };
      },
    });

    assert.equal(refundCalls, 1);
    assert.equal(result.stockError, true);
    assert.equal(result.refunded, true);
    assert.equal(orderState.status, "refunded");
    assert.equal(orderState.refundId, "rfnd_test_123");
  } finally {
    Order.findOneAndUpdate = originalOrderFindOneAndUpdate;
    Order.findOne = originalOrderFindOne;
    Product.updateOne = originalProductUpdateOne;
  }
});

test("subtractPurchasedFromCart decrements only purchased quantities without wiping new items", async () => {
  const originalUserUpdateOne = User.updateOne;
  let cart = [
    { id: 1, quantity: 3 },
    { id: 5, quantity: 1 },
  ];

  User.updateOne = async (filter, update) => {
    if (update.$inc && filter["cart.id"] !== undefined) {
      const target = cart.find((i) => i.id === filter["cart.id"]);
      if (target) target.quantity += update.$inc["cart.$.quantity"];
    } else if (update.$pull?.cart?.quantity?.$lte === 0) {
      cart = cart.filter((i) => i.quantity > 0);
    }
    return { modifiedCount: 1 };
  };

  try {
    await subtractPurchasedFromCart(2, [{ id: 1, quantity: 2 }]);
    assert.deepEqual(cart, [
      { id: 1, quantity: 1 },
      { id: 5, quantity: 1 },
    ]);

    await subtractPurchasedFromCart(2, [{ id: 1, quantity: 1 }]);
    assert.deepEqual(cart, [{ id: 5, quantity: 1 }]);
  } finally {
    User.updateOne = originalUserUpdateOne;
  }
});

test("POST /api/orders/razorpay/webhook enforces secret presence and raw HMAC signature", async () => {
  const prevSecret = process.env.RAZORPAY_KEY_SECRET;
  const app = createApp({ sessionSecret: "test-secret" });
  const server = app.listen(0);
  const { port } = server.address();
  const url = `http://127.0.0.1:${port}/api/orders/razorpay/webhook`;

  try {
    // 503 when RAZORPAY_KEY_SECRET is unset
    process.env.RAZORPAY_KEY_SECRET = "";
    const unsetRes = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event: "payment.authorized" }),
    });
    assert.equal(unsetRes.status, 503);

    // 400 on bad signature
    process.env.RAZORPAY_KEY_SECRET = "test_rzp_secret";
    const bodyStr = JSON.stringify({ event: "payment.authorized" });
    const badRes = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-razorpay-signature": "0".repeat(64),
      },
      body: bodyStr,
    });
    assert.equal(badRes.status, 400);

    // 200 ignored on valid signature with unrelated event
    const validSig = crypto.createHmac("sha256", "test_rzp_secret").update(bodyStr).digest("hex");
    const okRes = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-razorpay-signature": validSig,
      },
      body: bodyStr,
    });
    assert.equal(okRes.status, 200);
    assert.deepEqual(await okRes.json(), { ok: true, ignored: true });
  } finally {
    if (prevSecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
    else process.env.RAZORPAY_KEY_SECRET = prevSecret;
    await new Promise((resolve) => server.close(resolve));
  }
});
