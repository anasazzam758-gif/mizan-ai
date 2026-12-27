# Mizan AI 2.0 — Threat Model (STRIDE + OWASP LLM)

- **Spoofing:** Mitigated via scrypt password hashing, Google OAuth state CSRF token, HttpOnly Secure session cookies.
- **Tampering:** Mitigated via Zod input validation, Drizzle parameterized queries, deterministic server-side nutrition math.
- **Information Disclosure:** Mitigated via server-only `GEMINI_API_KEY`, log redaction (`redactObject`), strict user ownership filters.
- **Denial of Service:** Mitigated via per-IP/per-user rate limits, 18s Gemini timeout, 2000-char message limit, bounded 10-message context.
- **LLM01 Prompt Injection:** Mitigated via pre-model `prompt-guard.ts`, no AI-generated SQL, confirm-before-write meal workflow.
