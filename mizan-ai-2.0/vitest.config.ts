import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    setupFiles: ["./tests/setup-test-env.ts"],
    testTimeout: 15000,
    // NEVER put a real DATABASE_URL here — this file is tracked by Git!
    // The real app reads DATABASE_URL from .env.local / Vercel Env Vars.
    // Vitest unit tests MUST stay isolated from Neon (SQL tests use in-memory PGlite).
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
