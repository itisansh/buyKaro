import { z } from "zod";

const MAX_PRICE = 10000000;
const MAX_STOCK = 1000000;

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

function parseOptionalNonNegativeQueryNumber(raw) {
  if (raw === undefined || raw === "") return undefined;
  if (typeof raw !== "string" || !/^\d+(\.\d+)?$/.test(raw)) return NaN;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : NaN;
}

function parsePositiveIntQuery(raw, fallback, max) {
  if (raw === undefined || raw === "") return fallback;
  if (typeof raw !== "string" || !/^\d+$/.test(raw)) return NaN;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= 1 && value <= max ? value : NaN;
}

const listProductsQuerySchema = z
  .object({
    search: z.string({ message: "Check your filters, price range, and page number." }).max(100).optional(),
    category: z.string({ message: "Check your filters, price range, and page number." }).max(60).optional(),
    sort: z.enum(["", "low", "high"], { message: "Check your filters, price range, and page number." }).optional(),
    page: z.string().optional(),
    limit: z.string().optional(),
    minPrice: z.string().optional(),
    maxPrice: z.string().optional(),
  })
  .transform((raw, ctx) => {
    const page = parsePositiveIntQuery(raw.page, 1, 10000);
    const limit = parsePositiveIntQuery(raw.limit, 5, 100);
    const minPrice = parseOptionalNonNegativeQueryNumber(raw.minPrice);
    const maxPrice = parseOptionalNonNegativeQueryNumber(raw.maxPrice);

    if (
      Number.isNaN(page) ||
      Number.isNaN(limit) ||
      Number.isNaN(minPrice) ||
      Number.isNaN(maxPrice) ||
      (maxPrice !== undefined && minPrice !== undefined && maxPrice < minPrice)
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Check your filters, price range, and page number.",
      });
      return z.NEVER;
    }

    return {
      search: (raw.search ?? "").trim(),
      category: (raw.category ?? "").trim(),
      sort: raw.sort ?? "",
      page,
      limit,
      minPrice: minPrice ?? 0,
      maxPrice: maxPrice ?? null,
    };
  });

const listAdminProductsQuerySchema = z.object({
  page: z
    .string()
    .optional()
    .transform((v) => parsePositiveIntQuery(v, 1, 10000))
    .refine((v) => !Number.isNaN(v), { message: "Invalid page number." }),
  limit: z
    .string()
    .optional()
    .transform((v) => parsePositiveIntQuery(v, 100, 200))
    .refine((v) => !Number.isNaN(v), { message: "Limit must be between 1 and 200." }),
});

function numericFieldParser(value) {
  if (
    typeof value === "boolean" ||
    value === null ||
    value === undefined ||
    value === "" ||
    (typeof value === "string" && !value.trim())
  ) {
    return NaN;
  }
  return Number(value);
}

const priceSchema = z
  .any()
  .transform(numericFieldParser)
  .refine(
    (price) =>
      Number.isFinite(price) &&
      price >= 1 &&
      price <= MAX_PRICE &&
      Math.abs(price * 100 - Math.round(price * 100)) < 1e-6,
    { message: `Enter a price between ₹1 and ${MAX_PRICE} with at most 2 decimal places.` },
  );

const stockSchema = z
  .any()
  .transform(numericFieldParser)
  .refine((stock) => Number.isSafeInteger(stock) && stock >= 0 && stock <= MAX_STOCK, {
    message: `Stock must be a whole number between 0 and ${MAX_STOCK}.`,
  });

const nameSchema = z
  .string({ message: "Enter a product name (up to 120 characters)." })
  .trim()
  .min(1, { message: "Enter a product name (up to 120 characters)." })
  .max(120, { message: "Enter a product name (up to 120 characters)." });

const categorySchema = z
  .string({ message: "Enter a category (up to 60 characters)." })
  .trim()
  .min(1, { message: "Enter a category (up to 60 characters)." })
  .max(60, { message: "Enter a category (up to 60 characters)." });

const imageSchema = z
  .string({ message: "Enter a valid http:// or https:// image URL." })
  .trim()
  .refine(isValidImageUrl, { message: "Enter a valid http:// or https:// image URL." });

const createProductBodySchema = z.object({
  name: nameSchema,
  category: categorySchema,
  price: priceSchema,
  stock: stockSchema,
  image: imageSchema,
});

const updateProductBodySchema = z
  .object({
    name: nameSchema.optional(),
    category: categorySchema.optional(),
    price: priceSchema.optional(),
    stock: stockSchema.optional(),
    image: imageSchema.optional(),
    expectedVersion: z.number().int().min(0).optional(),
  })
  .refine(
    (data) =>
      data.name !== undefined ||
      data.category !== undefined ||
      data.price !== undefined ||
      data.stock !== undefined ||
      data.image !== undefined,
    { message: "Provide at least one field to update." },
  );

export {
  MAX_PRICE,
  MAX_STOCK,
  listProductsQuerySchema,
  listAdminProductsQuerySchema,
  createProductBodySchema,
  updateProductBodySchema,
};
