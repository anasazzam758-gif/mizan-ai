# MIZANA AI 2.0 — Database Audit Report

**Date:** 2026-12-27  
**Engine:** PostgreSQL (Neon Serverless HTTP via `@neondatabase/serverless` + Drizzle ORM `0.41.0`)

---

## 1. Live Database Inventory (Read-Only Inspection)

Inspected Neon `neondb` (`public` schema) read-only without exposing user PII or secrets:

| Table | Role | Row Count (Observed) | Notes |
|---|---|---|---|
| `foods` | Legacy shared verified/regional food catalog | 572 | 565 with `calories_kcal`, 7 `UNKNOWN / Check Package Label` (`NULL`), 227 regional estimates, 345 official USDA/FAO. |
| `mizan_users` | Mizan 2.0 accounts | 2 | Contained legacy `daily_calorie_target`; `created_at` was `timestamp` (non-tz). |
| `mizan_sessions` | Mizan 2.0 session tokens (SHA-256 hashed) | 0 | Missing `expires_at` index in live DB (added in Drizzle schema & baseline script). |
| `mizan_profiles` | Mizan 2.0 user profiles & macro targets | 0 | 17 columns, PK `user_id` FK → `mizan_users(id) ON DELETE CASCADE`. |
| `mizan_conversations` | User & guest chat threads | 2 | Missing FK on `guest_session_id` in live DB (added in schema & baseline script). |
| `mizan_messages` | Chat messages + JSONB structured cards | 8 | Missing composite `(conversation_id, created_at)` index in live DB. |
| `mizan_meals` | Logged meals | 0 | **CRITICAL DRIFT:** Missing `created_at` column in live DB (had `logged_at` + `grams`); global unique constraint on `idempotency_key` instead of `(user_id, idempotency_key)`. |
| `mizan_guest_sessions` | Guest 3-message quota tracking | 0 | Missing `expires_at` index in live DB. |
| `mizan_rate_limits` | Distributed Neon rate limiter buckets | 0 | Missing from `schema.ts` before remediation; missing `reset_at` index and expired-row pruning. |
| `mizan_ai_messages` | Unused legacy v1 table | — | Untouched (not referenced by Mizan 2.0). |

---

## 2. Critical Database Bugs Discovered & Remediated in Code

### DB-001 (CRITICAL — Fixed in Code): `food-engine.ts` Queried Non-Existent Columns on `foods`
- **Root Cause:** `src/lib/nutrition/food-engine.ts` queried `name`, `calories`, `calories_per_100g`, `protein`, `carbs`, `fat`, `serving_size_grams`, none of which exist in Neon `foods` (actual columns: `name_en`, `name_ar`, `calories_kcal`, `protein_g`, `carbs_g`, `fat_g`, `fiber_g`, `serving_grams`, `alt_names_ar`, `alt_names_en`, `search_keywords`, `is_estimated`, `nutrition_data_status`). Every query failed silently with PostgreSQL `42703` and returned `[]`.
- **Fix:** Rewrote [food-engine.ts](file:///c:/Users/Laptop%20Pro/Downloads/mizan-ai-2.0/mizan-ai-2.0/src/lib/nutrition/food-engine.ts) to query actual columns with Arabic diacritic/hamza/taa-marbouta normalization (`translate(..., 'أإآةى', 'ااهي')`), relevance ordering, `getFoodById()` for server-side meal verification, and strict preservation of `NULL` calories (`hasNutritionData: false`, never coerced to `0`).

### DB-002 (CRITICAL — Schema & Migration Fixed; Live DB Execution Pending Approval): `mizan_meals` Missing `created_at`
- **Root Cause:** `mizan_meals` was created by an earlier v1 table definition with `logged_at` instead of `created_at`; `init-db.ts` omitted `ALTER TABLE mizan_meals ADD COLUMN IF NOT EXISTS created_at`.
- **Fix:** Added `created_at` in `drizzle/0000_init_mizan_schema.sql`, `scripts/baseline-existing-db.ts`, and `scripts/init-db.ts`. **Blocker:** Must run `npx tsx scripts/baseline-existing-db.ts && npm run db:migrate` on the staging/Neon DB before staging launch.

### DB-003 (HIGH — Fixed in Schema/Code): Cross-User `idempotency_key` Unique Collision
- **Fix:** Replaced table-wide `UNIQUE(idempotency_key)` with composite `UNIQUE INDEX mizan_meals_user_idempotency_uq (user_id, idempotency_key)`. Verified on isolated Neon schema `qa_clean_mig_test`.

### DB-004 (MEDIUM — Fixed in Code): Unbounded `mizan_rate_limits` Table Growth & Missing Indexes
- **Fix:** Added `mizan_rate_limits_reset_idx`, opportunistic expired-row cleanup (`DELETE FROM mizan_rate_limits WHERE reset_at < NOW() - INTERVAL '1 hour'`), and composite indexes `mizan_msg_conv_created_idx (conversation_id, created_at)` and `mizan_conv_user_updated_idx (user_id, updated_at)`.

---

## 3. Query Patterns, N+1 Analysis, Transactions & Connection Handling

- **N+1 Analysis:**
  - `POST /api/chat` runs `for (const kw of keywords)` (bounded `<= 6` keywords) calling `searchFoodsInDb(kw, 3)`. This is bounded (max 6 HTTP queries) rather than unbounded N+1, though consolidating into a single parameterized `ANY`/`OR` query is recommended as a future latency optimization.
  - `GET /api/dashboard`, `GET /api/meals`, `GET /api/conversations`, and `GET /api/conversations/[id]` each execute 1–2 bounded queries (no N+1 loops).
- **Concurrency & Atomicity:**
  - Guest message quota (`POST /api/chat`) uses a single atomic `UPDATE mizan_guest_sessions SET message_count = message_count + 1 WHERE id = $1 AND claimed_by_user_id IS NULL AND expires_at > NOW() AND message_count < 3 RETURNING *`.
  - Guest conversation claim (`claimGuestSessionForUser`) uses a single atomic `UPDATE mizan_guest_sessions SET claimed_by_user_id = $1 WHERE token_hash = $2 AND claimed_by_user_id IS NULL AND expires_at > NOW() RETURNING id`, migrating conversations ONLY if the claim row was returned.
  - Rate limiting (`checkRateLimitDistributed`) uses a single atomic `INSERT ... ON CONFLICT (key) DO UPDATE ... RETURNING`.
- **Connection Handling:** Uses `@neondatabase/serverless` HTTP transport (`neon()`), lazily instantiated in `src/db/index.ts` so serverless cold starts and unit tests without `DATABASE_URL` do not crash on import.
- **EXPLAIN ANALYZE / Backup & Restore:**
  - Live `EXPLAIN ANALYZE` against production/Neon tables after applying the new indexes was **BLOCKED** pending staging DB migration execution (permission to modify live Neon DB was declined).
  - Recommended staging check after applying `baseline-existing-db.ts`: run `EXPLAIN ANALYZE` on `SELECT * FROM mizan_messages WHERE conversation_id = $1 ORDER BY created_at DESC, id DESC LIMIT 12` (confirm `Index Scan Backward using mizan_msg_conv_created_idx`) and `SELECT * FROM mizan_meals WHERE user_id = $1 AND logged_date = $2` (confirm `Index Scan using mizan_meals_user_date_idx`).
  - **Backup & Restore:** Neon provides built-in copy-on-write branching and PITR; staging release procedure should snapshot a Neon branch prior to `npm run db:migrate` and verify restore drill on an isolated branch.
