import "dotenv/config";
import { connectDB, disconnectDB } from "../src/db/db.js";
import { seedDatabase } from "../src/db/seed.js";

async function run() {
  await connectDB(process.env.MONGO_URI);
  await seedDatabase();
  console.log("Database seed complete.");
}

run()
  .catch((err) => {
    console.error("Seed failed:", err.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDB().catch(() => {});
  });
