import { z } from "zod";

function parsePositiveInt(raw) {
  if (typeof raw === "number") {
    return Number.isSafeInteger(raw) && raw >= 1 ? raw : NaN;
  }
  if (typeof raw === "string" && /^\d+$/.test(raw.trim())) {
    const value = Number(raw.trim());
    return Number.isSafeInteger(value) && value >= 1 ? value : NaN;
  }
  return NaN;
}

const addCartBodySchema = z.object({
  itemId: z
    .any()
    .transform(parsePositiveInt)
    .refine((v) => !Number.isNaN(v), { message: "Choose a valid product." }),
});

const updateCartBodySchema = z.object({
  itemId: z
    .any()
    .transform(parsePositiveInt)
    .refine((v) => !Number.isNaN(v), { message: "Quantity must be a positive whole number." }),
  quantity: z
    .any()
    .transform(parsePositiveInt)
    .refine((v) => !Number.isNaN(v), { message: "Quantity must be a positive whole number." }),
});

export { addCartBodySchema, updateCartBodySchema };
