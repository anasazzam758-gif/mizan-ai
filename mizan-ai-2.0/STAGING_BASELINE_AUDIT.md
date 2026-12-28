# MIZANA AI 2.0 — Staging Database Baseline Audit (Phase 2 — Read-Only)

**Date:** 2026-12-28  
**Phase:** PHASE 2 ONLY — Pre-Migration Read-Only Database Baseline Audit  
**Target Verified:** Neon Staging Branch **`br-cool-night-bhiaswjm`** (`ep-summer-sound-bhns09ba-pooler.c-10.eu-central-1.aws.neon.tech`)  
**Project ID:** `hidden-hat-52480785` | **Database:** `neondb` | **Engine:** `PostgreSQL 18.7 (70668ff2)` | **Timezone:** `GMT`  
**Safety Confirmation:** **100% Read-Only (`SELECT` queries only).** Zero write queries, zero migrations executed, zero PII or credentials exposed, and **Production (`ep-icy-river-bh25nji4-pooler`) was NOT contacted**.

---

## 1. Actual Staging Database Inventory

### 1.1 PostgreSQL Schemas (2 non-system schemas)
- `public` — `42` base tables (`8` Mizan 2.0 Drizzle tables + `1` legacy/extra `mizan_ai_messages` table + `1` shared `foods` catalog + `32` legacy Mizan 1.0 tables)
- `drizzle` — `1` migration tracking table (`drizzle.__drizzle_migrations`)

### 1.2 Active Mizan 2.0 & `mizan_*` Tables Inventory (9 tables in `public`)

| Table | Row Count | Columns Count | Primary Key | Foreign Keys | Secondary / Unique Indexes | `created_at` / Timestamp Type |
|---|---|---|---|---|---|---|
| `mizan_users` | `2` | `9` | `id (uuid)` | None | `email` (UNIQUE), `google_id` (UNIQUE) | `created_at`, `updated_at`: **`timestamptz NOT NULL DEFAULT now()`** |
| `mizan_sessions` | `0` | `5` | `id (uuid)` | `user_id → mizan_users(id) ON DELETE CASCADE` | `token_hash` (UNIQUE), `mizan_sessions_user_idx`, `mizan_sessions_expires_idx` | `expires_at`, `created_at`: **`timestamptz NOT NULL`** |
| `mizan_profiles` | `0` | `17` | `user_id (uuid)` | `user_id → mizan_users(id) ON DELETE CASCADE` | None (PK only) | `updated_at`: **`timestamptz NOT NULL DEFAULT now()`** |
| `mizan_guest_sessions` | `0` | `6` | `id (uuid)` | `claimed_by_user_id → mizan_users(id) ON DELETE SET NULL` | `token_hash` (UNIQUE), `mizan_guest_expires_idx` | `created_at`, `expires_at`: **`timestamptz NOT NULL`** |
| `mizan_conversations` | `2` | `6` | `id (uuid)` | `user_id → mizan_users(id) CASCADE`; `guest_session_id → mizan_guest_sessions(id) SET NULL` | `mizan_conv_user_idx`, `mizan_conv_user_updated_idx`, `mizan_conv_guest_idx` | `created_at`, `updated_at`: **`timestamptz NOT NULL DEFAULT now()`** |
| `mizan_messages` | `8` | `7` | `id (uuid)` | `conversation_id → mizan_conversations(id) ON DELETE CASCADE` | `mizan_msg_conv_idx`, `mizan_msg_conv_created_idx` | `created_at`: **`timestamptz NOT NULL DEFAULT now()`** |
| `mizan_meals` | `0` | `16` | `id (uuid)` | `user_id → mizan_users(id) ON DELETE CASCADE` | `mizan_meals_user_date_idx`, `mizan_meals_user_idempotency_uq (user_id, idempotency_key)` | `created_at`: **`timestamptz NOT NULL DEFAULT now()`**; legacy `logged_at`: `timestamp NOT NULL DEFAULT now()` |
| `mizan_rate_limits` | `0` | `3` | `key (text)` | None | `mizan_rate_limits_reset_idx` | `reset_at`: **`timestamptz NOT NULL`** |
| `mizan_ai_messages` *(extra/legacy)* | **`5`** | `6` | `id (uuid)` | `user_id → mizan_users(id) ON DELETE CASCADE` | None (PK only) | `created_at`: `timestamp without time zone NOT NULL DEFAULT now()` |

### 1.3 Shared `foods` Catalog & Legacy Mizan 1.0 Tables (33 tables in `public`)

