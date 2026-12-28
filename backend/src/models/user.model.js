import mongoose from "mongoose";

const cartItemSchema = new mongoose.Schema(
  {
    id: { type: Number, required: true },
    quantity: { type: Number, required: true, min: 1 },
  },
  { _id: false },
);

const userSchema = new mongoose.Schema({
  id: { type: Number, required: true, unique: true, index: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true },
  role: { type: String, enum: ["admin", "user"], default: "user" },
  cart: { type: [cartItemSchema], default: [] },
});

const User = mongoose.model("User", userSchema);

export { User };
export default User;
