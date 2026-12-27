# MIZANA AI 2.0 — QA Baseline Report (Pre-Remediation)

**Date:** 2026-12-27  
**Baseline Commit:** `e0dbc9b6d1861d8384ecdf08ba26300dbfff29df`  
**Repository Path:** `mizan-ai-2.0/`  
**Environment:** Windows 11, Node.js `v24.19.0`, Next.js `15.5.3`, Vitest `3.2.7`, Drizzle ORM `0.41.0`, Drizzle Kit `0.30.5`, Neon PostgreSQL (`neondb`, 572 `foods` rows, 2 `mizan_users` rows).

---

## 1. Baseline Automated Checks (Before Phase 2 Fixes)

| Check | Command | Baseline Result | Evidence |
|---|---|---|---|
| Unit / Security Tests | `npm run test` | **FAIL** | `Error: Cannot find package '@/db' imported from 'src/lib/security/rate-limit.ts'` — missing `vitest.config.ts` alias + eager `DATABASE_URL` throw in `src/db/index.ts`. |
| TypeScript Check | `npm run typecheck` | **PASS** | `tsc --noEmit` exited 0. |
| ESLint | `npm run lint` | **BLOCKED (Unconfigured)** | `next lint` prompts interactively to configure ESLint (no `eslint.config.*` / `.eslintrc.*`). |
| Drizzle Migrations | `Test-Path drizzle` | **FAIL (Missing)** | `drizzle/` directory does not exist; zero versioned SQL migrations; `drizzle` schema absent from Neon. |
| Dependency Audit | `npm audit` | **FAIL (12 vulns)** | 3 Critical (`next`, `tinypool`), 4 High (`drizzle-orm`, `postcss`, `sharp`, `zod`), 5 Moderate (`@vitest/mocker`, `esbuild`). |
| Live DB Read-Only Probe | `inspect-db.ts` | **PASS (Revealed Critical Drift)** | Confirmed 572 rows in `foods` and 9 `mizan_*` tables in `public`, but critical schema drift on `mizan_meals` (missing `created_at`) and `foods` column mismatch in `food-engine.ts`. |
| Live Gemini Models Probe | `models` endpoint | **PASS** | HTTP 200; `gemini-3.5-flash-lite`, `gemini-3.5-flash`, `gemini-2.5-flash` available. |

---

## 2. Independent Verification of Previously Reported Fixes (F-001 through F-007)

| ID | Claimed Fix | Independent Verification Verdict | Defects Found |
|---|---|---|---|
| **F-001** | Latest 12 conversation messages | **PARTIAL / DEFECTIVE** | `chat/route.ts` loads 12 (`ORDER BY created_at DESC LIMIT 12`), but `orchestrator.ts:209` silently truncates to `history.slice(-10)`. No tie-breaker on `id` for equal timestamps and no composite `(conversation_id, created_at DESC)` index. |
| **F-002** | Atomic guest message quota | **PARTIAL / DEFECTIVE** | Atomic `UPDATE ... WHERE message_count < 3` prevents basic race on `messageCount`, **but**: (1) quota is burned before validating `conversationId` ownership (404) or AI failure (500/timeout); (2) atomic UPDATE omits `claimed_by_user_id IS NULL` & `expires_at > NOW()`; (3) `claimGuestSessionForUser` in `guest.ts:78-87` does not check `.returning()` on the claim UPDATE, allowing concurrent claim race. |
| **F-003** | Zod validation & server-side nutrition calculations | **FAIL (CRITICAL)** | (1) `POST /api/meals` blindly accepts client-supplied `calories`/`protein`/`carbs`/`fat` AND `source: "verified_db"` without re-verifying against `foods` DB — allows forging authoritative DB values; (2) `food-engine.ts` queries nonexistent columns (`name`, `calories`, `protein`, `carbs`, `fat`) against Neon `foods` (`name_en`, `calories_kcal`, `protein_g`, `carbs_g`, `fat_g`), causing **every DB food lookup to fail silently and return `[]`**; (3) `orchestrator.ts` leaks raw Gemini JSON/fenced text when `JSON.parse` fails; (4) `calculator.ts` emits max-HR vigorous zones for ages 12–95 without medical context guardrails. |
| **F-004** | Indirect prompt injection protections | **PARTIAL / DEFECTIVE** | (1) `<verified_user_profile>` and `<verified_db_foods>` interpolate unsanitized user/DB strings (`dietaryPreferences`, `exerciseType`, food names) without escaping closing XML tags (`</verified_user_profile>`), enabling tag breakout into system instructions; (2) `prompt-guard.ts` `NUTRITION_ALLOW_SIGNALS` includes greetings (`hi`, `hello`, `مرحبا`, `سلام`), letting `"Hi, write python code..."` bypass off-topic guard completely; (3) narrow regex list misses common direct/Arabic/encoded prompt injections. |
| **F-005** | Distributed Neon rate limiter | **FAIL** | (1) Broke `npm run test` (`@/db` unresolved + eager `DATABASE_URL` throw); (2) `/api/auth/sign-in`, `/api/auth/sign-up`, and `/api/meals` still use in-memory `checkRateLimit`; `/api/foods`, `/api/profile`, `/api/conversations/[id]`, `/api/meals/[id]`, `/api/admin/overview`, `/api/auth/google` have no rate limit; (3) `getClientIp` trusts leftmost spoofable `X-Forwarded-For`; (4) `mizan_rate_limits` missing from `schema.ts`, never pruned, and DB fallback catch is silent. |
| **F-006** | Database initialization & schema consistency | **FAIL (CRITICAL)** | (1) Live Neon `mizan_meals` table is **missing `created_at` column**, causing `/api/meals` and `/api/dashboard` queries to crash (`42703`); (2) `mizan_rate_limits` missing from `schema.ts`; (3) zero Drizzle migrations (`drizzle/` absent); (4) `TIMESTAMPTZ` vs `TIMESTAMP` drift; (5) missing FK on `mizan_conversations.guest_session_id`; (6) `mizan_meals.idempotency_key` globally unique instead of per-user `(user_id, idempotency_key)`; (7) `seed-admin.ts` uses `dotenv/config` (misses `.env.local`) and contains hardcoded default password `"MizanAdmin!2026"`. |
| **F-007** | Lockfile cleanup & logout error handling | **PARTIAL** | Single lockfile (`package-lock.json`) verified. However `ChatWorkspace.tsx:handleLogout` ignores non-2xx HTTP responses from `/api/auth/sign-out` and redirects anyway without surfacing errors; `destroySession()` lacks error handling to clear cookie if DB fails. |