- **`public.foods` (`572` rows, `48` columns):**
  - Verified (`is_estimated = false`): **`345`**
  - Estimated (`is_estimated = true`): **`227`**
  - Rows with `calories_kcal IS NULL`: **`7`** *(strictly preserved as `NULL`, never coerced to `0` by `food-engine.ts`)*
  - Core columns used by `src/lib/nutrition/food-engine.ts` (`id`, `name_en`, `name_ar`, `calories_kcal`, `protein_g`, `carbs_g`, `fat_g`, `fiber_g`, `serving_grams`, `serving_unit_en`, `serving_unit_ar`, `is_estimated`, `nutrition_data_status`, `alt_names_ar`, `alt_names_en`, `search_keywords`) are all present.
- **Other legacy Mizan 1.0 tables with non-zero rows:**
  - `food_pairings` (`30`), `users` (`6`), `notification_preferences` (`6`), `rate_limits` (`4`), `sessions` (`3`), `challenges` (`3`).
- **Other legacy Mizan 1.0 tables with `0` rows (`26` tables):**
  - `accounts`, `ai_conversations`, `ai_messages`, `ai_usage_quotas`, `audit_logs`, `challenge_participants`, `community_posts`, `error_reports`, `food_budgets`, `food_expenses`, `habit_points_ledger`, `meal_log_items`, `meal_logs`, `meal_plan_items`, `meal_plans`, `notifications`, `recipe_ingredients`, `recipes`, `system_settings`, `user_ai_memories`, `user_food_submissions`, `user_profiles`, `verification_tokens`, `water_logs`, `weight_logs`, `workout_logs`.

### 1.4 Existing PostgreSQL Enums (12 enums in `public` — all belonging to legacy Mizan 1.0 tables)
`app_locale`, `biological_sex`, `budget_period`, `confidence_level`, `currency_code`, `fitness_goal`, `food_state`, `meal_category`, `pairing_type`, `review_status`, `user_role` (`USER, MODERATOR, ADMIN, SUPER_ADMIN`), `workout_intensity`.

---

## 2. Expected Drizzle Schema Inventory

