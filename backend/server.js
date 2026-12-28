import "dotenv/config";
import { connectDB, disconnectDB } from "./src/db/db.js";
import { createApp } from "./src/app.js";

const port = process.env.PORT || 3000;

async function startServer() {
  if (!process.env.SESSION_SECRET?.trim()) {
    throw new Error("SESSION_SECRET is missing in .env. Please set a long random secret.");
  }

  const useOffline = process.env.NODE_ENV !== "production";
  await connectDB(process.env.MONGO_URI, { useOffline, persist: true });

  const app = createApp();
  const server = app.listen(port, () => {
    console.log(`Server started on http://localhost:${port}`);
  });

  const shutdown = async () => {
    server.close();
    await disconnectDB();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

startServer().catch((err) => {
  console.error("Failed to start server:", err.message);
  process.exit(1);
});
