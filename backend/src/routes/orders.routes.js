import express from "express";
import auth from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { verifyPaymentBodySchema, failedPaymentBodySchema } from "../validators/order.validator.js";
import {
  directCheckoutDisabled,
  createRazorpayCheckout,
  verifyRazorpayPayment,
  markRazorpayFailed,
  listOrders,
  getOrderById,
} from "../controllers/orders.controller.js";

const router = express.Router();
router.use(auth);

router.post("/", directCheckoutDisabled);
router.post("/razorpay/create", createRazorpayCheckout);
router.post("/razorpay/verify", validate({ body: verifyPaymentBodySchema }), verifyRazorpayPayment);
router.post("/razorpay/failed", validate({ body: failedPaymentBodySchema }), markRazorpayFailed);
router.get("/", listOrders);
router.get("/:id", getOrderById);

export default router;
