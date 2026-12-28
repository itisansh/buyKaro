import mongoose from "mongoose";

const orderItemSchema = new mongoose.Schema(
  {
    id: Number,
    name: String,
    price: Number,
    quantity: Number,
  },
  { _id: false },
);

const orderSchema = new mongoose.Schema({
  id: { type: Number, required: true, unique: true, index: true },
  userId: { type: Number, required: true, index: true },
  items: [orderItemSchema],
  total: { type: Number, required: true },
  amountPaise: { type: Number, required: true },
  currency: { type: String, default: "INR" },
  status: {
    type: String,
    enum: ["pending", "paid", "failed", "expired", "refunded"],
    default: "pending",
  },
  stockReserved: { type: Boolean, default: false },
  expiresAt: { type: Date, default: null },
  idempotencyKey: { type: String, default: null },
  razorpayOrderId: { type: String, required: true, unique: true, index: true },
  razorpayPaymentId: { type: String, default: null },
  refundId: { type: String, default: null },
  createdAt: { type: String, required: true },
  paidAt: { type: String, default: null },
  failureReason: { type: String, default: null },
});

orderSchema.index({ status: 1, stockReserved: 1, expiresAt: 1 });
orderSchema.index(
  { userId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } },
);

const Order = mongoose.model("Order", orderSchema);

export { Order };
export default Order;
