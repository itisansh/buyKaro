import express from "express";
import admin from "../middlewares/admin.middleware.js";
import {
  listAdminProducts,
  createProduct,
  updateProduct,
  deleteProduct,
} from "../controllers/admin.controller.js";

const router = express.Router();
router.use(admin);

router.get("/products", listAdminProducts);
router.post("/products", createProduct);
router.put("/products/:id", updateProduct);
router.delete("/products/:id", deleteProduct);

export default router;
