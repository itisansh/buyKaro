import mongoose from "mongoose";

const productSchema = new mongoose.Schema({
  id: { type: Number, required: true, unique: true, index: true },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  price: { type: Number, required: true, min: 1 },
  category: { type: String, required: true, trim: true, maxlength: 60 },
  stock: { type: Number, required: true, min: 0 },
  createdAt: { type: String, required: true },
  image: { type: String, required: true, trim: true },
});

productSchema.index({ stock: 1, price: 1, category: 1 });

const Product = mongoose.model("Product", productSchema);

export { Product };
export default Product;
