import { User } from "../models/user.model.js";
import { Product } from "../models/product.model.js";
import { buildCartView } from "../services/order.service.js";

async function getCart(req, res) {
  const cart = await buildCartView(req.user.cart);
  return res.json({ ok: true, cart });
}

async function addToCart(req, res) {
  const { itemId: id } = req.validated.body;
  const product = await Product.findOne({ id }).lean();
  if (!product) return res.status(404).json({ ok: false, message: "Product not found." });
  if (product.stock < 1) {
    return res.status(409).json({ ok: false, message: "No more stock available.", availableStock: 0 });
  }

  // Try atomic increment if item already exists and is below live stock
  const incremented = await User.findOneAndUpdate(
    { id: req.user.id, cart: { $elemMatch: { id, quantity: { $lt: product.stock } } } },
    { $inc: { "cart.$.quantity": 1 } },
    { returnDocument: "after", projection: { cart: 1 } },
  ).lean();

  if (incremented) {
    return res.status(200).json({ ok: true, cart: await buildCartView(incremented.cart) });
  }

  // Otherwise try atomic push only if item is not yet in cart
  const pushed = await User.findOneAndUpdate(
    { id: req.user.id, "cart.id": { $ne: id } },
    { $push: { cart: { id: product.id, quantity: 1 } } },
    { returnDocument: "after", projection: { cart: 1 } },
  ).lean();

  if (pushed) {
    return res.status(201).json({ ok: true, cart: await buildCartView(pushed.cart) });
  }

  return res.status(409).json({
    ok: false,
    message: "No more stock available.",
    availableStock: product.stock,
  });
}

async function updateCartItem(req, res) {
  const { itemId: id, quantity } = req.validated.body;
  const product = await Product.findOne({ id }).lean();
  if (!product) {
    return res.status(409).json({
      ok: false,
      message: "This product is no longer available. Please remove it from your cart.",
      availableStock: 0,
    });
  }
  if (quantity > product.stock) {
    return res.status(409).json({
      ok: false,
      message: "Quantity exceeds available stock.",
      availableStock: product.stock,
    });
  }

  const updated = await User.findOneAndUpdate(
    { id: req.user.id, "cart.id": id },
    { $set: { "cart.$.quantity": quantity } },
    { returnDocument: "after", projection: { cart: 1 } },
  ).lean();

  if (!updated) {
    return res.status(404).json({ ok: false, message: "Item not found in your cart." });
  }

  return res.json({ ok: true, cart: await buildCartView(updated.cart) });
}

async function removeCartItem(req, res) {
  const rawId = req.params.productId;
  const id = typeof rawId === "string" && /^\d+$/.test(rawId) ? Number(rawId) : null;
  if (!id || !Number.isSafeInteger(id) || id < 1) {
    return res.status(404).json({ ok: false, message: "Item not found in your cart." });
  }

  const updated = await User.findOneAndUpdate(
    { id: req.user.id, "cart.id": id },
    { $pull: { cart: { id } } },
    { returnDocument: "after", projection: { cart: 1 } },
  ).lean();

  if (!updated) {
    return res.status(404).json({ ok: false, message: "Item not found in your cart." });
  }

  return res.json({ ok: true, cart: await buildCartView(updated.cart) });
}

export { getCart, addToCart, updateCartItem, removeCartItem };
