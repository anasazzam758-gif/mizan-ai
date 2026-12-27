CREATE TABLE "mizan_conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"guest_session_id" uuid,
	"title" text DEFAULT 'محادثة جديدة' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mizan_guest_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"message_count" integer DEFAULT 0 NOT NULL,
	"claimed_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "mizan_guest_sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "mizan_meals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"meal_type" text DEFAULT 'lunch' NOT NULL,
	"quantity_grams" real DEFAULT 100 NOT NULL,
	"calories" real DEFAULT 0 NOT NULL,
	"protein" real DEFAULT 0 NOT NULL,
	"carbs" real DEFAULT 0 NOT NULL,
	"fat" real DEFAULT 0 NOT NULL,
	"fiber" real,
	"source" text DEFAULT 'verified_db' NOT NULL,
	"idempotency_key" text,
	"logged_date" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mizan_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"role" text NOT NULL,
	"content" text NOT NULL,
	"structured_card" jsonb,
	"feedback" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mizan_rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"count" integer DEFAULT 1 NOT NULL,
	"reset_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mizan_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mizan_sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "mizan_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"age" integer,
	"sex" text,
	"height_cm" real,
	"weight_kg" real,
	"goal" text DEFAULT 'maintain',
	"activity_level" text DEFAULT 'moderate',
	"exercise_frequency" integer,
	"exercise_type" text,
	"sleep_hours" real,
	"dietary_preferences" text,
	"daily_calorie_target" integer DEFAULT 2000 NOT NULL,
	"daily_protein_target" integer DEFAULT 130 NOT NULL,
	"daily_carbs_target" integer DEFAULT 220 NOT NULL,
	"daily_fat_target" integer DEFAULT 65 NOT NULL,
	"onboarding_completed" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mizan_users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"password_hash" text,
	"google_id" text,
	"role" text DEFAULT 'USER' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mizan_users_email_unique" UNIQUE("email"),
	CONSTRAINT "mizan_users_google_id_unique" UNIQUE("google_id"),
	CONSTRAINT "mizan_users_role_chk" CHECK ("mizan_users"."role" IN ('USER', 'MODERATOR', 'ADMIN', 'SUPER_ADMIN'))
);
--> statement-breakpoint
ALTER TABLE "mizan_conversations" ADD CONSTRAINT "mizan_conversations_user_id_mizan_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."mizan_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mizan_conversations" ADD CONSTRAINT "mizan_conversations_guest_session_id_mizan_guest_sessions_id_fk" FOREIGN KEY ("guest_session_id") REFERENCES "public"."mizan_guest_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mizan_guest_sessions" ADD CONSTRAINT "mizan_guest_sessions_claimed_by_user_id_mizan_users_id_fk" FOREIGN KEY ("claimed_by_user_id") REFERENCES "public"."mizan_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mizan_meals" ADD CONSTRAINT "mizan_meals_user_id_mizan_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."mizan_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mizan_messages" ADD CONSTRAINT "mizan_messages_conversation_id_mizan_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."mizan_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mizan_sessions" ADD CONSTRAINT "mizan_sessions_user_id_mizan_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."mizan_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mizan_profiles" ADD CONSTRAINT "mizan_profiles_user_id_mizan_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."mizan_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mizan_conv_user_idx" ON "mizan_conversations" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "mizan_conv_user_updated_idx" ON "mizan_conversations" USING btree ("user_id","updated_at");--> statement-breakpoint
CREATE INDEX "mizan_conv_guest_idx" ON "mizan_conversations" USING btree ("guest_session_id");--> statement-breakpoint
CREATE INDEX "mizan_guest_expires_idx" ON "mizan_guest_sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "mizan_meals_user_date_idx" ON "mizan_meals" USING btree ("user_id","logged_date");--> statement-breakpoint
CREATE UNIQUE INDEX "mizan_meals_user_idempotency_uq" ON "mizan_meals" USING btree ("user_id","idempotency_key");--> statement-breakpoint
CREATE INDEX "mizan_msg_conv_idx" ON "mizan_messages" USING btree ("conversation_id");--> statement-breakpoint
CREATE INDEX "mizan_msg_conv_created_idx" ON "mizan_messages" USING btree ("conversation_id","created_at");--> statement-breakpoint
CREATE INDEX "mizan_rate_limits_reset_idx" ON "mizan_rate_limits" USING btree ("reset_at");--> statement-breakpoint
CREATE INDEX "mizan_sessions_user_idx" ON "mizan_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "mizan_sessions_expires_idx" ON "mizan_sessions" USING btree ("expires_at");