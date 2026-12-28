import { Product } from "../models/product.model.js";
import { Order } from "../models/order.model.js";
import { getNextId } from "../models/counter.model.js";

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

  const ids = [...new Set(userCart.map(item => item.id))];
  const products = await Product.find({ id: { $in: ids } }, { _id: 0, __v: 0 }).lean();
  const productMap = new Map(products.map(product => [product.id, product]));

  return userCart.map(item => {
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

    return {
      ...product,
      quantity: item.quantity,
      available: true,
    };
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

  const items = cart.map(item => {
    const product = productMap.get(item.id);
    return {
      id: product.id,
      name: product.name,
      price: product.price,
      quantity: item.quantity,
    };
  });

  const total = roundCurrency(items.reduce((sum, item) => sum + item.price * item.quantity, 0));
  const amountPaise = Math.round(total * 100);

  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
    return { status: 400, error: "Order total must be greater than zero." };
  }

  return { items, total, amountPaise };
}

async function validateCartAndSnapshot(userCart) {
  if (!Array.isArray(userCart) || !userCart.length) {
    return { status: 400, error: "Your cart is empty." };
  }

  const ids = [...new Set(userCart.map(item => item.id))];
  const products = await Product.find({ id: { $in: ids } }, { _id: 0, __v: 0 }).lean();
  const productMap = new Map(products.map(product => [product.id, product]));

  return computeOrderSnapshot(userCart, productMap);
}

async function createPendingOrderRecord(userId, items, total, amountPaise, razorpayOrderId) {
  const id = await getNextId("order");
  const orderDoc = await Order.create({
    id,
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
  });

  return stripMongoFields(orderDoc);
}

async function commitPaidOrder(user, pendingOrder, razorpayPaymentId) {
  if (pendingOrder.status === "paid") {
    if (pendingOrder.razorpayPaymentId === razorpayPaymentId) {
      return { alreadyPaid: true, order: stripMongoFields(pendingOrder) };
    }
    return { conflict: true, message: "This order has already been paid." };
  }

  const decremented = [];
  for (const item of pendingOrder.items) {
    const validQty = Number.isSafeInteger(item.quantity) && item.quantity >= 1;
    const updateResult = validQty
      ? await Product.updateOne(
          { id: item.id, stock: { $gte: item.quantity } },
          { $inc: { stock: -item.quantity } },
        )
      : { modifiedCount: 0 };

    if (updateResult.modifiedCount !== 1) {
      for (const prev of decremented) {
        await Product.updateOne({ id: prev.id }, { $inc: { stock: prev.quantity } });
      }

      pendingOrder.status = "failed";
      pendingOrder.failureReason = `${item.name} is no longer available in that quantity.`;
      await pendingOrder.save();

      return {
        stockError: true,
        message: `${item.name} is no longer available in that quantity. Your cart is intact — please update it.`,
      };
    }

    decremented.push({ id: item.id, quantity: item.quantity });
  }

  pendingOrder.status = "paid";
  pendingOrder.razorpayPaymentId = razorpayPaymentId;
  pendingOrder.paidAt = new Date().toISOString();
  pendingOrder.failureReason = null;
  await pendingOrder.save();

  user.cart = [];
  await user.save();

  return { alreadyPaid: false, order: stripMongoFields(pendingOrder) };
}

export {
  roundCurrency,
  buildCartView,
  computeOrderSnapshot,
  validateCartAndSnapshot,
  createPendingOrderRecord,
  commitPaidOrder,
};
