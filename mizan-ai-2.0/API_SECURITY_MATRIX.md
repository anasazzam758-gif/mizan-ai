# MIZANA AI 2.0 — Endpoint-by-Endpoint API Security Matrix

**Date:** 2026-12-27  
**Standards:** OWASP ASVS 4.0, OWASP WSTG, OWASP API Security Top 10 (2023)

---

## 1. Endpoint Security Matrix

| Endpoint | Methods | Auth Required | Allowed Roles | Ownership Check (BOLA/IDOR) | CSRF (`verifySameOrigin`) | Rate Limit (Distributed Neon + Fallback) | Input Validation (Zod/Regex) | Cache-Control | Tested Status |
|---|---|---|---|---|---|---|---|---|---|
| `/api/auth/sign-up` | `POST` | No | `GUEST` | N/A (`role` hardcoded to `USER`) | Yes (`Origin`, `Referer`, `Sec-Fetch-Site`) | `10 / 15m` per IP | `signUpSchema` + `validatePasswordStrength` | `no-store, private` | **PASS** |
| `/api/auth/sign-in` | `POST` | No | `GUEST` | Constant-time scrypt (`verifyPasswordConstantTime`) | Yes | `15 / 15m` per IP + `10 / 15m` per account | `signInSchema` + JSON guard | `no-store, private` | **PASS** |
| `/api/auth/sign-out` | `POST` | Optional | All | Revokes cookie's session token hash in DB | Yes | N/A | N/A | `no-store, private` | **PASS** |
| `/api/auth/me` | `GET` | Optional | All | Returns only authenticated `session.userId` | Safe method | N/A | N/A | `no-store, private` | **PASS** |
| `/api/auth/google` | `GET` | No | `GUEST` | PKCE (`S256`) + HttpOnly `state` + canonical origin | Safe method (initiates OAuth) | `20 / 10m` per IP | Env + canonical `getAppOrigin` | Redirect | **PASS** |
| `/api/auth/google/callback` | `GET` | No | `GUEST` | Constant-time `state`, requires `verified_email===true`, checks `googleId` conflict | OAuth `state` + PKCE `code_verifier` | Upstream token exchange | Validates `code`, `state`, `profileRes.ok` | Redirect | **PASS** |
| `/api/chat` | `POST` | Optional (Guest 3-msg atomic cap) | `GUEST`..`SUPER_ADMIN` | Verified `userId` OR `guestSessionId` BEFORE charging quota | Yes | `30 / 1m` per user / `12 / 1m` per IP | `chatSchema` (2000 char max, UUID, date) | `no-store, private` | **PASS** |
| `/api/conversations` | `GET` | Optional (returns `[]` if guest) | `USER`..`SUPER_ADMIN` | `WHERE user_id = user.id` | Safe method | Bounded `LIMIT 40` | N/A | `no-store, private` | **PASS** |
| `/api/conversations/[id]` | `GET`, `DELETE` | Yes (`401`) | `USER`..`SUPER_ADMIN` | `WHERE id = $1 AND user_id = user.id` (`404` on mismatch) | Yes (`DELETE`) | `30 / 1m` per user (`DELETE`) | Strict UUID regex (`400` on invalid) | `no-store, private` | **PASS** |
| `/api/dashboard` | `GET` | Optional (empty defaults if guest) | All | `WHERE user_id = user.id` | Safe method | N/A | `YYYY-MM-DD` regex (`400` on invalid) | `no-store, private` | **PASS** |
| `/api/foods` | `GET` | No | All | Public read-only catalog | Safe method | `60 / 1m` per IP | Query truncated 80 chars, safe `limit`/`offset` (`NaN`-safe) | Default | **PASS** |
| `/api/meals` | `GET`, `POST` | Yes (`401`) | `USER`..`SUPER_ADMIN` | `WHERE user_id = user.id`; server recomputes macros for `matchedFoodId`; forces `estimate` otherwise | Yes (`POST`) | `30 / 1m` per user (`POST`) | `createMealSchema` + `YYYY-MM-DD` + per-user idempotency | `no-store, private` | **PASS** |
| `/api/meals/[id]` | `PATCH`, `DELETE` | Yes (`401`) | `USER`..`SUPER_ADMIN` | `WHERE id = $1 AND user_id = user.id` (`404` on mismatch) | Yes | `30 / 1m` per user | Strict UUID regex + `updateMealSchema` (manual edit sets `source="estimate"`) | `no-store, private` | **PASS** |
| `/api/profile` | `GET`, `PUT`, `DELETE` | Yes (`401`) | `USER`..`SUPER_ADMIN` | `WHERE user_id = user.id`; `DELETE` invalidates all sessions | Yes (`PUT`, `DELETE`) | `20 / 1m` (`PUT`), `5 / 15m` (`DELETE`) | `profileSchema` + `sanitizeUntrustedData` | `no-store, private` | **PASS** |
| `/api/admin/overview` | `GET` | Yes (`401` guest, `403` non-admin) | `ADMIN`, `SUPER_ADMIN` | Role-gated aggregate counts only (zero user PII) | Safe method | `30 / 1m` per admin | N/A | `no-store, private` | **PASS** |
| `/api/admin/foods` | `GET`, `POST`, `PATCH`, `DELETE` | Yes (`401` guest, `403` `USER`/`MODERATOR`) | `ADMIN`, `SUPER_ADMIN` | Strict `isAdminRole(user.role)` gate | Yes (`POST`/`PATCH`/`DELETE`) | `30 / 1m` per admin | `SAFE_FOOD_ID` kebab regex + Zod macro bounds | `no-store, private` | **PASS** |

---

## 2. OWASP API Security Top 10 (2023) Coverage Summary

- **API1:2023 Broken Object Level Authorization (BOLA/IDOR):** Verified in `tests/concurrency-and-isolation.test.ts` — User B attempting `PATCH`/`DELETE /api/meals/[id]` or `GET /api/conversations/[id]` on User A's IDs receives `404`.
- **API2:2023 Broken Authentication:** Session tokens are 256-bit random hex stored as SHA-256 hashes in `mizan_sessions`; cookies are `HttpOnly`, `SameSite=Lax`, `Secure` in production; prior session revoked on login (prevents fixation); sliding rotation at 7 days; scrypt constant-time verification; Google OAuth PKCE + `verified_email` enforcement.
- **API3:2023 Broken Object Property Level Authorization:** `sign-up` ignores any client-supplied `role` (hardcoded `"USER"`); `POST /api/meals` refuses client-asserted `source: "verified_db"` unless server-verified via `getFoodById(matchedFoodId)`.
- **API4:2023 Unrestricted Resource Consumption:** Distributed Neon rate limiting with in-memory fallback on all auth, chat, meals, profile, foods, and admin routes; 2000-char chat cap; 18s Gemini AbortController timeout; bounded `LIMIT 40`/`50`.
- **API5:2023 Broken Function Level Authorization:** All 5 roles (`GUEST`, `USER`, `MODERATOR`, `ADMIN`, `SUPER_ADMIN`) verified against `/api/admin/overview` and `/api/admin/foods` (`401` for `GUEST`, `403` for `USER`/`MODERATOR`, `200` for `ADMIN`/`SUPER_ADMIN`).
- **API6–API10 (SSRF, Misconfiguration, Injection, Unsafe Consumption):** Parameterized Drizzle/Neon SQL throughout (zero `sql.raw`); no user-controlled outbound URL fetches (SSRF mitigated); strict CSP without `'unsafe-eval'` in production; HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`; Zod validation on all Gemini JSON outputs.
