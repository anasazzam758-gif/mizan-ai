# Mizan AI 2.0 — API Documentation

- `POST /api/chat` — Unified AI chat (Guest 3-msg limit or Authenticated). Returns `{ conversationId, userMessage, assistantMessage, guestRemaining }`.
- `GET /api/conversations` — Lists authenticated user's conversations.
- `GET / DELETE /api/conversations/[id]` — Loads or deletes a user-owned conversation.
- `GET / POST /api/meals` — Lists today's meals or logs a confirmed meal (supports `idempotencyKey`).
- `DELETE /api/meals/[id]` — Deletes a user-owned meal.
- `GET /api/dashboard?date=YYYY-MM-DD` — Verified daily calorie/macro targets, consumed totals, and meal timeline.
- `GET / PUT / DELETE /api/profile` — Reads/updates nutrition profile (auto-calculates Mifflin-St Jeor targets) or permanently deletes user account.
- `GET /api/foods?q=...` — Searches the Neon `foods` table.
- `GET /api/admin/overview` — Protected `ADMIN` / `SUPER_ADMIN` monitoring stats.
- `POST /api/auth/sign-up`, `sign-in`, `sign-out`, `GET /api/auth/me`, `GET /api/auth/google`, `GET /api/auth/google/callback`.
