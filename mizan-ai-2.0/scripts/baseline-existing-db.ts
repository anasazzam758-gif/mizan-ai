import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import { neon } from "@neondatabase/serverless";

export type SqlExecutor = (
  query: string,
  params?: unknown[]
) => Promise<Record<string, unknown>[]>;

export interface ReconcileResult {
  migrationTag: string;
  migrationHash: string;
  baselineInserted: boolean;
}

/**
 * Non-destructive, idempotent reconciliation for pre-Drizzle PostgreSQL databases
 * originally initialized via scripts/init-db.ts.
 *
 * - Preserves historical `mizan_meals.logged_at` timestamps when adding `created_at`.
 * - Converts naive `timestamp` columns to `timestamptz` ONLY if not already `timestamptz`
 *   (safe & idempotent under any PostgreSQL session timezone).
 * - Replaces table-wide `idempotency_key` uniqueness with per-user `(user_id, idempotency_key)`.
 * - Adds FK on `mizan_conversations.guest_session_id`, role CHECK on `mizan_users`,
 *   and performance/expiry indexes.
 * - Registers `0000_init_mizan_schema` in `drizzle.__drizzle_migrations` idempotently.
 * - NEVER drops/truncates tables or touches legacy tables (e.g., `foods`).
 */
export async function reconcileExistingDatabase(
  execSql: SqlExecutor,
  projectRoot = process.cwd()
): Promise<ReconcileResult> {
  // 1. Add or reconcile mizan_meals.created_at while preserving historical logged_at values
  await execSql(`
    DO $$
    DECLARE
      logged_at_type TEXT;
      created_at_type TEXT;
    BEGIN
      SELECT data_type INTO created_at_type
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'mizan_meals' AND column_name = 'created_at';

      IF created_at_type IS NULL THEN
        ALTER TABLE mizan_meals ADD COLUMN created_at TIMESTAMPTZ;
        created_at_type := 'timestamp with time zone';
      ELSIF created_at_type = 'timestamp without time zone' THEN
        ALTER TABLE mizan_meals
          ALTER COLUMN created_at TYPE TIMESTAMPTZ USING created_at AT TIME ZONE 'UTC';
      END IF;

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
    END $$;
  `);

  // 2. Align naive timestamp columns to TIMESTAMPTZ losslessly (guarded so re-runs never shift values)
  await execSql(`
    DO $$
    BEGIN
      IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'mizan_users'
          AND column_name = 'created_at'
          AND data_type = 'timestamp without time zone'
      ) THEN
        ALTER TABLE mizan_users
          ALTER COLUMN created_at TYPE TIMESTAMPTZ USING created_at AT TIME ZONE 'UTC';
      END IF;

      IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'mizan_sessions'
          AND column_name = 'expires_at'
          AND data_type = 'timestamp without time zone'
      ) THEN
        ALTER TABLE mizan_sessions
          ALTER COLUMN expires_at TYPE TIMESTAMPTZ USING expires_at AT TIME ZONE 'UTC';
      END IF;

      IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'mizan_sessions'
          AND column_name = 'created_at'
          AND data_type = 'timestamp without time zone'
      ) THEN
        ALTER TABLE mizan_sessions
          ALTER COLUMN created_at TYPE TIMESTAMPTZ USING created_at AT TIME ZONE 'UTC';
      END IF;
    END $$;
  `);

  // 3. Replace global idempotency_key unique constraint with per-user composite unique index
  await execSql(`ALTER TABLE mizan_meals DROP CONSTRAINT IF EXISTS mizan_meals_idempotency_key_key;`);
  await execSql(`DROP INDEX IF EXISTS mizan_meals_idempotency_key_key;`);
  await execSql(
    `CREATE UNIQUE INDEX IF NOT EXISTS mizan_meals_user_idempotency_uq ON mizan_meals (user_id, idempotency_key);`
  );

  // 4. Nullify dangling guest_session_id values (if any) and add FK constraint
  await execSql(`
    UPDATE mizan_conversations
    SET guest_session_id = NULL
    WHERE guest_session_id IS NOT NULL
      AND guest_session_id NOT IN (SELECT id FROM mizan_guest_sessions);
  `);
  await execSql(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE table_schema = 'public'
          AND table_name = 'mizan_conversations'
          AND constraint_name = 'mizan_conversations_guest_session_id_mizan_guest_sessions_id_fk'
      ) THEN
        ALTER TABLE mizan_conversations
          ADD CONSTRAINT mizan_conversations_guest_session_id_mizan_guest_sessions_id_fk
          FOREIGN KEY (guest_session_id) REFERENCES mizan_guest_sessions(id) ON DELETE SET NULL;
      END IF;
    END $$;
  `);

  // 5. Add role CHECK constraint on mizan_users
  await execSql(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE table_schema = 'public'
          AND table_name = 'mizan_users'
          AND constraint_name = 'mizan_users_role_chk'
      ) THEN
        ALTER TABLE mizan_users
          ADD CONSTRAINT mizan_users_role_chk
          CHECK (role IN ('USER', 'MODERATOR', 'ADMIN', 'SUPER_ADMIN'));
      END IF;
    END $$;
  `);

  // 6. Create missing performance & expiry indexes
  await execSql(
    `CREATE INDEX IF NOT EXISTS mizan_conv_user_updated_idx ON mizan_conversations (user_id, updated_at);`
  );
  await execSql(
    `CREATE INDEX IF NOT EXISTS mizan_guest_expires_idx ON mizan_guest_sessions (expires_at);`
  );
  await execSql(
    `CREATE INDEX IF NOT EXISTS mizan_msg_conv_created_idx ON mizan_messages (conversation_id, created_at);`
  );
  await execSql(
    `CREATE INDEX IF NOT EXISTS mizan_rate_limits_reset_idx ON mizan_rate_limits (reset_at);`
  );
  await execSql(
    `CREATE INDEX IF NOT EXISTS mizan_sessions_expires_idx ON mizan_sessions (expires_at);`
  );

  // 7. Register Drizzle baseline migration 0000_init_mizan_schema idempotently
  const migrationPath = path.resolve(projectRoot, "drizzle", "0000_init_mizan_schema.sql");
  const journalPath = path.resolve(projectRoot, "drizzle", "meta", "_journal.json");
  const migrationSql = fs.readFileSync(migrationPath, "utf8");
  const journal = JSON.parse(fs.readFileSync(journalPath, "utf8"));
  const firstEntry = journal.entries[0];
  const hash = crypto.createHash("sha256").update(migrationSql).digest("hex");

  await execSql(`CREATE SCHEMA IF NOT EXISTS drizzle;`);
  await execSql(`
    CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (
      id SERIAL PRIMARY KEY,
      hash TEXT NOT NULL,
      created_at BIGINT
    );
  `);

  const existing = await execSql(
    `SELECT id FROM drizzle.__drizzle_migrations WHERE hash = $1 LIMIT 1;`,
    [hash]
  );

  let baselineInserted = false;
  if (existing.length === 0) {
    await execSql(
      `INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ($1, $2);`,
      [hash, firstEntry.when]
    );
    baselineInserted = true;
  }

  return {
    migrationTag: String(firstEntry.tag),
    migrationHash: hash,
    baselineInserted,
  };
}

async function main() {
  for (const filename of [".env.local", ".env"]) {
    const fullPath = path.resolve(process.cwd(), filename);
    if (fs.existsSync(fullPath)) {
      dotenv.config({ path: fullPath, override: false });
    }
  }

  const raw = (process.env.DATABASE_URL || "").trim().replace(/^["']|["']$/g, "");
  if (!raw) throw new Error("DATABASE_URL is not configured.");
  const sql = neon(raw);

  console.log("Reconciling existing Mizan 2.0 tables non-destructively...");
  const result = await reconcileExistingDatabase(async (query, params = []) => {
    const rows = await sql.query(query, params);
    return rows as Record<string, unknown>[];
  });

  if (result.baselineInserted) {
    console.log(
      `Recorded baseline Drizzle migration (${result.migrationTag}) in drizzle.__drizzle_migrations.`
    );
  } else {
    console.log(`Baseline Drizzle migration (${result.migrationTag}) already recorded.`);
  }
  console.log("Reconciliation complete. Legacy tables untouched.");
}

const isDirectExecution =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  main().catch((err) => {
    console.error("Baseline reconciliation failed:", err);
    process.exit(1);
  });
}
