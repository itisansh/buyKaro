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
  if (Object.values(req.query).some(value => typeof value !== "string")) {
    return res.status(400).json({
      ok: false,
      message: "Check your filters, price range, and page number.",
    });
  }

  const { search = "", category = "", sort = "" } = req.query;
  const page = req.query.page === undefined ? 1 : parsePositiveId(req.query.page);
  const limit = req.query.limit === undefined ? 5 : parsePositiveId(req.query.limit);
  const parsedMin = parseOptionalNonNegativeNumber(req.query.minPrice);
  const parsedMax = parseOptionalNonNegativeNumber(req.query.maxPrice);

  const min = parsedMin === null ? 0 : parsedMin;
  const max = parsedMax === null ? Infinity : parsedMax;

  if (
    !page ||
    !limit ||
    limit > 100 ||
    Number.isNaN(parsedMin) ||
    Number.isNaN(parsedMax) ||
    max < min ||
    !["", "low", "high"].includes(sort)
  ) {
    return res.status(400).json({
      ok: false,
      message: "Check your filters, price range, and page number.",
    });
  }

  const filter = {};
  const trimmedSearch = search.trim();
  const trimmedCategory = category.trim();

  if (trimmedSearch) {
    filter.name = { $regex: escapeRegex(trimmedSearch), $options: "i" };
  }
  if (trimmedCategory) {
    filter.category = { $regex: `^${escapeRegex(trimmedCategory)}$`, $options: "i" };
  }

  const priceFilter = { $gte: min };
  if (max !== Infinity) priceFilter.$lte = max;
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

export { listProducts, getProductById };
