import express from "express";
import auth from "../middlewares/auth.middleware.js";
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
router.post("/razorpay/verify", verifyRazorpayPayment);
router.post("/razorpay/failed", markRazorpayFailed);
router.get("/", listOrders);
router.get("/:id", getOrderById);

export default router;
