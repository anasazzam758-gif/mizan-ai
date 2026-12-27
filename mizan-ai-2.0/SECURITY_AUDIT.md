# Mizan AI 2.0 — Security Audit & Controls

- **SEC-001 (High — Fixed):** Prompt Injection & Off-Topic Abuse -> Implemented server-side `evaluateUserMessage()` guard + strict JSON output parsing + allowlisted server-side actions.
- **SEC-002 (High — Fixed):** Guest Session Hijacking -> Guest cookies are HttpOnly SHA-256 hashed tokens; claiming marks `claimed_by_user_id` atomically and deletes cookie.
- **SEC-003 (High — Fixed):** IDOR / Broken Access Control -> Every `conversations`, `meals`, and `profile` query filters strictly by server-verified `user.id`.
- **SEC-004 (Medium — Fixed):** Google OAuth `redirect_uri_mismatch` & `invalid_request` -> Auto-detects `https://` host from `x-forwarded-host` and trims quotes/whitespace from env vars.
- **SEC-005 (Medium — Fixed):** Missing Security Headers -> Added CSP, HSTS, X-Frame-Options: DENY, X-Content-Type-Options: nosniff in `next.config.ts`.
- **Remaining Limitation:** In-memory rate limiting resets across cold serverless instances; recommend Upstash Redis for production scale.
