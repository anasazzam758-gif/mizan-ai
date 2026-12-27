# MIZANA AI 2.0 — Dependency & Static Security Audit (Post-BLK-001 Remediation)

**Date:** 2026-12-27  
**Tools Executed:** `npm audit`, `npm audit --omit=dev` (live npm advisory registry), custom static repository secret & SAST scanner (`72` files scanned).  
**External CLIs Unavailable Locally:** `semgrep`, `gitleaks`, `osv-scanner` (`NOT_FOUND` on host PATH — documented honestly as **BLOCKED / NOT INSTALLED**).

---

## 1. BLK-001 Dependency Remediation Applied

- Upgraded `next` from `15.5.3` → `^15.5.31` (exact installed: `15.5.31`) — resolved **all 35+ Next.js Critical/High RCE, React Flight Protocol, Windows RCE, SSRF, Server Actions DoS, and Cache Poisoning advisories**.
- Upgraded `drizzle-orm` from `^0.41.0` → `^0.45.4` — resolved **High SQL identifier injection advisory (GHSA-gpj5-g38j-94v9)**.
- Executed non-breaking `npm audit fix` (no `--force`) — resolved **High `sharp` (libvips/libheif/librsvg) advisories**.
- Installed dev-only QA dependencies `@playwright/test` and `@axe-core/playwright`.
- Regenerated `package-lock.json` and verified **React `19.0.0` + Next.js `15.5.31` + Drizzle ORM `0.45.4`** compatibility via `npm run typecheck`, `npm run test` (`189 / 189` passed), and `npm run build` (`27 / 27` routes compiled).

---

## 2. Post-Remediation `npm audit` Results

### Production Runtime Dependencies (`npm audit --omit=dev`): **0 Critical**, 2 High, 1 Moderate

| Package | Installed | Severity | Advisory | Requires Breaking Major? | Actual Runtime Impact on Mizan AI 2.0 | Decision |
|---|---|---|---|---|---|---|
| `postcss` (bundled inside `next`) | `<=8.5.22` | **HIGH** | GHSA-qx2v-qp2m-jg93, GHSA-6g55-p6wh-862q | **Yes** (`next@16.5.3`) | **LOW/NEGLIGIBLE at runtime:** Build-time CSS stringifier/sourcemap tool; Mizan does not parse untrusted user CSS at runtime. | Accepted risk until Next.js 16 major migration. |
| `zod` | `3.24.2` | **HIGH** | GHSA-mrhx-c7xc-m3w5 (memory exhaustion on oversized constrained collections) | **Yes** (`zod@4.6.7`) | **LOW:** All Mizan API schemas validate small flat primitives/objects with explicit `.max()` bounds (no unbounded array/set schemas). | Tracked for dedicated Zod v4 migration PR (per rule: no blind `--force` breaking upgrades). |

### Dev-Only Dependencies (`devDependencies` — Not Deployed to Production)

| Package | Severity | Advisory | Runtime Exposure | Decision |
|---|---|---|---|---|
| `tinypool` / `@vitest/mocker` (via `vitest@3.x`) | **CRITICAL / MODERATE** | GHSA-5gmw-xhrv-c9v3, GHSA-82fw-gwwq-j7x9 | **NONE** (test runner only; never bundled into `.next` production build). | Upgrade to `vitest@5.x` in dedicated dev-tooling maintenance PR. |
| `esbuild` (via `drizzle-kit@0.30.5`) | **MODERATE** | GHSA-67mh-4wv8-2f99 | **NONE** (local CLI migration generator only; no dev server exposed). | Upgrade to `drizzle-kit@0.31.11` in maintenance PR. |

---

## 3. Repository Secret & SAST Scan Results (`72` Files)

- **Git-tracked `.env*` files:** `0` (`.env.local` is gitignored; `.env.example` contains placeholder values only).
- **Real Secrets Exposed in Source:** `0` (3 flagged test strings are synthetic redaction fixtures inside `tests/`).
- **Hardcoded Admin Fallback Removed:** `MizanAdmin!2026` removed from `scripts/seed-admin.ts`.
- **Dangerous Sinks (`eval`, `new Function`, `innerHTML`, `sql.raw`):** `0`.
- **`dangerouslySetInnerHTML`:** `1` benign static JSON-LD constant in `src/app/layout.tsx:78`.
