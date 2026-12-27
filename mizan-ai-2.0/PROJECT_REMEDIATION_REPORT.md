# MIZAN AI 2.0 — Project Remediation Report

**Date:** 2026-12-27  
**Deployment Status:** **`BLOCKED FOR STAGING`** *(and `BLOCKED FOR PRODUCTION`)*  
**Scope:** Controlled safe remediation, isolated PostgreSQL 16 migration verification, complete 85-file working-tree audit, and safe Git rebase completion plan. **Zero connections to Neon production; zero real-database migrations executed; zero git history modifications.**

---

## 1. Issue-by-Issue Remediation Register (Preserving Full Audit Trail)

| Issue | Root Cause | Modification | Test | Result | Evidence | Remaining Risk |
|---|---|---|---|---|---|---|
| **DB-BACKFILL-001** | `scripts/baseline-existing-db.ts` ran `ADD COLUMN created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()` before `UPDATE ... WHERE created_at IS NULL`, causing the `UPDATE` to match `0` rows and losing historical `mizan_meals.logged_at` timestamps. | Refactored [scripts/baseline-existing-db.ts](file:///c:/Users/Laptop%20Pro/Downloads/mizan-ai-2.0/mizan-ai-2.0/scripts/baseline-existing-db.ts) to export `reconcileExistingDatabase()` and add `created_at` nullable first, backfill from `logged_at` (type-checked `timestamp` vs `timestamptz`), then set `DEFAULT NOW()` and `NOT NULL`. | [tests/migration-baseline-pglite.test.ts](file:///c:/Users/Laptop%20Pro/Downloads/mizan-ai-2.0/mizan-ai-2.0/tests/migration-baseline-pglite.test.ts) on real PostgreSQL 16 (`PGlite`) | **PASS** | Historical timestamps `2025-03-14T07:45:12.000Z`, `2025-08-22T13:20:05.000Z`, `2026-01-01T19:00:00.000Z` preserved byte-for-byte. | Not yet run against real staging Neon branch (`BLK-002`). |
| **DB-IDEMP-001** | `ALTER COLUMN ... TYPE TIMESTAMPTZ USING ... AT TIME ZONE 'UTC'` ran unconditionally on every execution, risking timezone shift on re-runs under non-UTC session timezones. | Guarded all 3 timestamp `ALTER COLUMN TYPE` statements in [scripts/baseline-existing-db.ts](file:///c:/Users/Laptop%20Pro/Downloads/mizan-ai-2.0/mizan-ai-2.0/scripts/baseline-existing-db.ts) with `AND data_type = 'timestamp without time zone'`. | 3× repeated execution under `SET TIME ZONE 'America/New_York'` in `tests/migration-baseline-pglite.test.ts` | **PASS** | Runs 2 & 3 returned `baselineInserted: false`, `drizzle.__drizzle_migrations` stayed at `1` row, zero timestamp drift. | Must still verify on live staging Neon branch. |
| **DB-ROLLBACK-001** | Clean forward (`0000_init_mizan_schema.sql`) + rollback (`0000_init_mizan_schema.down.sql`) had not been verified end-to-end since fixing SQL comment parsing. | Added dedicated clean-forward + rollback test in [tests/migration-baseline-pglite.test.ts](file:///c:/Users/Laptop%20Pro/Downloads/mizan-ai-2.0/mizan-ai-2.0/tests/migration-baseline-pglite.test.ts) using isolated `PGlite` with simulated legacy `foods` table. | `npx vitest run tests/migration-baseline-pglite.test.ts` | **PASS** | All 8 `mizan_*` tables created and cleanly dropped while `foods` remained intact (`1` row). | Clean rollback script is destructive on populated tables; staging rollback must use Neon branch snapshot. |
| **BLK-001** | `next@15.5.3` Critical RCE CVEs, `drizzle-orm@0.41.0` High SQLi, `sharp` High CVEs. | Upgraded `next` → `^15.5.31`, `drizzle-orm` → `^0.45.4`, ran non-breaking `npm audit fix` (prior pass). | `npm audit --omit=dev`, `typecheck`, `vitest`, `next build` | **PASS** | `0 Critical` in prod audit; `191 / 191` tests pass; `next build` succeeds. | 2 breaking-upgrade-only High advisories (`postcss` in `next@16`, `zod@4`). |
| **BLK-002** | Live Neon DB missing `mizan_meals.created_at`, per-user idempotency index, FK, role CHECK, indexes, and Drizzle migration tracking. | Reconciliation SQL & tests completed locally; real DB execution withheld per strict instructions. | Isolated `PGlite` PASS; Real staging Neon NOT RUN | **BLOCKED** | Isolated Postgres 16 tests pass (`2/2`); real staging Neon untouched. | Staging Neon branch still has pre-Drizzle schema drift until owner authorizes & runs migration on a staging branch. |
| **BLK-003** | `.env.local` had OAuth callback path inside `NEXT_PUBLIC_APP_URL`. | Set `.env.local` to `http://localhost:3000`; added OAuth canonical URI regression test. | `tests/auth-rbac-api-security.test.ts` | **PASS (Local)** | Test asserts `https://staging.mizan-ai.app/api/auth/google/callback` without path duplication. | Production Vercel env must be verified manually to equal `https://mizan-ai-2-0.vercel.app`. |
| **BLK-004** | Full-stack DB-backed Playwright E2E (`J1–J12`), `k6`, and external SAST CLIs. | Installed `@playwright/test`, `@axe-core/playwright`, `@electric-sql/pglite` (devDeps). | `e2e/visual-a11y.spec.ts` (`32/32`), network-error E2E (`1/1`), live Gemini (`5/5`) | **BLOCKED (Partial)** | Visual/a11y & Gemini passed; DB-backed `J1–J12` and `k6` not yet executed on staging. | DB-backed E2E journeys and `k6` staging load test remain unverified until `BLK-002` completes. |
| **GIT-REBASE-001** | Unfinished interactive rebase on `main` (`onto e0dbc9b`, stopped at `6454afc`). | Inspected `.git/rebase-merge/*` read-only without mutating git history; documented exact safe completion plan in Section 3 below. | Read-only `git status` & conflict marker scan (`COUNT=0`) | **BLOCKED (Awaiting Approval)** | 0 conflict markers in working tree; `msgnum=1 / end=1`. | Must be finalized cleanly by owner or with explicit approval before pushing. |

---

## 2. Complete Audit of All Staged / Modified / Untracked Files (Zero Files Discarded)

Every file currently shown in `git status --porcelain` (prior `85` files + `2` files from this pass: `tests/migration-baseline-pglite.test.ts` and `PROJECT_REMEDIATION_REPORT.md`) is accounted for below:

### A. Database, Migrations & Scripts (9 files)
- `drizzle.config.ts` — Multi-env loader (`.env.local` → `.env`, `override: false`), quote stripping, and `tablesFilter: ["mizan_*"]` protecting legacy `foods` table.
- `src/db/schema.ts` — Reconciled Drizzle schema: added `mizan_rate_limits`, `TIMESTAMPTZ` alignment, `mizan_meals.created_at`, per-user `mizan_meals_user_idempotency_uq`, `guest_session_id` FK, `mizan_users_role_chk`, and 5 performance/expiry indexes.
- `src/db/index.ts` — Lazy Proxy initialization of `neon()`/`drizzle()` so importing `@/db` in tests without `DATABASE_URL` does not crash at module load time.
- `drizzle/0000_init_mizan_schema.sql`, `drizzle/meta/0000_snapshot.json`, `drizzle/meta/_journal.json` — First versioned Drizzle SQL migration and journal metadata.
- `drizzle/rollback/0000_init_mizan_schema.down.sql` — Clean-install rollback SQL (drops `mizan_*` tables only; preserves `foods`).
- `scripts/baseline-existing-db.ts` — Non-destructive, idempotent pre-Drizzle database reconciler (now fixed to preserve historical `logged_at` in `created_at` and guard timezone casts).
- `scripts/init-db.ts`, `scripts/seed-admin.ts` — Aligned `init-db.ts` with schema + deprecation warning; removed hardcoded `"MizanAdmin!2026"` fallback from `seed-admin.ts` and enforced `>= 12`-char `ADMIN_PASSWORD`.

### B. Security, Auth, Nutrition & AI Core Libraries (11 files)
- `src/lib/security/env.ts` — Hardened `getAppOrigin()` against `Host` / `X-Forwarded-Host` header poisoning and OAuth open redirects.
- `src/lib/security/csrf.ts` — Added `Sec-Fetch-Site: cross-site`, `Origin: null`, and `Referer` fallback verification.
- `src/lib/security/rate-limit.ts` — Hardened `getClientIp()` against leftmost `X-Forwarded-For` spoofing, added structured `rate_limit_db_fallback` logging (`bucketPrefix`), and opportunistic expired-row cleanup.
- `src/lib/security/prompt-guard.ts` — Added `sanitizeUntrustedData()` (blocks XML delimiter breakout in indirect prompt injection), word-bounded nutrition signals (fixed `price`/`rice` bypass), expanded EN/AR injection/exfiltration rules, and `detectMedicalRisk()`.
- `src/lib/auth/session.ts` — Added 5-role RBAC helpers (`GUEST`..`SUPER_ADMIN`), session fixation prevention (revokes old session on login), 7-day sliding rotation, `invalidateAllUserSessions()`, and guaranteed cookie cleanup in `destroySession()`.
- `src/lib/auth/guest.ts` — Fixed TOCTOU race in `claimGuestSessionForUser()` using atomic `UPDATE ... RETURNING` lock.
- `src/lib/auth/password.ts` — Added `verifyPasswordConstantTime()` (eliminates email enumeration timing oracle) and `validatePasswordStrength()`.
- `src/lib/nutrition/food-engine.ts` — **Critical fix:** aligned SQL with real Neon `foods` columns (`calories_kcal`, `protein_g`, `carbs_g`, `fat_g`, `fiber_g`, `serving_grams`), Arabic diacritic/letter normalization, `getFoodById()`, and strict `NULL` nutrition preservation.
- `src/lib/nutrition/calculator.ts` — Added IEEE-754 half-up rounding fix, explicit `isEstimate: true` / `source: "estimate"` flags, and adult/medical-risk HR guardrails.
- `src/lib/ai/orchestrator.ts` — Preserved full 12-message history (F-001), sanitized profile/DB/history tags (F-004), enforced `verified_db` vs `estimate` integrity, added medical disclaimer enforcement, and prevented raw/truncated JSON leakage.
- `src/lib/ai/gemini-provider.ts` — Continued fallback across models on timeout (`AbortError`) instead of aborting early (`gemini-3.5-flash-lite` → `gemini-3.5-flash` → `gemini-3.1-flash-lite`).

### C. API Routes (16 files)
- `src/app/api/auth/{sign-in,sign-up,sign-out,me}/route.ts` — Distributed IP + per-account rate limits, constant-time auth, password strength, `Cache-Control: no-store, private`, and explicit sign-out error reporting.
- `src/app/api/auth/google/{route.ts,callback/route.ts}` — Added PKCE (`S256`), constant-time `state` check, mandatory `verified_email === true`, `googleId` conflict rejection, and `isAdminRole()` redirect.
- `src/app/api/chat/route.ts` — Verified `conversationId` ownership before charging guest quota, guarded atomic guest update with `claimed_by_user_id IS NULL` & expiry, refunded quota on AI errors, and added `desc(messages.id)` tie-breaker.
- `src/app/api/meals/{route.ts,[id]/route.ts}` — Enforced server-side `getFoodById()` macro calculation (prevents client-forged `verified_db`), added `PATCH /api/meals/[id]` (downgrades edited meals to `estimate`), strict UUID/date validation, and distributed rate limits.
- `src/app/api/conversations/{route.ts,[id]/route.ts}` — Strict UUID validation (`400` instead of `500`), distributed rate limit on delete, `no-store` headers.
- `src/app/api/dashboard/route.ts`, `src/app/api/foods/route.ts`, `src/app/api/profile/route.ts` — Date regex validation, `NaN`-safe pagination, JSON error handling, profile input sanitization, session invalidation on account deletion, and distributed rate limits.
- `src/app/api/admin/overview/route.ts`, `src/app/api/admin/foods/route.ts` — Separated `401` (unauthenticated) vs `403` (non-admin) and added RBAC-protected admin food catalog CRUD.

### D. Frontend Pages, Components, SEO & Accessibility (21 files)
- `next.config.ts` — Removed `'unsafe-eval'` from production CSP and added `object-src 'none'`.
- `src/app/globals.css` — Tuned `--color-accent-orange` (`#C2410C`, `5.16:1`) / hover (`#9A3412`, `7.17:1`) and added global `:focus-visible` indicator.
- `src/app/layout.tsx`, `src/app/robots.ts`, `src/app/sitemap.ts`, `src/app/{admin,profile,sign-in,sign-up}/layout.tsx` — Added `metadataBase`, canonical URLs, OpenGraph, Twitter, JSON-LD, `/robots.txt`, `/sitemap.xml` (stripping accidental env paths), and `noindex, nofollow` on private pages.
- `src/components/{ChatWorkspace,ChatSidebar,NutritionCards,NutritionPanel,SplashScreen}.tsx` and `src/app/{admin,foods,profile,sign-in,sign-up}/page.tsx` — Fixed logout error banner (F-007), forwarded `matchedFoodId`, added inline meal editing & admin food management UI, fixed mobile textarea clipping and RTL calorie bidi, and fixed all WCAG 2.2 AA form labels, ARIA, dialog Escape dismissal, and badge contrast (`6.19:1`).

### E. Build, Config, Tests & QA Tooling (12 files)
- `package.json`, `package-lock.json` — Upgraded `next@15.5.31`, `drizzle-orm@^0.45.4`, patched `sharp`, added `db:generate`/`db:migrate` scripts, installed devDeps `@playwright/test`, `@axe-core/playwright`, `@electric-sql/pglite`.
- `.env.example`, `.gitignore`, `tsconfig.json`, `tsconfig.tsbuildinfo`, `vitest.config.ts` — Environment template, ignored test/eval output dirs while allowing `.env.example`, excluded `e2e`/`perf` from Next.js `tsconfig`, configured Vitest `@` alias.
- `tests/{auth-rbac-api-security,concurrency-and-isolation,ai-evaluation-150,migration-baseline-pglite}.test.ts` — 181 new automated Vitest tests (total 191 with existing 10).
- `e2e/{playwright.config.ts,mizan-journeys.spec.ts,visual-a11y.spec.ts}` & `perf/k6-load.js` — Playwright E2E/visual/axe-core suites and k6 staging load script.

### F. Audit & Verification Reports (16 files)
- `QA_BASELINE.md`, `QA_MASTER_REPORT.md`, `SECURITY_AUDIT.md`, `AI_EVALUATION_REPORT.md`, `API_SECURITY_MATRIX.md`, `DATABASE_AUDIT.md`, `MIGRATION_REPORT.md`, `E2E_TEST_REPORT.md`, `VISUAL_REGRESSION_REPORT.md`, `ACCESSIBILITY_REPORT.md`, `PERFORMANCE_REPORT.md`, `SEO_AUDIT.md`, `DEPENDENCY_AUDIT.md`, `RELEASE_BLOCKERS.md`, `STAGING_RELEASE_REPORT.md`, `PROJECT_REMEDIATION_REPORT.md`.

---

## 3. Investigation of Unfinished Git Rebase & Safe Completion Plan

### Exact Current State (Read-Only Inspection of `.git/rebase-merge/`)
- **Branch being rebased:** `refs/heads/main`
- **Target base (`onto`):** `e0dbc9b6d1861d8384ecdf08ba26300dbfff29df`
- **Commit being replayed (`orig-head` / `stopped-sha`):** `6454afcb8522520705c1669941e6f26cf4cf792a` (`msgnum=1`, `end=1`, `git-rebase-todo` is empty — **no further commits remain in the rebase**).
- **Conflict status:** All 6 originally conflicting files are already cleanly resolved in the working tree (`0` conflict markers). In addition, `18+` files have newer safe remediation changes (BLK-001 upgrades, BLK-003/004 fixes, `baseline-existing-db.ts` backfill fix, `PGlite` tests, and updated reports) sitting in the working tree.

### Safe Completion Plan (Do NOT Execute Until Owner Approves)
1. **Create a zero-loss safety net first:**
   ```bash
   git branch backup/pre-rebase-6454afc 6454afc
   git diff > ../mizan_working_tree_backup.patch
   ```
2. **Complete the 1-commit rebase cleanly (Option A — Single Clean Commit):**
   ```bash
   git add -A
   git rebase --continue
   ```
   *(Update the commit message in your editor to summarize the Phase 2 remediation & blocker fixes, e.g. `fix: security, RBAC, DB migrations, Next.js 15.5.31, a11y, and isolated Postgres tests`.)*
3. **Verify clean state after completion:**
   ```bash
   git status
   git log -n 3 --oneline
   cd mizan-ai-2.0 && npm run typecheck && npm run test && npm run build
   ```
4. **Warning:** **Never** run `git rebase --abort` or `git reset --hard` here — aborting would discard the unstaged working-tree edits (Next.js `15.5.31`, contrast fixes, Gemini fix, `baseline-existing-db.ts` backfill fix, and new tests).
