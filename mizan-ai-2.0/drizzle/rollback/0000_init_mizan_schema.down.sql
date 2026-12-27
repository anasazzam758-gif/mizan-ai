-- Rollback script for 0000_init_mizan_schema.sql
-- WARNING: Destructive on a clean installation. NEVER run against production data without a verified snapshot backup.
-- Only touches mizan_* tables; leaves legacy tables (e.g., foods) untouched.

DROP TABLE IF EXISTS "mizan_messages" CASCADE;
DROP TABLE IF EXISTS "mizan_conversations" CASCADE;
DROP TABLE IF EXISTS "mizan_meals" CASCADE;
DROP TABLE IF EXISTS "mizan_profiles" CASCADE;
DROP TABLE IF EXISTS "mizan_sessions" CASCADE;
DROP TABLE IF EXISTS "mizan_guest_sessions" CASCADE;
DROP TABLE IF EXISTS "mizan_rate_limits" CASCADE;
DROP TABLE IF EXISTS "mizan_users" CASCADE;
