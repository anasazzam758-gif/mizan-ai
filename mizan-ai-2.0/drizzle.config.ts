import fs from "fs";
import path from "path";
import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";

// Load .env.local first, then .env fallback, without overriding explicit env vars
for (const filename of [".env.local", ".env"]) {
  const fullPath = path.resolve(process.cwd(), filename);
  if (fs.existsSync(fullPath)) {
    config({ path: fullPath, override: false });
  }
}

const rawUrl = (process.env.DATABASE_URL || "").trim().replace(/^["']|["']$/g, "");

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  tablesFilter: ["mizan_*"],
  dbCredentials: {
    url: rawUrl,
  },
});
