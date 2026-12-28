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
  status: { type: String, enum: ["pending", "paid", "failed"], default: "pending" },
  razorpayOrderId: { type: String, required: true, index: true },
  razorpayPaymentId: { type: String, default: null },
  createdAt: { type: String, required: true },
  paidAt: { type: String, default: null },
  failureReason: { type: String, default: null },
});

const Order = mongoose.model("Order", orderSchema);

export { Order };
export default Order;
