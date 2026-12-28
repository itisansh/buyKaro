import { Product } from "../models/product.model.js";
import { buildCartView } from "../services/order.service.js";

function parsePositiveId(rawId) {
  if (typeof rawId !== "string" || !/^\d+$/.test(rawId)) return null;
  const id = Number(rawId);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function parsePositiveInteger(raw) {
  if (typeof raw === "number") {
    return Number.isSafeInteger(raw) && raw >= 1 ? raw : null;
  }
  if (typeof raw === "string" && /^\d+$/.test(raw.trim())) {
    const value = Number(raw.trim());
    return Number.isSafeInteger(value) && value >= 1 ? value : null;
  }
  return null;
}

async function getCart(req, res) {
  const cart = await buildCartView(req.user.cart);
  return res.json({ ok: true, cart });
}

async function addToCart(req, res) {
  const id = parsePositiveInteger(req.body?.itemId);
  if (!id) {
    return res.status(400).json({ ok: false, message: "Choose a valid product." });
  }

  const product = await Product.findOne({ id });
  if (!product) {
    return res.status(404).json({ ok: false, message: "Product not found." });
  }

  const item = req.user.cart.find(entry => entry.id === id);
  if ((item?.quantity ?? 0) >= product.stock) {
    return res.status(409).json({
      ok: false,
      message: "No more stock available.",
      availableStock: product.stock,
    });
  }

  if (item) {
    item.quantity += 1;
  } else {
    req.user.cart.push({ id: product.id, quantity: 1 });
  }

  await req.user.save();
  const cart = await buildCartView(req.user.cart);
  return res.status(item ? 200 : 201).json({ ok: true, cart });
}

async function updateCartItem(req, res) {
  const id = parsePositiveInteger(req.body?.itemId);
  const quantity = parsePositiveInteger(req.body?.quantity);
  if (!id || !quantity) {
    return res.status(400).json({
      ok: false,
      message: "Quantity must be a positive whole number.",
    });
  }

  const item = req.user.cart.find(entry => entry.id === id);
  if (!item) {
    return res.status(404).json({ ok: false, message: "Item not found in your cart." });
  }

  const product = await Product.findOne({ id });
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

  item.quantity = quantity;
  await req.user.save();
  const cart = await buildCartView(req.user.cart);
  return res.json({ ok: true, cart });
}

async function removeCartItem(req, res) {
  const id = parsePositiveId(req.params.productId);
  if (!id) {
    return res.status(404).json({ ok: false, message: "Item not found in your cart." });
  }

  const index = req.user.cart.findIndex(item => item.id === id);
  if (index < 0) {
    return res.status(404).json({ ok: false, message: "Item not found in your cart." });
  }

  req.user.cart.splice(index, 1);
  await req.user.save();
  const cart = await buildCartView(req.user.cart);
  return res.json({ ok: true, cart });
}

export { getCart, addToCart, updateCartItem, removeCartItem };
