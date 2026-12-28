import { Product } from "../models/product.model.js";
import { getNextId } from "../models/counter.model.js";

const MAX_PRICE = 10000000;
const MAX_STOCK = 1000000;

function parsePositiveId(rawId) {
  if (typeof rawId !== "string" || !/^\d+$/.test(rawId)) return null;
  const id = Number(rawId);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function isValidImageUrl(value) {
  if (typeof value !== "string" || value.length > 2048 || /[\u0000-\u001f\u007f]/.test(value)) {
    return false;
  }
  try {
    const parsed = new URL(value);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

function isEmptyNumericInput(value) {
  return (
    typeof value === "boolean" ||
    value === null ||
    value === undefined ||
    value === "" ||
    (typeof value === "string" && !value.trim())
  );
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

  if (existing && !hasName && !hasCategory && !hasPrice && !hasStock && !hasImage) {
    return { error: "Provide at least one field to update." };
  }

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
  if (isEmptyNumericInput(rawPrice)) {
    return { error: "Enter a positive price." };
  }
  const price = Number(rawPrice);
  if (
    !Number.isFinite(price) ||
    price <= 0 ||
    price > MAX_PRICE ||
    Math.abs(price * 100 - Math.round(price * 100)) >= 1e-6
  ) {
    return { error: `Enter a positive price up to ${MAX_PRICE} with at most 2 decimal places.` };
  }
  if (isEmptyNumericInput(rawStock)) {
    return { error: "Stock must be a non-negative whole number." };
  }
  const stock = Number(rawStock);
  if (!Number.isSafeInteger(stock) || stock < 0 || stock > MAX_STOCK) {
    return { error: `Stock must be a whole number between 0 and ${MAX_STOCK}.` };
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

function stripInternalFields(doc) {
  const { _id, __v, ...product } = doc.toObject ? doc.toObject() : doc;
  return product;
}

async function listAdminProducts(req, res) {
  const products = await Product.find({}, { _id: 0, __v: 0 }).sort({ id: 1 }).lean();
  return res.json({ ok: true, products });
}

async function createProduct(req, res) {
  const { data, error } = validateProductInput(req.body);
  if (error) {
    return res.status(400).json({ ok: false, message: error });
  }

  const created = await Product.create({
    id: await getNextId("product"),
    name: data.name,
    price: data.price,
    category: data.category,
    stock: data.stock,
    createdAt: new Date().toISOString().slice(0, 10),
    image: data.image,
  });

  return res.status(201).json({
    ok: true,
    message: "Product added.",
    product: stripInternalFields(created),
  });
}

async function updateProduct(req, res) {
  const id = parsePositiveId(req.params.id);
  const doc = id ? await Product.findOne({ id }) : null;
  if (!doc) {
    return res.status(404).json({ ok: false, message: "Product not found." });
  }

  const { data, error } = validateProductInput(req.body, doc);
  if (error) {
    return res.status(400).json({ ok: false, message: error });
  }

  doc.name = data.name;
  doc.price = data.price;
  doc.category = data.category;
  doc.stock = data.stock;
  doc.image = data.image;
  await doc.save();

  return res.json({
    ok: true,
    message: "Product updated.",
    product: stripInternalFields(doc),
  });
}

async function deleteProduct(req, res) {
  const id = parsePositiveId(req.params.id);
  const product = id
    ? await Product.findOneAndDelete({ id }, { projection: { _id: 0, __v: 0 } }).lean()
    : null;
  if (!product) {
    return res.status(404).json({ ok: false, message: "Product not found." });
  }

  return res.json({ ok: true, message: "Product deleted.", product });
}

export { listAdminProducts, createProduct, updateProduct, deleteProduct };
