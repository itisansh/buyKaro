import { Product } from "../models/product.model.js";

function parsePositiveId(rawId) {
  if (typeof rawId !== "string" || !/^\d+$/.test(rawId)) return null;
  const id = Number(rawId);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function parseOptionalNonNegativeNumber(raw) {
  if (raw === undefined || raw === "") return null;
  if (typeof raw !== "string" || !/^\d+(\.\d+)?$/.test(raw)) return NaN;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : NaN;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function listProducts(req, res) {
  const { search, category, sort, page, limit, minPrice, maxPrice } = req.validated.query;

  const filter = {};
  if (search) {
    filter.name = { $regex: escapeRegex(search), $options: "i" };
  }
  if (category) {
    filter.category = { $regex: `^${escapeRegex(category)}$`, $options: "i" };
  }

  const priceFilter = { $gte: minPrice };
  if (maxPrice !== null) priceFilter.$lte = maxPrice;
  filter.price = priceFilter;

  const sortOrder = sort === "low" ? { price: 1, id: 1 } : sort === "high" ? { price: -1, id: 1 } : { id: 1 };

  const [productArray, total] = await Promise.all([
    Product.find(filter, { _id: 0, __v: 0 })
      .sort(sortOrder)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Product.countDocuments(filter),
  ]);

  return res.json({
    ok: true,
    productArray,
    total,
    page,
    totalPages: Math.ceil(total / limit),
  });
}

async function listCategories(req, res) {
  const categories = (await Product.distinct("category"))
    .filter((c) => typeof c === "string" && c.trim())
    .sort((a, b) => a.localeCompare(b));
  return res.json({ ok: true, categories });
}

async function getProductById(req, res) {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    return res.status(404).json({ ok: false, message: "Product not found." });
  }

  const productObj = await Product.findOne({ id }, { _id: 0, __v: 0 }).lean();
  if (!productObj) {
    return res.status(404).json({ ok: false, message: "Product not found." });
  }

  return res.json({ ok: true, productObj });
}

export { listProducts, listCategories, getProductById };
