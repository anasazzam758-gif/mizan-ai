import "dotenv/config";
import { db } from "../src/db";
import { users } from "../src/db/schema";
import { eq } from "drizzle-orm";
import { hashPassword } from "../src/lib/auth/password";

async function main() {
  const email = (process.env.ADMIN_EMAIL || "admin@mizan.app").toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD || "MizanAdmin!2026";
  const passwordHash = hashPassword(password);

  const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (existing) {
    await db
      .update(users)
      .set({ role: "SUPER_ADMIN", passwordHash })
      .where(eq(users.id, existing.id));
    console.log(`Updated existing user ${email} to SUPER_ADMIN.`);
  } else {
    await db.insert(users).values({
      name: "Mizan Admin",
      email,
      passwordHash,
      role: "SUPER_ADMIN",
    });
    console.log(`Created SUPER_ADMIN account: ${email}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
