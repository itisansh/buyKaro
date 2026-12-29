import { Product } from "../models/product.model.js";
import { getNextId } from "../models/counter.model.js";
import { invalidateCatalogCache } from "../ai/catalog.js";
import { clearReplyCache } from "../ai/llm.js";

function parsePositiveId(rawId) {
  if (typeof rawId !== "string" || !/^\d+$/.test(rawId)) return null;
  const id = Number(rawId);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function stripInternalFields(doc) {
  const { _id, __v, ...product } = doc.toObject ? doc.toObject() : doc;
  return { ...product, version: __v ?? 0 };
}

async function listAdminProducts(req, res) {
  const { page = 1, limit = 100 } = req.validated?.query ?? {};
  const docs = await Product.find({}, { _id: 0 })
    .sort({ id: 1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .lean();

  const products = docs.map(({ __v, ...product }) => ({
    ...product,
    version: __v ?? 0,
  }));
  return res.json({ ok: true, products, page, limit });
}

async function createProduct(req, res) {
  const data = req.validated.body;

  const created = await Product.create({
    id: await getNextId("product"),
    name: data.name,
    price: data.price,
    category: data.category,
    stock: data.stock,
    createdAt: new Date().toISOString().slice(0, 10),
    image: data.image,
  });
  invalidateCatalogCache();
  clearReplyCache();

  return res.status(201).json({
    ok: true,
    message: "Product added.",
    product: stripInternalFields(created),
  });
}

async function updateProduct(req, res) {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    return res.status(404).json({ ok: false, message: "Product not found." });
  }

  const { expectedVersion, ...fields } = req.validated.body;
  const filter = expectedVersion !== undefined ? { id, __v: expectedVersion } : { id };

  const updated = await Product.findOneAndUpdate(
    filter,
    { $set: fields, $inc: { __v: 1 } },
    { returnDocument: "after" },
  ).lean();

  if (!updated) {
    const exists = await Product.exists({ id });
    if (exists) {
      return res.status(409).json({
        ok: false,
        message: "This product was modified (e.g. stock changed) while you were editing. Reload and try again.",
      });
    }
    return res.status(404).json({ ok: false, message: "Product not found." });
  }

  invalidateCatalogCache();
  clearReplyCache();

  return res.json({
    ok: true,
    message: "Product updated.",
    product: stripInternalFields(updated),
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

  invalidateCatalogCache();
  clearReplyCache();

  return res.json({ ok: true, message: "Product deleted.", product });
}

export { listAdminProducts, createProduct, updateProduct, deleteProduct };
