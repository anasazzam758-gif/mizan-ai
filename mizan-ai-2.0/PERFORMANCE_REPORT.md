# MIZANA AI 2.0 — Performance & Load Testing Report

**Date:** 2026-12-27  
**Target Server:** Local Next.js `15.5.31` (upgraded from `15.5.3`) production build (`npm run build` + `next start -p 3100 -H 127.0.0.1`)  
**k6 Script Created for Staging CI:** [perf/k6-load.js](file:///c:/Users/Laptop%20Pro/Downloads/mizan-ai-2.0/mizan-ai-2.0/perf/k6-load.js)  
**Note on `k6` CLI:** `k6` binary is **NOT INSTALLED** on this host (`NOT_FOUND`). An equivalent Node.js concurrent HTTP load/spike/rate-limit benchmark was executed live against the local Next.js production server; `k6` CLI execution against Neon-connected staging remains **BLOCKED** until executed in a CI/staging runner with `k6` installed.

---

## 1. Production Build Bundle Footprint (`npm run build` on Next.js `15.5.31`)

- **Shared First Load JS:** `103 kB`
- **Home (`/`) & `/ai-assistant`:** `160 kB` First Load JS (`126 B` route chunk)
- **`/foods`:** `109 kB` First Load JS (`2.96 kB` route chunk)
- **`/profile`:** `110 kB` First Load JS (`3.33 kB` route chunk)
- **`/sign-in` / `/sign-up`:** `109 kB` / `108 kB` First Load JS
- **`/admin`:** `109 kB` First Load JS

---

## 2. Live Production Server Benchmark Results (Local Sandbox)

| Scenario | Concurrency (VUs) | Requests | Duration | Throughput (RPS) | p50 Latency | p95 Latency | p99 Latency | Max Latency | HTTP Status Distribution |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| Normal Load (`GET /`) | 5 | 50 | 154 ms | **324.7 req/s** | 10.23 ms | 30.83 ms | 57.27 ms | 57.27 ms | `200`: 50 (0% error) |
| Concurrent Users (`GET /api/dashboard` & `/foods`) | 20 | 100 | 202 ms | **495.0 req/s** | 33.34 ms | 67.73 ms | 68.66 ms | 72.80 ms | `200`: 100 (0% error) |
| Spike Test (`GET /` & `/sign-in`) | 50 | 150 | 253 ms | **592.9 req/s** | 78.31 ms | 99.13 ms | 100.96 ms | 104.41 ms | `200`: 150 (0% error) |
| Rate-Limit Verification (`POST /api/auth/sign-in`, same account) | 5 | 22 | 134 ms | **164.2 req/s** | 22.15 ms | 57.63 ms | 57.83 ms | 57.83 ms | `500`: 10 (DB offline in sandbox), **`429`: 12 (rate limit enforced!)** |

---

## 3. Rate-Limit & Concurrency Findings

- **Per-Account Brute-Force Rate Limit Verified Live:** On `POST /api/auth/sign-in`, after exactly `10` requests for `rl_probe@example.com`, all subsequent `12` requests were immediately rejected with `HTTP 429 Too Many Requests` and `Retry-After` header (via automatic in-memory fallback when Neon was unreachable inside sandbox, emitting structured `rate_limit_db_fallback` warning logs with `bucketPrefix: "signin"`).
- **Database Performance Recommendations for Staging:**
  1. Apply new composite indexes (`mizan_msg_conv_created_idx`, `mizan_conv_user_updated_idx`, `mizan_rate_limits_reset_idx`, `mizan_sessions_expires_idx`) via `scripts/baseline-existing-db.ts` / `npm run db:migrate`.
  2. Run `perf/k6-load.js` against a live Neon-connected staging instance to measure end-to-end DB + network latency percentiles (since local sandbox benchmarks measure Next.js runtime/SSR/rate-limiter overhead without Neon round-trip latency).
  3. Future optimization: consolidate `searchFoodsInDb` multi-keyword loop in `orchestrator.ts` (currently max 6 sequential queries) into a single batched SQL query to cut chat pre-retrieval latency by ~60–75% over Neon HTTP.