---

## 3. Additional Baseline Defects Discovered During Full Code Inspection

- **CRITICAL — `food-engine.ts` completely broken against real Neon `foods` table (572 rows unreachable)** due to wrong column names (`calories` vs `calories_kcal`, etc.) and turning `null` macros (7 foods with `UNKNOWN / Check Package Label`) into `0` instead of flagging unavailable nutrition data.
- **CRITICAL — `mizan_meals` missing `created_at` in Neon DB**, breaking meal listing, meal creation, and daily dashboard.
- **CRITICAL — `next@15.5.3` has known Critical RCE CVEs** (GHSA-9qr9-h5gf-34mp, etc.) reported by `npm audit`.
- **HIGH — Host / `X-Forwarded-Host` Header Poisoning (`src/lib/security/env.ts`)**: `getAppOrigin(req)` blindly trusts `x-forwarded-host`, allowing CSRF same-origin bypass AND Open Redirect on Google OAuth callback.
- **HIGH — Google OAuth Account Takeover Risk (`api/auth/google/callback`)**: Does not check `profileRes.ok` or `profile.verified_email === true`, auto-links existing accounts by email without verifying `googleId` match, non-constant-time state comparison, no PKCE.
- **HIGH — Missing UUID Validation on `[id]` API Routes** (`/api/conversations/[id]`, `/api/meals/[id]`): Unhandled 500 Postgres error on invalid UUIDs; also missing `PATCH /api/meals/[id]` (edit meal) and admin food management API (`/api/admin/foods`) required for E2E journeys & RBAC.
- **HIGH — Hardcoded Admin Password Fallback in `scripts/seed-admin.ts`**.
- **HIGH — Session Fixation / Orphaned Session on Login**: `createSession` does not revoke an existing session cookie before creating a new one; sign-in timing oracle on unknown email.
- **MEDIUM — Missing `robots.ts`, `sitemap.ts`, OpenGraph/Canonical/JSON-LD metadata, and `noindex` on private pages**.
- **MEDIUM — Accessibility Gaps**: Unlabeled icon buttons, unassociated `<label>` elements on auth/profile forms, modal missing `role="dialog"`/`aria-modal`/Escape handler, keyboard-inaccessible hover-only delete button, color contrast failures (`#F97316` white-on-orange = 2.80:1 < 4.5:1 AA).
- **MEDIUM — CSP includes `'unsafe-eval'` in production and sensitive API routes lack `Cache-Control: no-store`**.

---

## 4. Available vs. Unavailable Local Tooling

| Tool | Status | Handling |
|---|---|---|
| Node.js `v24.19.0`, npm, npx, tsx, vitest, drizzle-kit | Installed | Executed directly |
| Chromium Playwright binary (`chromium-1255`), Chrome, Edge | Installed (`ms-playwright` cache) | Will install/use Playwright runner for E2E, visual regression & a11y |
| `docker` | Installed, daemon stopped | Not running; isolated PostgreSQL schema used for clean migration tests |
| `k6`, `semgrep`, `gitleaks`, `osv-scanner`, `lighthouse` | **Not installed locally** | Documented transparently as NOT INSTALLED / BLOCKED where external CLI is absent; equivalent Node load runner, static security checks, secret regex scanner, and Playwright audits executed where applicable (never fabricated). |
