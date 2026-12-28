CREATE TABLE "mizan_daily_activities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"activity_date" text NOT NULL,
	"category" text NOT NULL,
	"activity_type" text NOT NULL,
	"duration_minutes" integer DEFAULT 30 NOT NULL,
	"intensity" text DEFAULT 'moderate' NOT NULL,
	"is_recovery" boolean DEFAULT false NOT NULL,
	"completed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mizan_daily_activity_summaries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"activity_date" text NOT NULL,
	"completed_categories" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"completed_count" integer DEFAULT 0 NOT NULL,
	"total_goals" integer DEFAULT 4 NOT NULL,
	"completion_pct" integer DEFAULT 0 NOT NULL,
	"all_goals_completed" boolean DEFAULT false NOT NULL,
	"qualifies_for_streak" boolean DEFAULT false NOT NULL,
	"is_recovery_day" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mizan_user_achievements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"achievement_code" text NOT NULL,
	"title_en" text NOT NULL,
	"title_ar" text NOT NULL,
	"unlocked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"metadata" jsonb
);
--> statement-breakpoint
ALTER TABLE "mizan_profiles" ADD COLUMN "target_weight_kg" real;--> statement-breakpoint
ALTER TABLE "mizan_profiles" ADD COLUMN "primary_sport" text DEFAULT 'general_fitness' NOT NULL;--> statement-breakpoint
ALTER TABLE "mizan_profiles" ADD COLUMN "secondary_sports" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "mizan_profiles" ADD COLUMN "training_intensity" text DEFAULT 'moderate' NOT NULL;--> statement-breakpoint
ALTER TABLE "mizan_profiles" ADD COLUMN "timezone" text DEFAULT 'Asia/Beirut' NOT NULL;--> statement-breakpoint
ALTER TABLE "mizan_profiles" ADD COLUMN "activity_goals" jsonb;--> statement-breakpoint
ALTER TABLE "mizan_daily_activities" ADD CONSTRAINT "mizan_daily_activities_user_id_mizan_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."mizan_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mizan_daily_activity_summaries" ADD CONSTRAINT "mizan_daily_activity_summaries_user_id_mizan_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."mizan_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mizan_user_achievements" ADD CONSTRAINT "mizan_user_achievements_user_id_mizan_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."mizan_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mizan_daily_act_user_date_idx" ON "mizan_daily_activities" USING btree ("user_id","activity_date");--> statement-breakpoint
CREATE UNIQUE INDEX "mizan_daily_act_user_date_cat_uq" ON "mizan_daily_activities" USING btree ("user_id","activity_date","category");--> statement-breakpoint
CREATE INDEX "mizan_act_sum_user_date_idx" ON "mizan_daily_activity_summaries" USING btree ("user_id","activity_date");--> statement-breakpoint
CREATE UNIQUE INDEX "mizan_act_sum_user_date_uq" ON "mizan_daily_activity_summaries" USING btree ("user_id","activity_date");--> statement-breakpoint
CREATE INDEX "mizan_ach_user_idx" ON "mizan_user_achievements" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "mizan_ach_user_code_uq" ON "mizan_user_achievements" USING btree ("user_id","achievement_code");