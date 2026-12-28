import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { seedDatabase } from "./seed.js";

const DEFAULT_OFFLINE_DB_PATH = fileURLToPath(new URL("../../.mongodb-data", import.meta.url));
let offlineServer = null;

async function startOfflineMongo({ persist = true } = {}) {
  const { MongoMemoryServer } = await import("mongodb-memory-server");

  const instanceOptions = { dbName: "buykaro" };
  if (persist) {
    fs.mkdirSync(DEFAULT_OFFLINE_DB_PATH, { recursive: true });
    instanceOptions.dbPath = path.resolve(DEFAULT_OFFLINE_DB_PATH);
    instanceOptions.storageEngine = "wiredTiger";
  }

  offlineServer = await MongoMemoryServer.create({ instance: instanceOptions });
  return offlineServer.getUri("buykaro");
}

async function connectDB(uri = process.env.MONGO_URI, { useOffline = false, persist = true } = {}) {
  let mongoUri = typeof uri === "string" ? uri.trim() : "";

  if (!mongoUri) {
    if (!useOffline) {
      throw new Error("MONGO_URI is missing in .env. Please set MONGO_URI to connect to MongoDB.");
    }
    mongoUri = await startOfflineMongo({ persist });
    console.log(`Offline MongoDB started (${persist ? "persisted in backend/.mongodb-data" : "in-memory"}): ${mongoUri}`);
  }

  await mongoose.connect(mongoUri);
  console.log(`MongoDB connected: ${mongoose.connection.name}`);
  await seedDatabase();
  return mongoUri;
}

async function disconnectDB() {
  await mongoose.disconnect();
  if (offlineServer) {
    await offlineServer.stop();
    offlineServer = null;
  }
}

export { connectDB, disconnectDB };
