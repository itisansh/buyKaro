import express from "express";
import { products, productIdCount, incrementProductIdCount } from "../data/products.js";
import admin from "../middleware/admin.js";

const router = express.Router();
router.use(admin);

function parseProductId(rawId) {
  if (typeof rawId !== "string" || !/^\d+$/.test(rawId)) return null;
  const id = Number(rawId);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function isValidImageUrl(value) {
  if (typeof value !== "string" || value.length > 2048 || /[\u0000-\u001f\u007f]/.test(value)) return false;
  try {
    const parsed = new URL(value);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

function validateProductInput(body, existing = null) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Send a valid product object." };
  }

  const hasName = Object.hasOwn(body, "name");
  const hasCategory = Object.hasOwn(body, "category");
  const hasPrice = Object.hasOwn(body, "price");
  const hasStock = Object.hasOwn(body, "stock");
  const hasImage = Object.hasOwn(body, "image");

  const rawName = hasName || !existing ? body.name : existing.name;
  const rawCategory = hasCategory || !existing ? body.category : existing.category;
  const rawPrice = hasPrice || !existing ? body.price : existing.price;
  const rawStock = hasStock || !existing ? body.stock : existing.stock;
  const rawImage = hasImage || !existing ? body.image : existing.image;

  if (typeof rawName !== "string" || !rawName.trim() || rawName.trim().length > 120) {
    return { error: "Enter a product name (up to 120 characters)." };
  }
  if (typeof rawCategory !== "string" || !rawCategory.trim() || rawCategory.trim().length > 60) {
    return { error: "Enter a category (up to 60 characters)." };
  }
  if (typeof rawPrice === "boolean" || rawPrice === null || rawPrice === undefined || rawPrice === "") {
    return { error: "Enter a positive price." };
  }
  const price = Number(rawPrice);
  if (!Number.isFinite(price) || price <= 0) {
    return { error: "Enter a positive price." };
  }
  if (typeof rawStock === "boolean" || rawStock === null || rawStock === undefined || rawStock === "") {
    return { error: "Stock must be a non-negative whole number." };
  }
  const stock = Number(rawStock);
  if (!Number.isSafeInteger(stock) || stock < 0) {
    return { error: "Stock must be a non-negative whole number." };
  }
  if (typeof rawImage !== "string" || !isValidImageUrl(rawImage.trim())) {
    return { error: "Enter a valid http:// or https:// image URL." };
  }

  return {
    data: {
      name: rawName.trim(),
      price,
      category: rawCategory.trim(),
      stock,
      image: rawImage.trim(),
    },
  };
}

router.get("/products", (req, res) => {
  res.json({ ok: true, products });
});

router.post("/products", (req, res) => {
  const { data, error } = validateProductInput(req.body);
  if (error) return res.status(400).json({ ok: false, message: error });

  const product = {
    id: productIdCount,
    name: data.name,
    price: data.price,
    category: data.category,
    stock: data.stock,
    createdAt: new Date().toISOString().slice(0, 10),
    image: data.image,
  };
  incrementProductIdCount();
  products.push(product);

  res.status(201).json({ ok: true, message: "Product added.", product });
});

router.put("/products/:id", (req, res) => {
  const id = parseProductId(req.params.id);
  const product = id ? products.find(p => p.id === id) : null;
  if (!product) return res.status(404).json({ ok: false, message: "Product not found." });

  const { data, error } = validateProductInput(req.body, product);
  if (error) return res.status(400).json({ ok: false, message: error });

  product.name = data.name;
  product.price = data.price;
  product.category = data.category;
  product.stock = data.stock;
  product.image = data.image;

  res.json({ ok: true, message: "Product updated.", product });
});

router.delete("/products/:id", (req, res) => {
  const id = parseProductId(req.params.id);
  const index = id ? products.findIndex(p => p.id === id) : -1;
  if (index < 0) return res.status(404).json({ ok: false, message: "Product not found." });

  const [product] = products.splice(index, 1);
  res.json({ ok: true, message: "Product deleted.", product });
});

export default router;
