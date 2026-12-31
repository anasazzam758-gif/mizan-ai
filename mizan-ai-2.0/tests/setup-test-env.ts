// Runs before every Vitest test file to guarantee 100% isolation from any remote
// Neon DATABASE_URL in .env.local or the host shell.
// Real SQL/migration/cascade tests use isolated in-memory PostgreSQL 16 (PGlite).
delete process.env.DATABASE_URL;
process.env.DATABASE_URL = "";