Source of truth: [src/db/schema.ts](file:///c:/Users/Laptop%20Pro/Downloads/mizan-ai-2.0/mizan-ai-2.0/src/db/schema.ts), [drizzle.config.ts](file:///c:/Users/Laptop%20Pro/Downloads/mizan-ai-2.0/mizan-ai-2.0/drizzle.config.ts), and [drizzle/0000_init_mizan_schema.sql](file:///c:/Users/Laptop%20Pro/Downloads/mizan-ai-2.0/mizan-ai-2.0/drizzle/0000_init_mizan_schema.sql).

- **Tables Filter:** `tablesFilter: ["mizan_*"]` (intended to isolate Mizan 2.0 tables from `foods` and legacy Mizan 1.0 tables).
- **Expected Tables (`8`):** `mizan_users`, `mizan_sessions`, `mizan_profiles`, `mizan_guest_sessions`, `mizan_conversations`, `mizan_messages`, `mizan_meals`, `mizan_rate_limits`.
- **Expected Enums:** `0` PostgreSQL enums in Mizan 2.0 Drizzle schema (uses `text` + `CHECK` constraint `mizan_users_role_chk` for roles).
- **Expected Foreign Keys (`7`):** All 7 FKs matching `mizan_sessions`, `mizan_profiles`, `mizan_guest_sessions`, `mizan_conversations` (2 FKs), `mizan_messages`, `mizan_meals`.
- **Expected Non-PK Indexes (`11`):**
  - `mizan_sessions_user_idx`, `mizan_sessions_expires_idx`
  - `mizan_guest_expires_idx`
  - `mizan_conv_user_idx`, `mizan_conv_user_updated_idx`, `mizan_conv_guest_idx`
  - `mizan_msg_conv_idx`, `mizan_msg_conv_created_idx`
  - `mizan_meals_user_date_idx`, `mizan_meals_user_idempotency_uq` (UNIQUE)
  - `mizan_rate_limits_reset_idx`
- **Expected CHECK Constraints (`1`):** `mizan_users_role_chk` (`role IN ('USER', 'MODERATOR', 'ADMIN', 'SUPER_ADMIN')`).

---

## 3. Differences Between Actual Staging DB and Expected Drizzle Schema

| Category | Status | Exact Difference & Technical Impact |
|---|---|---|
| **Missing Tables** | **NONE (`0`)** | All `8` Drizzle tables exist in Staging. |
| **Unexpected `mizan_*` Table** | **1 FOUND (`mizan_ai_messages`)** | `public.mizan_ai_messages` (`5` rows, FK → `mizan_users(id)`) matches `tablesFilter: ["mizan_*"]` but is NOT in `src/db/schema.ts`. **CRITICAL WARNING:** Running `drizzle-kit push` or `drizzle-kit generate` against live DB could propose dropping `mizan_ai_messages` and deleting its `5` rows. `npm run db:migrate` is safe because it only runs committed SQL files. |
| **Missing Columns** | **NONE (`0`)** | Every column defined in `src/db/schema.ts` exists on all `8` tables, including `mizan_meals.created_at` (`timestamptz NOT NULL DEFAULT now()`). |
| **Extra Legacy Columns** | **3 FOUND (Non-breaking)** | `mizan_users.daily_calorie_target` (`integer NOT NULL DEFAULT 2000`), `mizan_meals.grams` (`integer NOT NULL DEFAULT 100`), and `mizan_meals.logged_at` (`timestamp NOT NULL DEFAULT now()`). All 3 have `DEFAULT` values, so Drizzle `INSERT`s succeed safely without referencing them. |
| **Column Type / Default Mismatches** | **4 FOUND (Low runtime risk, document for future cleanup)** | On `mizan_meals`: `calories` is `integer` (no default) in Staging vs `real DEFAULT 0` in `schema.ts`; `protein`, `carbs`, `fat` are `real NOT NULL` (no default) in Staging vs `real NOT NULL DEFAULT 0` in `schema.ts`. Currently safe because `POST /api/meals` and `PATCH /api/meals/[id]` both always pass `Math.round(calories)` (integer) and explicit `protein`/`carbs`/`fat` values. |
| **Missing Enums / Roles** | **NONE (`0`)** | `mizan_users_role_chk` matches all 4 DB roles (`USER`, `MODERATOR`, `ADMIN`, `SUPER_ADMIN`). Legacy `public.user_role` enum also has the exact same 4 values. |
| **Missing Indexes** | **NONE (`0`)** | All `11` expected secondary/unique indexes exist (including `mizan_meals_user_idempotency_uq` and all 5 performance/expiry indexes). Old global `mizan_meals_idempotency_key_key` is already absent. |
| **Missing Foreign Keys** | **NONE (`0`)** | All `7` expected FKs exist with matching `ON DELETE CASCADE` / `ON DELETE SET NULL` actions. (Minor naming delta: pre-Drizzle auto-named FKs use `*_fkey` instead of Drizzle's `*_fk`, functionally identical.) |
| **Constraint Inconsistencies** | **NONE (`0` functional)** | All PKs, UNIQUEs (`email`, `google_id`, `token_hash`), `NOT NULL`s, and `mizan_users_role_chk` match expected behavior. |
| **Migration History** | **ALREADY BASELINED (MATCHES 100%)** | `drizzle.__drizzle_migrations` already has row `id = 1` with SHA-256 hash `5419db5885d4d9feab0a3c4c180111cd01415128a7c452ee93fdae7a7107aa0a`, matching local `drizzle/0000_init_mizan_schema.sql` byte-for-byte. |

---

## 4. Existing Data Preservation Risks

| Dataset / Table | Current Count | Risk Level | Preservation Analysis |
|---|---|---|---|
| `public.foods` | **`572` rows** (`345` verified, `227` estimated, `7` null calories) | **HIGH VALUE / PROTECTED** | Outside `mizan_*` filter; untouched by `baseline-existing-db.ts` and `db:migrate`. Must verify `572` rows before & after Phase 3. |
| `public.mizan_ai_messages` | **`5` rows** | **MEDIUM RISK IF `push` USED** | Matches `mizan_*` filter while absent from `schema.ts`. **NEVER run `drizzle-kit push`** — only run `baseline-existing-db.ts` and `npm run db:migrate`. |
| `public.mizan_users` | **`2` rows** (`1 SUPER_ADMIN`, `1 USER`) | **LOW RISK** | `0` invalid roles, `0` null `created_at`, already `timestamptz`. |
| `public.mizan_conversations` | **`2` rows** | **LOW RISK** | `0` orphaned `guest_session_id` references (`FK` already active). |
| `public.mizan_messages` | **`8` rows** | **LOW RISK** | Already `timestamptz`, indexed by `(conversation_id, created_at)`. |
| `public.mizan_meals` | **`0` rows** | **ZERO HISTORICAL LOSS RISK** | `0` existing meal rows on Staging (`created_at` already `timestamptz NOT NULL DEFAULT now()`; `0` duplicate idempotency keys). |
| Legacy Mizan 1.0 tables (`32` tables) | `52` total rows across `6` tables | **PROTECTED** | Outside `mizan_*` filter; completely untouched by all Mizan 2.0 scripts. |

---

## 5. Migration History Analysis

- **Table Checked:** `drizzle.__drizzle_migrations`
- **Existing Records (`1` row):**
  - `id`: `1`
  - `hash`: `5419db5885d4d9feab0a3c4c180111cd01415128a7c452ee93fdae7a7107aa0a`
  - `created_at`: `1798387323855` (matches `drizzle/meta/_journal.json` `entries[0].when`)
- **Exact Hash Verification:**
  - Local `drizzle/0000_init_mizan_schema.sql` SHA-256 = `5419db5885d4d9feab0a3c4c180111cd01415128a7c452ee93fdae7a7107aa0a`
  - **Exact Match:** **`true`**
- **What This Means for Phase 3:**
  - Running `npx tsx scripts/baseline-existing-db.ts` against Staging with `.env.staging.local` will verify idempotency as a safe **no-op** (`Baseline Drizzle migration (0000_init_mizan_schema) already recorded.`) without modifying timestamps, constraints, or row counts.
  - Running `npm run db:migrate` against Staging will see `0000_init_mizan_schema` already applied and cleanly succeed with `0` pending destructive operations.
  - Running `npx drizzle-kit check` will validate local migration snapshots cleanly.

---

## 6. Role & Authorization Audit

- **Application RBAC Hierarchy ([src/lib/auth/session.ts](file:///c:/Users/Laptop%20Pro/Downloads/mizan-ai-2.0/mizan-ai-2.0/src/lib/auth/session.ts)):**
  - `GUEST (0)` → isolated in `mizan_guest_sessions` (never stored in `mizan_users`)
  - `USER (1)` → default `mizan_users.role`
  - `MODERATOR (2)` → `isModeratorOrAbove()`
  - `ADMIN (3)` → `isAdminRole()` (required for `/api/admin/*`)
  - `SUPER_ADMIN (4)` → `isSuperAdmin()`
- **Database Enforcement (`mizan_users_role_chk`):**
  - `CHECK ((role = ANY (ARRAY['USER'::text, 'MODERATOR'::text, 'ADMIN'::text, 'SUPER_ADMIN'::text])))`
- **Actual Staging `mizan_users` Role Distribution (Aggregated — Zero PII):**
  - `SUPER_ADMIN`: `1`
  - `USER`: `1`
  - Invalid / `NULL` roles: **`0`**

---

## 7. Recommended Migration Sequence for Phase 3 (Awaiting Explicit Approval)

1. Explicitly load `.env.staging.local` into the execution environment and assert `host === 'ep-summer-sound-bhns09ba-pooler.c-10.eu-central-1.aws.neon.tech'` and `neon.branch_id === 'br-cool-night-bhiaswjm'` (NEVER `.env.local` / Production).
2. Execute non-destructive idempotency & migration sequence against Staging ONLY:
   - `npx tsx scripts/baseline-existing-db.ts`
   - `npm run db:migrate`
   - `npx drizzle-kit check`
3. Proceed to Phase 4 post-migration verification (`mizan_meals.created_at` metadata + `INSERT`/`UPDATE`/`SELECT` smoke verification or read-only checks, `foods` count = `572`, `mizan_ai_messages` count = `5`, `mizan_users` = `2`, `mizan_conversations` = `2`, `mizan_messages` = `8`, and `EXPLAIN ANALYZE` on `mizan_messages` & `mizan_meals`).
4. **NEVER** run `drizzle-kit push` (protects `mizan_ai_messages` and extra legacy columns).

---

## 8. Unresolved Questions & Risks

1. **`public.mizan_ai_messages` (`5` rows):** Confirm whether this legacy table should be kept permanently as read-only archive (if so, update `drizzle.config.ts` `tablesFilter` in a future PR to list the exact 8 managed tables instead of wildcard `"mizan_*"` so `drizzle-kit generate` never attempts to drop `mizan_ai_messages`).
2. **`mizan_meals.calories` (`integer` vs `real`):** Currently harmless because API routes round to integers via `Math.round()`, and `mizan_meals` has `0` rows on Staging. Decide later whether to align `mizan_meals.calories` to `real DEFAULT 0` (and add `DEFAULT 0` to `protein`/`carbs`/`fat`) via a future versioned migration `0001_*`, or align `schema.ts` to `integer`.
3. **Zero Existing Rows in `mizan_meals` on Staging:** Because Staging currently has `0` rows in `mizan_meals`, historical `logged_at` → `created_at` backfill was already proven on isolated PostgreSQL 16 (`PGlite`, `3/3 PASS`), and Phase 4 on Staging will verify column type (`TIMESTAMPTZ NOT NULL DEFAULT now()`), zero data loss across all populated tables (`foods=572`, `mizan_messages=8`, `mizan_ai_messages=5`, `mizan_users=2`, `mizan_conversations=2`), and `EXPLAIN ANALYZE` index plans.
4. **Playwright Journey 10 (Admin Food CRUD) in Phase 5:** Requires `E2E_ADMIN_EMAIL` / `E2E_ADMIN_PASSWORD` matching the existing `SUPER_ADMIN` user in Staging (otherwise J10 skips cleanly unless credentials are provided).
