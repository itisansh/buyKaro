import express from "express";
import admin from "../middlewares/admin.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import {
  listAdminProductsQuerySchema,
  createProductBodySchema,
  updateProductBodySchema,
} from "../validators/product.validator.js";
import {
  listAdminProducts,
  createProduct,
  updateProduct,
  deleteProduct,
} from "../controllers/admin.controller.js";

const router = express.Router();
router.use(admin);

router.get("/products", validate({ query: listAdminProductsQuerySchema }), listAdminProducts);
router.post("/products", validate({ body: createProductBodySchema }), createProduct);
router.put("/products/:id", validate({ body: updateProductBodySchema }), updateProduct);
router.delete("/products/:id", deleteProduct);

export default router;
