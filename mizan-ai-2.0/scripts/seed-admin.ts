import fs from "fs";
import path from "path";
import dotenv from "dotenv";

for (const filename of [".env.local", ".env"]) {
  const fullPath = path.resolve(process.cwd(), filename);
  if (fs.existsSync(fullPath)) {
    dotenv.config({ path: fullPath, override: false });
  }
}

import { db } from "../src/db";
import { users } from "../src/db/schema";
import { eq } from "drizzle-orm";
import { hashPassword } from "../src/lib/auth/password";

async function main() {
  const email = (process.env.ADMIN_EMAIL || "").toLowerCase().trim();
  const password = (process.env.ADMIN_PASSWORD || "").trim();
  const name = (process.env.ADMIN_NAME || "Mizan Admin").trim();

  if (!email || !email.includes("@")) {
    throw new Error("ADMIN_EMAIL must be explicitly set to a valid email address.");
  }
  if (!password || password.length < 12) {
    throw new Error(
      "ADMIN_PASSWORD must be explicitly set in the environment and be at least 12 characters long."
    );
  }

  const passwordHash = hashPassword(password);

  const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (existing) {
    await db
      .update(users)
      .set({ role: "SUPER_ADMIN", passwordHash, updatedAt: new Date() })
      .where(eq(users.id, existing.id));
    console.log("Updated existing admin user to SUPER_ADMIN.");
  } else {
    await db.insert(users).values({
      name,
      email,
      passwordHash,
      role: "SUPER_ADMIN",
    });
    console.log("Created SUPER_ADMIN account.");
  }
}

main().catch((err) => {
  console.error("Seed admin failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
