import express from "express";
import auth from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { addCartBodySchema, updateCartBodySchema } from "../validators/cart.validator.js";
import {
  getCart,
  addToCart,
  updateCartItem,
  removeCartItem,
} from "../controllers/cart.controller.js";

const router = express.Router();
router.use(auth);

router.get("/", getCart);
router.post("/add", validate({ body: addCartBodySchema }), addToCart);
router.put("/update", validate({ body: updateCartBodySchema }), updateCartItem);
router.delete("/remove/:productId", removeCartItem);

export default router;
