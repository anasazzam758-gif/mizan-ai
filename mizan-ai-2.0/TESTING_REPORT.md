# Testing Report

## Automated Test Suite (`tests/security-and-nutrition.test.ts`)
Run locally with `npm run test`:
- Prompt Injection Blocking: Included (unit)
- SQL Injection in Chat Blocking: Included (unit)
- Off-Topic Domain Refusal: Included (unit)
- Password scrypt Hashing & Verification: Included (unit)
- Secret Redaction in Logs: Included (unit)
- Sliding Window Rate Limiter: Included (unit)
- Deterministic Portion Scaling, Mifflin-St Jeor Targets, MET Activity Estimator: Included (unit)

## Live Verification Required After Extracting
- `npm run typecheck` (NOT TESTED in sandbox — run locally after `npm install`)
- `npm run build` (NOT TESTED in sandbox — run locally after `npm install`)
- Live Gemini API connectivity & Neon DB meal logging (verify with real `.env.local`).
