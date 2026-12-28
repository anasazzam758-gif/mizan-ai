-- Rollback for 0001_sports_activity_streak.sql (Staging / Clean rollback only)
-- Never touches foods, mizan_ai_messages, or legacy Mizan 1.0 tables.

DROP TABLE IF EXISTS "mizan_user_achievements";
DROP TABLE IF EXISTS "mizan_daily_activity_summaries";
DROP TABLE IF EXISTS "mizan_daily_activities";

ALTER TABLE "mizan_profiles" DROP COLUMN IF EXISTS "activity_goals";
ALTER TABLE "mizan_profiles" DROP COLUMN IF EXISTS "timezone";
ALTER TABLE "mizan_profiles" DROP COLUMN IF EXISTS "training_intensity";
ALTER TABLE "mizan_profiles" DROP COLUMN IF EXISTS "secondary_sports";
ALTER TABLE "mizan_profiles" DROP COLUMN IF EXISTS "primary_sport";
ALTER TABLE "mizan_profiles" DROP COLUMN IF EXISTS "target_weight_kg";
