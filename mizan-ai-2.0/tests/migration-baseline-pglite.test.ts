import fs from "fs";
import path from "path";
import { describe, it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { reconcileExistingDatabase, type SqlExecutor } from "../scripts/baseline-existing-db";

function makeExecutor(pg: PGlite): SqlExecutor {
  return async (query: string, params: unknown[] = []) => {
    const res = await pg.query(query, params);
    return res.rows as Record<string, unknown>[];
  };
}

/**
 * Seeds an isolated PostgreSQL 16 database reproducing the exact pre-Drizzle Neon
 * schema (including legacy `foods`, `mizan_meals` with `logged_at` and NO `created_at`,
 * naive `timestamp` columns on `mizan_users`/`mizan_sessions`, global `idempotency_key`
 * uniqueness, and missing FK/indexes) with representative historical records.
 */
async function seedPreDrizzleDatabase(pg: PGlite) {
  await pg.exec(`
    CREATE TABLE foods (
      id TEXT PRIMARY KEY,
      name_en TEXT NOT NULL,
      name_ar TEXT NOT NULL,
      calories_kcal NUMERIC,
      protein_g NUMERIC,
      carbs_g NUMERIC,
      fat_g NUMERIC,
      serving_grams INTEGER NOT NULL DEFAULT 100,
      is_estimated BOOLEAN NOT NULL DEFAULT FALSE,
      nutrition_data_status TEXT NOT NULL DEFAULT 'Official DB (USDA/FAO)'
    );

    CREATE TABLE mizan_users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT,
      google_id TEXT UNIQUE,
      role TEXT NOT NULL DEFAULT 'USER',
      daily_calorie_target INTEGER NOT NULL DEFAULT 2000,
      created_at TIMESTAMP NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE mizan_sessions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES mizan_users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );

    CREATE TABLE mizan_profiles (
      user_id UUID PRIMARY KEY REFERENCES mizan_users(id) ON DELETE CASCADE,
      age INTEGER,
      daily_calorie_target INTEGER NOT NULL DEFAULT 2000,
      daily_protein_target INTEGER NOT NULL DEFAULT 130,
      daily_carbs_target INTEGER NOT NULL DEFAULT 220,
      daily_fat_target INTEGER NOT NULL DEFAULT 65,
      onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE mizan_guest_sessions (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      token_hash TEXT NOT NULL UNIQUE,
      message_count INTEGER NOT NULL DEFAULT 0,
      claimed_by_user_id UUID REFERENCES mizan_users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL
    );

    CREATE TABLE mizan_conversations (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID REFERENCES mizan_users(id) ON DELETE CASCADE,
      guest_session_id UUID,
      title TEXT NOT NULL DEFAULT 'محادثة جديدة',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE mizan_messages (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      conversation_id UUID NOT NULL REFERENCES mizan_conversations(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      structured_card JSONB,
      feedback TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    -- Pre-Drizzle mizan_meals: has logged_at & grams, NO created_at, global UNIQUE(idempotency_key)
    CREATE TABLE mizan_meals (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES mizan_users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      grams INTEGER NOT NULL DEFAULT 100,
      calories INTEGER NOT NULL,
      protein REAL NOT NULL,
      carbs REAL NOT NULL,
      fat REAL NOT NULL,
      logged_at TIMESTAMP NOT NULL DEFAULT NOW(),
      meal_type TEXT NOT NULL DEFAULT 'lunch',
      quantity_grams REAL NOT NULL DEFAULT 100,
      fiber REAL,
      source TEXT NOT NULL DEFAULT 'verified_db',
      idempotency_key TEXT UNIQUE,
      logged_date TEXT NOT NULL DEFAULT CURRENT_DATE::text
    );

    CREATE TABLE mizan_rate_limits (
      key TEXT PRIMARY KEY,
      count INTEGER NOT NULL DEFAULT 1,
      reset_at TIMESTAMPTZ NOT NULL
    );

    CREATE INDEX mizan_sessions_user_idx ON mizan_sessions(user_id);
    CREATE INDEX mizan_conv_user_idx ON mizan_conversations(user_id);
    CREATE INDEX mizan_conv_guest_idx ON mizan_conversations(guest_session_id);
    CREATE INDEX mizan_msg_conv_idx ON mizan_messages(conversation_id);
    CREATE INDEX mizan_meals_user_date_idx ON mizan_meals(user_id, logged_date);
  `);

  // Insert representative historical data
  await pg.exec(`
    INSERT INTO foods (id, name_en, name_ar, calories_kcal, protein_g, carbs_g, fat_g) VALUES
      ('apple-green-raw', 'Green Apple', 'تفاح أخضر', 58, 0.4, 13.6, 0.2),
      ('chicken-breast-boiled', 'Chicken Breast (Boiled)', 'صدر دجاج مسلوق', 151, 29, 0, 3),
      ('manousheh-zaatar-veg', 'Zaatar Manousheh', 'منقوشة زعتر', 246, 6.2, 34, 9.6);

    INSERT INTO mizan_users (id, name, email, role, created_at) VALUES
      ('11111111-1111-4111-8111-111111111111', 'Alice Historical', 'alice@example.com', 'USER', TIMESTAMP '2025-01-10 08:15:30'),
      ('22222222-2222-4222-8222-222222222222', 'Admin Historical', 'admin@example.com', 'SUPER_ADMIN', TIMESTAMP '2025-02-20 14:00:00');

    INSERT INTO mizan_sessions (id, user_id, token_hash, expires_at, created_at) VALUES
      ('33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', 'hash_sess_1', TIMESTAMP '2027-01-01 00:00:00', TIMESTAMP '2025-06-01 12:00:00');

    INSERT INTO mizan_guest_sessions (id, token_hash, message_count, expires_at) VALUES
      ('44444444-4444-4444-8444-444444444444', 'hash_guest_valid', 2, TIMESTAMPTZ '2027-01-01 00:00:00+00');

    INSERT INTO mizan_conversations (id, user_id, guest_session_id, title) VALUES
      ('55555555-5555-4555-8555-555555555551', NULL, '44444444-4444-4444-8444-444444444444', 'Valid Guest Conv'),
      ('55555555-5555-4555-8555-555555555552', '11111111-1111-4111-8111-111111111111', '99999999-9999-4999-8999-999999999999', 'Orphaned Guest Ref Conv');

    INSERT INTO mizan_messages (conversation_id, role, content) VALUES
      ('55555555-5555-4555-8555-555555555552', 'user', 'كم سعرة في التفاح؟'),
      ('55555555-5555-4555-8555-555555555552', 'assistant', '58 سعرة لكل 100 غرام.');

    INSERT INTO mizan_meals (id, user_id, name, grams, calories, protein, carbs, fat, logged_at, meal_type, quantity_grams, source, idempotency_key, logged_date) VALUES
      ('66666666-6666-4666-8666-666666666661', '11111111-1111-4111-8111-111111111111', 'Breakfast Manousheh', 200, 492, 12.4, 68, 19.2, TIMESTAMP '2025-03-14 07:45:12', 'breakfast', 200, 'estimate', 'shared-idem-key', '2025-03-14'),
      ('66666666-6666-4666-8666-666666666662', '11111111-1111-4111-8111-111111111111', 'Boiled Chicken Breast', 200, 302, 58, 0, 6, TIMESTAMP '2025-08-22 13:20:05', 'lunch', 200, 'verified_db', 'meal-2-key', '2025-08-22'),
      ('66666666-6666-4666-8666-666666666663', '22222222-2222-4222-8222-222222222222', 'Green Apple Snack', 180, 104, 0.7, 24.5, 0.4, TIMESTAMP '2026-01-01 19:00:00', 'snack', 180, 'verified_db', NULL, '2026-01-01');
  `);
}

describe("Isolated PostgreSQL 16 (PGlite) — Baseline Reconciliation, Backfill & Idempotency", () => {
  it("preserves historical logged_at in mizan_meals.created_at, preserves legacy tables, enforces constraints/indexes, and is idempotent across repeated runs and timezone shifts", async () => {
    const pg = new PGlite();
    try {
      await seedPreDrizzleDatabase(pg);
      const execSql = makeExecutor(pg);

      // Run 1: Initial reconciliation on pre-Drizzle database
      const run1 = await reconcileExistingDatabase(execSql, process.cwd());
      expect(run1.migrationTag).toBe("0000_init_mizan_schema");
      expect(run1.baselineInserted).toBe(true);

      // 1. Verify historical logged_at values were preserved EXACTLY (NOT overwritten by NOW())
      const mealsAfterRun1 = await pg.query<{
        id: string;
        created_at: Date;
        logged_at: Date;
      }>(`SELECT id, created_at, logged_at FROM mizan_meals ORDER BY id;`);
      expect(mealsAfterRun1.rows.length).toBe(3);
      expect(new Date(mealsAfterRun1.rows[0].created_at).toISOString()).toBe(
        "2025-03-14T07:45:12.000Z"
      );
      expect(new Date(mealsAfterRun1.rows[1].created_at).toISOString()).toBe(
        "2025-08-22T13:20:05.000Z"
      );
      expect(new Date(mealsAfterRun1.rows[2].created_at).toISOString()).toBe(
        "2026-01-01T19:00:00.000Z"
      );

      // 2. Verify mizan_meals.created_at column metadata (TIMESTAMPTZ, NOT NULL, default now())
      const colMeta = await pg.query<{ data_type: string; is_nullable: string; column_default: string }>(
        `SELECT data_type, is_nullable, column_default FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'mizan_meals' AND column_name = 'created_at';`
      );
      expect(colMeta.rows[0].data_type).toBe("timestamp with time zone");
      expect(colMeta.rows[0].is_nullable).toBe("NO");
      expect(colMeta.rows[0].column_default).toContain("now()");

      // 3. Verify mizan_users.created_at was losslessly aligned to TIMESTAMPTZ UTC
      const userAfterRun1 = await pg.query<{ created_at: Date }>(
        `SELECT created_at FROM mizan_users WHERE id = '11111111-1111-4111-8111-111111111111';`
      );
      expect(new Date(userAfterRun1.rows[0].created_at).toISOString()).toBe(
        "2025-01-10T08:15:30.000Z"
      );

      // 4. Verify legacy `foods` table & existing mizan_messages/mizan_users are 100% preserved
      const counts = await pg.query<{ foods: number; users: number; msgs: number }>(
        `SELECT
           (SELECT COUNT(*)::int FROM foods) AS foods,
           (SELECT COUNT(*)::int FROM mizan_users) AS users,
           (SELECT COUNT(*)::int FROM mizan_messages) AS msgs;`
      );
      expect(counts.rows[0]).toEqual({ foods: 3, users: 2, msgs: 2 });

      // 5. Verify orphaned guest_session_id was nulled while valid guest_session_id was preserved
      const convs = await pg.query<{ id: string; guest_session_id: string | null }>(
        `SELECT id, guest_session_id FROM mizan_conversations ORDER BY id;`
      );
      expect(convs.rows[0].guest_session_id).toBe("44444444-4444-4444-8444-444444444444");
      expect(convs.rows[1].guest_session_id).toBeNull();

      // 6. Verify FK rejects new dangling guest_session_id
      await expect(
        pg.query(
          `INSERT INTO mizan_conversations (guest_session_id, title) VALUES ('88888888-8888-4888-8888-888888888888', 'Bad FK');`
        )
      ).rejects.toThrow();

      // 7. Verify role CHECK constraint rejects invalid roles and allows valid roles
      await expect(
        pg.query(
          `INSERT INTO mizan_users (name, email, role) VALUES ('Bad', 'bad@example.com', 'HACKER');`
        )
      ).rejects.toThrow();
      await pg.query(
        `INSERT INTO mizan_users (name, email, role) VALUES ('Mod', 'mod@example.com', 'MODERATOR');`
      );

      // 8. Verify per-user composite idempotency index allows User B to reuse User A's key,
      //    while blocking duplicate key for User A
      await pg.query(
        `INSERT INTO mizan_meals (user_id, name, calories, protein, carbs, fat, idempotency_key, logged_date)
         VALUES ('22222222-2222-4222-8222-222222222222', 'Admin Breakfast', 300, 15, 30, 10, 'shared-idem-key', '2026-12-27');`
      );
      await expect(
        pg.query(
          `INSERT INTO mizan_meals (user_id, name, calories, protein, carbs, fat, idempotency_key, logged_date)
           VALUES ('11111111-1111-4111-8111-111111111111', 'Dup Meal', 100, 5, 10, 2, 'shared-idem-key', '2026-12-27');`
        )
      ).rejects.toThrow();

      // 9. Verify all 5 new indexes exist
      const idxRes = await pg.query<{ indexname: string }>(
        `SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND tablename LIKE 'mizan_%';`
      );
      const idxNames = idxRes.rows.map((r) => r.indexname);
      expect(idxNames).toContain("mizan_conv_user_updated_idx");
      expect(idxNames).toContain("mizan_guest_expires_idx");
      expect(idxNames).toContain("mizan_msg_conv_created_idx");
      expect(idxNames).toContain("mizan_rate_limits_reset_idx");
      expect(idxNames).toContain("mizan_sessions_expires_idx");
      expect(idxNames).toContain("mizan_meals_user_idempotency_uq");
      expect(idxNames).not.toContain("mizan_meals_idempotency_key_key");

      // 10. IDEMPOTENCY STRESS TEST: switch session timezone to America/New_York and run TWICE more!
      await pg.exec(`SET TIME ZONE 'America/New_York';`);
      const run2 = await reconcileExistingDatabase(execSql, process.cwd());
      const run3 = await reconcileExistingDatabase(execSql, process.cwd());
      expect(run2.baselineInserted).toBe(false);
      expect(run3.baselineInserted).toBe(false);
      expect(run2.migrationHash).toBe(run1.migrationHash);

      // Verify exactly 1 Drizzle migration record exists (no duplicates)
      const migRows = await pg.query<{ id: number; hash: string }>(
        `SELECT id, hash FROM drizzle.__drizzle_migrations;`
      );
      expect(migRows.rows.length).toBe(1);
      expect(migRows.rows[0].hash).toBe(run1.migrationHash);

      // Verify timestamps did NOT shift by timezone offset across repeated runs!
      const mealsAfterRun3 = await pg.query<{ id: string; created_at: Date }>(
        `SELECT id, created_at FROM mizan_meals WHERE id = '66666666-6666-4666-8666-666666666661';`
      );
      expect(new Date(mealsAfterRun3.rows[0].created_at).toISOString()).toBe(
        "2025-03-14T07:45:12.000Z"
      );
      const userAfterRun3 = await pg.query<{ created_at: Date }>(
        `SELECT created_at FROM mizan_users WHERE id = '11111111-1111-4111-8111-111111111111';`
      );
      expect(new Date(userAfterRun3.rows[0].created_at).toISOString()).toBe(
        "2025-01-10T08:15:30.000Z"
      );

      // 11. Verify EXPLAIN ANALYZE executes cleanly on core queries
      const explainMsg = await pg.query(
        `EXPLAIN ANALYZE SELECT id, role, content, created_at FROM mizan_messages
         WHERE conversation_id = '55555555-5555-4555-8555-555555555552'
         ORDER BY created_at DESC, id DESC LIMIT 12;`
      );
      const explainMeal = await pg.query(
        `EXPLAIN ANALYZE SELECT id, name, calories, created_at FROM mizan_meals
         WHERE user_id = '11111111-1111-4111-8111-111111111111' AND logged_date = '2025-08-22'
         ORDER BY created_at DESC;`
      );
      expect(explainMsg.rows.length).toBeGreaterThan(0);
      expect(explainMeal.rows.length).toBeGreaterThan(0);
    } finally {
      await pg.close();
    }
  }, 30_000);

  it("applies clean drizzle/0000_init_mizan_schema.sql and cleanly executes rollback without touching legacy foods table", async () => {
    const pg = new PGlite();
    try {
      // Simulate pre-existing legacy foods table
      await pg.exec(`
        CREATE TABLE foods (id TEXT PRIMARY KEY, name_en TEXT NOT NULL);
        INSERT INTO foods VALUES ('apple-green-raw', 'Green Apple');
      `);

      const forwardSql = fs.readFileSync(
        path.resolve(process.cwd(), "drizzle", "0000_init_mizan_schema.sql"),
        "utf8"
      );
      for (const stmt of forwardSql.split("--> statement-breakpoint").map((s) => s.trim()).filter(Boolean)) {
        await pg.exec(stmt);
      }

      const tables = await pg.query<{ table_name: string }>(
        `SELECT table_name FROM information_schema.tables
         WHERE table_schema = 'public' AND table_name LIKE 'mizan_%' ORDER BY table_name;`
      );
      expect(tables.rows.map((r) => r.table_name)).toEqual([
        "mizan_conversations",
        "mizan_guest_sessions",
        "mizan_meals",
        "mizan_messages",
        "mizan_profiles",
        "mizan_rate_limits",
        "mizan_sessions",
        "mizan_users",
      ]);

      // Execute rollback SQL and verify all 8 mizan_* tables dropped while `foods` remains intact
      const rollbackSql = fs.readFileSync(
        path.resolve(process.cwd(), "drizzle", "rollback", "0000_init_mizan_schema.down.sql"),
        "utf8"
      );
      await pg.exec(rollbackSql);

      const afterRollback = await pg.query<{ table_name: string }>(
        `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name;`
      );
      expect(afterRollback.rows.map((r) => r.table_name)).toEqual(["foods"]);

      const foodsCheck = await pg.query<{ count: number }>(`SELECT COUNT(*)::int AS count FROM foods;`);
      expect(foodsCheck.rows[0].count).toBe(1);
    } finally {
      await pg.close();
    }
  }, 30_000);

  it("verifies INSERT, UPDATE, SELECT ordering, timezone consistency (UTC / Asia/Beirut / America/New_York), and nullable partial-migration recovery for mizan_meals.created_at", async () => {
    const pg = new PGlite();
    try {
      await seedPreDrizzleDatabase(pg);

      // Simulate an interrupted prior migration where created_at was added nullable with NULL values
      await pg.exec(`ALTER TABLE mizan_meals ADD COLUMN created_at TIMESTAMP;`);

      const execSql = makeExecutor(pg);
      await reconcileExistingDatabase(execSql, process.cwd());

      // 1. Verify column was converted from naive TIMESTAMP -> TIMESTAMPTZ NOT NULL DEFAULT NOW()
      //    and historical logged_at values were backfilled for the NULL rows
      const meta = await pg.query<{ data_type: string; is_nullable: string; column_default: string }>(
        `SELECT data_type, is_nullable, column_default FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'mizan_meals' AND column_name = 'created_at';`
      );
      expect(meta.rows[0].data_type).toBe("timestamp with time zone");
      expect(meta.rows[0].is_nullable).toBe("NO");
      expect(meta.rows[0].column_default).toContain("now()");

      // 2. INSERT under Asia/Beirut timezone WITHOUT specifying created_at -> auto-populates TIMESTAMPTZ
      await pg.exec(`SET TIME ZONE 'Asia/Beirut';`);
      const beforeInsert = Date.now() - 5_000;
      const inserted = await pg.query<{ id: string; created_at: Date }>(
        `INSERT INTO mizan_meals (user_id, name, calories, protein, carbs, fat, logged_date)
         VALUES ('11111111-1111-4111-8111-111111111111', 'Beirut Lunch Plate', 540, 38, 45, 18, '2026-12-27')
         RETURNING id, created_at;`
      );
      const afterInsert = Date.now() + 5_000;
      const insertedId = inserted.rows[0].id;
      const insertedUtcIso = new Date(inserted.rows[0].created_at).toISOString();
      expect(new Date(insertedUtcIso).getTime()).toBeGreaterThanOrEqual(beforeInsert);
      expect(new Date(insertedUtcIso).getTime()).toBeLessThanOrEqual(afterInsert);

      // 3. Read back the exact same row under America/New_York and UTC -> identical UTC instant
      await pg.exec(`SET TIME ZONE 'America/New_York';`);
      const nyRead = await pg.query<{ created_at: Date }>(
        `SELECT created_at FROM mizan_meals WHERE id = $1;`,
        [insertedId]
      );
      await pg.exec(`SET TIME ZONE 'UTC';`);
      const utcRead = await pg.query<{ created_at: Date }>(
        `SELECT created_at FROM mizan_meals WHERE id = $1;`,
        [insertedId]
      );
      expect(new Date(nyRead.rows[0].created_at).toISOString()).toBe(insertedUtcIso);
      expect(new Date(utcRead.rows[0].created_at).toISOString()).toBe(insertedUtcIso);

      // 4. UPDATE an existing historical meal -> updates macros while preserving exact historical created_at
      await pg.query(
        `UPDATE mizan_meals SET calories = 510, source = 'estimate'
         WHERE id = '66666666-6666-4666-8666-666666666661';`
      );
      const updated = await pg.query<{ calories: number; source: string; created_at: Date }>(
        `SELECT calories, source, created_at FROM mizan_meals
         WHERE id = '66666666-6666-4666-8666-666666666661';`
      );
      expect(updated.rows[0].calories).toBe(510);
      expect(updated.rows[0].source).toBe("estimate");
      expect(new Date(updated.rows[0].created_at).toISOString()).toBe("2025-03-14T07:45:12.000Z");

      // 5. SELECT ORDER BY created_at DESC (matching GET /api/meals & GET /api/dashboard)
      const ordered = await pg.query<{ id: string; name: string; created_at: Date }>(
        `SELECT id, name, created_at FROM mizan_meals
         WHERE user_id = '11111111-1111-4111-8111-111111111111'
         ORDER BY created_at DESC;`
      );
      expect(ordered.rows.map((r) => r.name)).toEqual([
        "Beirut Lunch Plate",
        "Boiled Chicken Breast",
        "Breakfast Manousheh",
      ]);
      expect(new Date(ordered.rows[1].created_at).toISOString()).toBe("2025-08-22T13:20:05.000Z");
      expect(new Date(ordered.rows[2].created_at).toISOString()).toBe("2025-03-14T07:45:12.000Z");
    } finally {
      await pg.close();
    }
  }, 30_000);

  it("applies 0001_sports_activity_streak.sql cleanly on top of 0000, enforces unique activity/achievement constraints, preserves foods & meals, and cleanly rolls back", async () => {
    const pg = new PGlite();
    try {
      await pg.exec(`
        CREATE TABLE foods (id TEXT PRIMARY KEY, name_en TEXT NOT NULL);
        INSERT INTO foods VALUES ('chicken-breast', 'Chicken Breast');
      `);

      const applyMigrationFile = async (fileName: string) => {
        const sqlText = fs.readFileSync(path.resolve(process.cwd(), "drizzle", fileName), "utf8");
        for (const stmt of sqlText.split("--> statement-breakpoint").map((s) => s.trim()).filter(Boolean)) {
          await pg.exec(stmt);
        }
      };

      await applyMigrationFile("0000_init_mizan_schema.sql");
      await applyMigrationFile("0001_sports_activity_streak.sql");

      // Insert user + sports profile + daily activity + summary + achievement
      await pg.exec(`
        INSERT INTO mizan_users (id, name, email, role)
        VALUES ('11111111-1111-4111-8111-111111111111', 'Athlete Test', 'athlete@example.com', 'USER');

        INSERT INTO mizan_profiles (user_id, primary_sport, secondary_sports, training_intensity, timezone, target_weight_kg)
        VALUES ('11111111-1111-4111-8111-111111111111', 'football', '["running","swimming"]'::jsonb, 'high', 'Asia/Beirut', 74);

        INSERT INTO mizan_daily_activities (user_id, activity_date, category, activity_type, duration_minutes, intensity)
        VALUES ('11111111-1111-4111-8111-111111111111', '2026-06-15', 'sport_training', 'Football Training', 60, 'high');

        INSERT INTO mizan_user_achievements (user_id, achievement_code, title_en, title_ar)
        VALUES ('11111111-1111-4111-8111-111111111111', 'first_full_day', 'First Full Day', 'أول يوم مكتمل');
      `);

      // Duplicate (user_id, activity_date, category) MUST be rejected by unique index
      await expect(
        pg.query(
          `INSERT INTO mizan_daily_activities (user_id, activity_date, category, activity_type)
           VALUES ('11111111-1111-4111-8111-111111111111', '2026-06-15', 'sport_training', 'Duplicate Football');`
        )
      ).rejects.toThrow();

      // Duplicate (user_id, achievement_code) MUST be rejected by unique index
      await expect(
        pg.query(
          `INSERT INTO mizan_user_achievements (user_id, achievement_code, title_en, title_ar)
           VALUES ('11111111-1111-4111-8111-111111111111', 'first_full_day', 'Dup', 'مكرر');`
        )
      ).rejects.toThrow();

      // Rollback 0001 cleanly while preserving 0000 tables & legacy foods
      const down0001 = fs.readFileSync(
        path.resolve(process.cwd(), "drizzle", "rollback", "0001_sports_activity_streak.down.sql"),
        "utf8"
      );
      await pg.exec(down0001);

      const remainingTables = await pg.query<{ table_name: string }>(
        `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name;`
      );
      expect(remainingTables.rows.map((r) => r.table_name)).not.toContain("mizan_daily_activities");
      expect(remainingTables.rows.map((r) => r.table_name)).toContain("foods");
      expect(remainingTables.rows.map((r) => r.table_name)).toContain("mizan_users");
      expect(remainingTables.rows.map((r) => r.table_name)).toContain("mizan_profiles");
    } finally {
      await pg.close();
    }
  }, 30_000);
});
