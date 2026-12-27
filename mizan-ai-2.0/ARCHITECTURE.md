# Mizan AI 2.0 — System Architecture

## Orchestration Flow
1. **User** sends message from `ChatWorkspace`.
2. **API Layer (`/api/chat`)** enforces CSRF, Rate Limit, Auth/Guest 3-message cap, and Zod schema validation.
3. **Prompt Guard (`prompt-guard.ts`)** blocks prompt injections, SQLi payloads, and off-topic queries before reaching Gemini.
4. **Nutrition Engine (`food-engine.ts`)** queries verified food records from Neon PostgreSQL (`foods` table).
5. **Gemini Provider (`gemini-provider.ts`)** receives bounded history (last 10 messages) + verified user profile + today's DB totals + retrieved DB foods, and returns strict JSON.
6. **Deterministic Verification (`orchestrator.ts`)** overrides DB food scaling, activity MET estimates, and daily totals using server-side math.
7. **Frontend (`NutritionCards.tsx`)** renders interactive Confirm-to-Log cards; meals are only persisted when the user explicitly confirms (`POST /api/meals`).
