import express from "express";
import { validate } from "../middlewares/validate.middleware.js";
import { listProductsQuerySchema } from "../validators/product.validator.js";
import { listProducts, listCategories, getProductById } from "../controllers/products.controller.js";

const router = express.Router();

router.get("/", validate({ query: listProductsQuerySchema }), listProducts);
router.get("/categories", listCategories);
router.get("/:id", getProductById);

export default router;
