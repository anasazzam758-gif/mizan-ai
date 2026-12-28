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
  // Explicit 11 managed Mizan 2.0 tables only — protects `foods`, `mizan_ai_messages`, and legacy Mizan 1.0 tables
  tablesFilter: [
    "mizan_users",
    "mizan_sessions",
    "mizan_profiles",
    "mizan_guest_sessions",
    "mizan_conversations",
    "mizan_messages",
    "mizan_meals",
    "mizan_rate_limits",
    "mizan_daily_activities",
    "mizan_daily_activity_summaries",
    "mizan_user_achievements",
  ],
  dbCredentials: {
    url: rawUrl,
  },
});
