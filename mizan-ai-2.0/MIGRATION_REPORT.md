# MIZANA AI 2.0 — Database Migration Report

**Date:** 2026-12-27  
**Tooling:** Drizzle ORM `^0.45.4`, Drizzle Kit `0.30.5`, PostgreSQL 16 (isolated local verification via `@electric-sql/pglite` — ZERO Neon production connection made)  
**Config:** [drizzle.config.ts](file:///c:/Users/Laptop%20Pro/Downloads/mizan-ai-2.0/mizan-ai-2.0/drizzle.config.ts)  
**Schema:** [src/db/schema.ts](file:///c:/Users/Laptop%20Pro/Downloads/mizan-ai-2.0/mizan-ai-2.0/src/db/schema.ts)  
**Generated Migration:** [drizzle/0000_init_mizan_schema.sql](file:///c:/Users/Laptop%20Pro/Downloads/mizan-ai-2.0/mizan-ai-2.0/drizzle/0000_init_mizan_schema.sql)  
**Rollback Script:** [drizzle/rollback/0000_init_mizan_schema.down.sql](file:///c:/Users/Laptop%20Pro/Downloads/mizan-ai-2.0/mizan-ai-2.0/drizzle/rollback/0000_init_mizan_schema.down.sql)  
**Pre-Drizzle Reconciliation Script:** [scripts/baseline-existing-db.ts](file:///c:/Users/Laptop%20Pro/Downloads/mizan-ai-2.0/mizan-ai-2.0/scripts/baseline-existing-db.ts)  
**Automated Isolated PostgreSQL 16 Test Suite:** [tests/migration-baseline-pglite.test.ts](file:///c:/Users/Laptop%20Pro/Downloads/mizan-ai-2.0/mizan-ai-2.0/tests/migration-baseline-pglite.test.ts)

---

## 1. Historical `created_at` Backfill & Timezone Idempotency Fix (Remediated)

During Phase 1 inspection of [scripts/baseline-existing-db.ts](file:///c:/Users/Laptop%20Pro/Downloads/mizan-ai-2.0/mizan-ai-2.0/scripts/baseline-existing-db.ts), two subtle data-preservation defects were discovered and fixed before any real DB execution:
1. **`logged_at` Backfill Bug:** Previously, `ALTER TABLE mizan_meals ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()` immediately populated `created_at` with `NOW()`, making the subsequent `UPDATE mizan_meals SET created_at = logged_at AT TIME ZONE 'UTC' WHERE created_at IS NULL` match `0` rows.
   - **Fix:** Wrapped column creation in `DO $$ IF NOT EXISTS (... column_name = 'created_at')`: adds nullable `created_at TIMESTAMPTZ`, inspects `logged_at` column type (`timestamp without time zone` vs `timestamp with time zone`), backfills exact historical `logged_at` timestamps, and then sets `DEFAULT NOW()` and `NOT NULL`.
2. **Re-Run Timezone Shift Risk:** Previously, `ALTER COLUMN ... TYPE TIMESTAMPTZ USING ... AT TIME ZONE 'UTC'` ran unconditionally on `mizan_users.created_at` and `mizan_sessions.{expires_at,created_at}`, which could shift timestamps on re-run under a non-UTC PostgreSQL session timezone.
   - **Fix:** Guarded each `ALTER COLUMN TYPE` with `AND data_type = 'timestamp without time zone'` so repeated runs are 100% no-ops under any timezone.

---

## 2. Verification Matrix (Isolated PostgreSQL 16 vs. Target Staging Neon)

| Test | Environment | Status | Evidence |
|---|---|---|---|
| `npx drizzle-kit check` | Local sandbox | **PASS** | `Everything's fine` (`tablesFilter: ["mizan_*"]`). |
| Pre-Drizzle Historical Data Reconciliation & `logged_at` Backfill | Isolated local PostgreSQL 16 (`PGlite`, zero Neon connection) | **PASS** | Verified 3 historical meals (`2025-03-14T07:45:12Z`, `2025-08-22T13:20:05Z`, `2026-01-01T19:00:00Z`) preserved byte-for-byte in `created_at`; legacy `foods` (3 rows), `mizan_users`, `mizan_messages` untouched; orphaned `guest_session_id` nulled; valid `guest_session_id` kept; FK, role `CHECK`, per-user `mizan_meals_user_idempotency_uq`, and all 5 new indexes verified. |
| 3× Repeated Execution & Non-UTC Timezone Idempotency (`America/New_York`) | Isolated local PostgreSQL 16 (`PGlite`) | **PASS** | Runs 2 & 3 returned `baselineInserted: false`, `drizzle.__drizzle_migrations` remained exactly `1` row, and timestamps remained bit-for-bit identical (`0` timezone drift). |
| Clean Forward (`0000_init_mizan_schema.sql`) + Rollback (`0000_init_mizan_schema.down.sql`) | Isolated local PostgreSQL 16 (`PGlite`) | **PASS** | All 8 `mizan_*` tables created and cleanly rolled back while pre-existing legacy `foods` table remained 100% intact. |
| `EXPLAIN ANALYZE` on `mizan_messages` & `mizan_meals` | Isolated local PostgreSQL 16 (`PGlite`) | **PASS** | Executed cleanly against reconciled schema. |
| Staging Neon Branch Reconciliation (`baseline-existing-db.ts` + `db:migrate` + `drizzle-kit check`) | Target Staging Neon Branch | **BLOCKED (Not Executed)** | Strictly withheld per instruction ("Do not connect to Neon production; do not run `npm run db:migrate` against any real database"). **BLK-002 remains BLOCKED** until executed on a confirmed, snapshotted staging Neon branch. |

---

## 3. Safe Operator Runbook for Verified Staging Neon Branch

1. Confirm `DATABASE_URL` points to a **separate staging Neon branch** (NOT production) and create a Neon snapshot.
2. Run read-only pre-checks (`SELECT role, COUNT(*) FROM mizan_users GROUP BY role;`).
3. Execute:
   ```bash
   cd mizan-ai-2.0
   npx tsx scripts/baseline-existing-db.ts
   npm run db:migrate
   npx drizzle-kit check
   ```
4. Verify `mizan_meals.created_at`, `drizzle.__drizzle_migrations`, legacy `foods` row count (`572`), and `EXPLAIN ANALYZE`.
