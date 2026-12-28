import mongoose from "mongoose";
import { seedDatabase } from "./seed.js";

async function connectDB(uri = process.env.MONGO_URI) {
  const mongoUri = typeof uri === "string" ? uri.trim() : "";

  if (!mongoUri) {
    throw new Error(
      "MONGO_URI is missing. Set it to your MongoDB Atlas connection string " +
        "(in backend/.env locally, or in Render's environment variables).",
    );
  }

  await mongoose.connect(mongoUri);
  console.log(`MongoDB connected: ${mongoose.connection.name}`);
  await seedDatabase();
  return mongoUri;
}

async function disconnectDB() {
  await mongoose.disconnect();
}

export { connectDB, disconnectDB };
