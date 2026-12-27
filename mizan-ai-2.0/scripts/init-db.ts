import fs from "fs";
import path from "path";
import dotenv from "dotenv";
import { neon } from "@neondatabase/serverless";

for (const filename of [".env.local", ".env"]) {
  const fullPath = path.resolve(process.cwd(), filename);
  if (fs.existsSync(fullPath)) {
    dotenv.config({ path: fullPath, override: false });
  }
}

async function main() {
  console.warn(
    "[DEPRECATED] Prefer versioned Drizzle migrations (`npm run db:migrate` or `npx tsx scripts/baseline-existing-db.ts` for pre-Drizzle DBs)."
  );
  const url = (process.env.DATABASE_URL || "").trim().replace(/^["']|["']$/g, "");
  if (!url) throw new Error("DATABASE_URL missing");
  const sql = neon(url);

  console.log("Initializing Mizan AI 2.0 tables safely (CREATE TABLE IF NOT EXISTS)...");

  await sql`
    CREATE TABLE IF NOT EXISTS mizan_users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT,
      google_id TEXT UNIQUE,
      role TEXT NOT NULL DEFAULT 'USER' CHECK (role IN ('USER', 'MODERATOR', 'ADMIN', 'SUPER_ADMIN')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS mizan_sessions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES mizan_users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS mizan_profiles (
      user_id UUID PRIMARY KEY REFERENCES mizan_users(id) ON DELETE CASCADE,
      age INTEGER,
      sex TEXT,
      height_cm REAL,
      weight_kg REAL,
      goal TEXT DEFAULT 'maintain',
      activity_level TEXT DEFAULT 'moderate',
      exercise_frequency INTEGER,
      exercise_type TEXT,
      sleep_hours REAL,
      dietary_preferences TEXT,
      daily_calorie_target INTEGER NOT NULL DEFAULT 2000,
      daily_protein_target INTEGER NOT NULL DEFAULT 130,
      daily_carbs_target INTEGER NOT NULL DEFAULT 220,
      daily_fat_target INTEGER NOT NULL DEFAULT 65,
      onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS mizan_guest_sessions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      token_hash TEXT NOT NULL UNIQUE,
      message_count INTEGER NOT NULL DEFAULT 0,
      claimed_by_user_id UUID REFERENCES mizan_users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS mizan_conversations (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID REFERENCES mizan_users(id) ON DELETE CASCADE,
      guest_session_id UUID REFERENCES mizan_guest_sessions(id) ON DELETE SET NULL,
      title TEXT NOT NULL DEFAULT 'محادثة جديدة',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS mizan_messages (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      conversation_id UUID NOT NULL REFERENCES mizan_conversations(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      structured_card JSONB,
      feedback TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS mizan_meals (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES mizan_users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      meal_type TEXT NOT NULL DEFAULT 'lunch',
      quantity_grams REAL NOT NULL DEFAULT 100,
      calories REAL NOT NULL DEFAULT 0,
      protein REAL NOT NULL DEFAULT 0,
      carbs REAL NOT NULL DEFAULT 0,
      fat REAL NOT NULL DEFAULT 0,
      fiber REAL,
      source TEXT NOT NULL DEFAULT 'verified_db',
      idempotency_key TEXT,
      logged_date TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS mizan_rate_limits (
      key TEXT PRIMARY KEY,
      count INTEGER NOT NULL DEFAULT 1,
      reset_at TIMESTAMPTZ NOT NULL
    );
  `;

  await sql`ALTER TABLE mizan_meals ADD COLUMN IF NOT EXISTS meal_type TEXT NOT NULL DEFAULT 'lunch';`;
  await sql`ALTER TABLE mizan_meals ADD COLUMN IF NOT EXISTS quantity_grams REAL NOT NULL DEFAULT 100;`;
  await sql`ALTER TABLE mizan_meals ADD COLUMN IF NOT EXISTS fiber REAL;`;
  await sql`ALTER TABLE mizan_meals ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'verified_db';`;
  await sql`ALTER TABLE mizan_meals ADD COLUMN IF NOT EXISTS idempotency_key TEXT;`;
  await sql`ALTER TABLE mizan_meals ADD COLUMN IF NOT EXISTS logged_date TEXT NOT NULL DEFAULT CURRENT_DATE::text;`;
  await sql`
    DO $$
    DECLARE
      logged_at_type TEXT;
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'mizan_meals' AND column_name = 'created_at'
      ) THEN
        ALTER TABLE mizan_meals ADD COLUMN created_at TIMESTAMPTZ;
        SELECT data_type INTO logged_at_type
        FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'mizan_meals' AND column_name = 'logged_at';

        IF logged_at_type = 'timestamp with time zone' THEN
          UPDATE mizan_meals SET created_at = COALESCE(logged_at, NOW()) WHERE created_at IS NULL;
        ELSIF logged_at_type = 'timestamp without time zone' THEN
          UPDATE mizan_meals SET created_at = COALESCE(logged_at AT TIME ZONE 'UTC', NOW()) WHERE created_at IS NULL;
        ELSE
          UPDATE mizan_meals SET created_at = NOW() WHERE created_at IS NULL;
        END IF;

        ALTER TABLE mizan_meals ALTER COLUMN created_at SET DEFAULT NOW();
        ALTER TABLE mizan_meals ALTER COLUMN created_at SET NOT NULL;
      END IF;
    END $$;
  `;
  await sql`ALTER TABLE mizan_conversations ADD COLUMN IF NOT EXISTS guest_session_id UUID;`;
  await sql`ALTER TABLE mizan_messages ADD COLUMN IF NOT EXISTS structured_card JSONB;`;
  await sql`ALTER TABLE mizan_messages ADD COLUMN IF NOT EXISTS feedback TEXT;`;
  await sql`ALTER TABLE mizan_users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();`;
  await sql`ALTER TABLE mizan_users ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();`;
  await sql`ALTER TABLE mizan_users ADD COLUMN IF NOT EXISTS google_id TEXT;`;
  await sql`ALTER TABLE mizan_sessions ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();`;

  await sql`CREATE INDEX IF NOT EXISTS mizan_sessions_user_idx ON mizan_sessions(user_id);`;
  await sql`CREATE INDEX IF NOT EXISTS mizan_sessions_expires_idx ON mizan_sessions(expires_at);`;
  await sql`CREATE INDEX IF NOT EXISTS mizan_guest_expires_idx ON mizan_guest_sessions(expires_at);`;
  await sql`CREATE INDEX IF NOT EXISTS mizan_conv_user_idx ON mizan_conversations(user_id);`;
  await sql`CREATE INDEX IF NOT EXISTS mizan_conv_user_updated_idx ON mizan_conversations(user_id, updated_at);`;
  await sql`CREATE INDEX IF NOT EXISTS mizan_conv_guest_idx ON mizan_conversations(guest_session_id);`;
  await sql`CREATE INDEX IF NOT EXISTS mizan_msg_conv_idx ON mizan_messages(conversation_id);`;
  await sql`CREATE INDEX IF NOT EXISTS mizan_msg_conv_created_idx ON mizan_messages(conversation_id, created_at);`;
  await sql`CREATE INDEX IF NOT EXISTS mizan_meals_user_date_idx ON mizan_meals(user_id, logged_date);`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS mizan_meals_user_idempotency_uq ON mizan_meals(user_id, idempotency_key);`;
  await sql`CREATE INDEX IF NOT EXISTS mizan_rate_limits_reset_idx ON mizan_rate_limits(reset_at);`;

  console.log("All Mizan AI 2.0 tables are ready (existing foods table untouched).");
}

main().catch((err) => {
  console.error("Init DB failed:", err);
  process.exit(1);
});
