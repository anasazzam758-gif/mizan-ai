# MIZANA AI 2.0 — Release Blockers & Staging Readiness Gate

**Date:** 2026-12-27  
**Final Status:** **`BLOCKED FOR STAGING`** *(and `BLOCKED FOR PRODUCTION`)*

---

## Blocker Status Register

| Blocker ID | Severity | Area | Status | Evidence / Remaining Action |
|---|---|---|---|---|
| **BLK-001** | **CRITICAL** | Dependencies (`npm audit`) | **PASS (RESOLVED)** | Upgraded `next` `15.5.3` → `^15.5.31`, `drizzle-orm` `0.41.0` → `^0.45.4`, patched `sharp` via non-breaking `npm audit fix`. `npm audit --omit=dev` has **0 Critical** CVEs (`2 High` breaking-only `postcss`/`zod` documented in [DEPENDENCY_AUDIT.md](file:///c:/Users/Laptop%20Pro/Downloads/mizan-ai-2.0/mizan-ai-2.0/DEPENDENCY_AUDIT.md)). |
| **BLK-002** | **CRITICAL** | Database Migration (Staging Neon DB) | **BLOCKED** | **Isolated Local Verification PASS:** Fixed the `mizan_meals.created_at` historical `logged_at` backfill bug and non-UTC timezone re-run bug in [scripts/baseline-existing-db.ts](file:///c:/Users/Laptop%20Pro/Downloads/mizan-ai-2.0/mizan-ai-2.0/scripts/baseline-existing-db.ts); proved 3× idempotency, data preservation, FK/CHECK/indexes, clean forward + rollback, and `EXPLAIN ANALYZE` on isolated local PostgreSQL 16 ([tests/migration-baseline-pglite.test.ts](file:///c:/Users/Laptop%20Pro/Downloads/mizan-ai-2.0/mizan-ai-2.0/tests/migration-baseline-pglite.test.ts)). **Remaining Blocker:** Migration has **not** been executed against a real staging Neon branch (strictly withheld until owner provides verified staging branch + snapshot approval). |
| **BLK-003** | **HIGH** | Environment Configuration | **PASS (Local) / PENDING (Vercel Prod)** | Local `.env.local` verified at canonical origin `NEXT_PUBLIC_APP_URL="http://localhost:3000"`. Regression test confirms OAuth callback URI safety. **Human Action:** Set `NEXT_PUBLIC_APP_URL=https://mizan-ai-2-0.vercel.app` in Vercel Production env and verify Google Cloud OAuth authorized redirect URI (`https://mizan-ai-2-0.vercel.app/api/auth/google/callback`); update `ADMIN_PASSWORD` in `.env.local` to `>= 12` chars before using `npm run db:seed-admin`. |
| **BLK-004** | **HIGH** | Full Staging Verification | **BLOCKED (Partial Pass)** | **PASS Locally:** `191 / 191` Vitest tests (incl. 150-case AI eval & isolated Postgres 16 migration tests), `32 / 32` real Playwright + `@axe-core/playwright` WCAG 2.2 AA, `1 / 1` Playwright network-error E2E, `5 / 5` live Gemini smoke tests, local load/spike/429 benchmark. **BLOCKED:** Full-stack DB-backed Playwright journeys (`J1–J12` in `e2e/mizan-journeys.spec.ts`), `k6` CLI (`NOT_FOUND`), staging Neon `EXPLAIN ANALYZE`, and external scanners (`semgrep`, `gitleaks`, `osv-scanner`, `lighthouse`). |
| **BLK-005** | **MEDIUM** | Unfinished Local Git Rebase | **BLOCKED (Awaiting Owner Approval)** | Repository is in `rebasing main` on `e0dbc9b` (`.git/rebase-merge` present; 0 conflict markers in working tree). Safe completion plan documented in [PROJECT_REMEDIATION_REPORT.md](file:///c:/Users/Laptop%20Pro/Downloads/mizan-ai-2.0/mizan-ai-2.0/PROJECT_REMEDIATION_REPORT.md). Do NOT run `git reset`, `git rebase --abort`, or `git rebase --continue` without explicit owner approval. |
