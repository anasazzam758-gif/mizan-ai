import {
  pgTable,
  text,
  integer,
  real,
  boolean,
  timestamp,
  uuid,
  jsonb,
  index,
  uniqueIndex,
  check,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const users = pgTable(
  "mizan_users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    passwordHash: text("password_hash"),
    googleId: text("google_id").unique(),
    role: text("role").notNull().default("USER"), // USER | MODERATOR | ADMIN | SUPER_ADMIN
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check(
      "mizan_users_role_chk",
      sql`${table.role} IN ('USER', 'MODERATOR', 'ADMIN', 'SUPER_ADMIN')`
    ),
  ]
);

export const sessions = pgTable(
  "mizan_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("mizan_sessions_user_idx").on(table.userId),
    index("mizan_sessions_expires_idx").on(table.expiresAt),
  ]
);

export const userProfiles = pgTable("mizan_profiles", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  age: integer("age"),
  sex: text("sex"), // male | female | other
  heightCm: real("height_cm"),
  weightKg: real("weight_kg"),
  targetWeightKg: real("target_weight_kg"),
  goal: text("goal").default("maintain"), // weight_loss | maintain | muscle_gain | healthy_eating | performance
  activityLevel: text("activity_level").default("moderate"), // sedentary | light | moderate | active | very_active
  primarySport: text("primary_sport").notNull().default("general_fitness"),
  secondarySports: jsonb("secondary_sports").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  trainingIntensity: text("training_intensity").notNull().default("moderate"), // low | moderate | high
  timezone: text("timezone").notNull().default("Asia/Beirut"),
  activityGoals: jsonb("activity_goals").$type<
    { category: string; labelEn: string; labelAr: string; targetMinutes: number }[] | null
  >(),
  exerciseFrequency: integer("exercise_frequency"),
  exerciseType: text("exercise_type"),
  sleepHours: real("sleep_hours"),
  dietaryPreferences: text("dietary_preferences"),
  dailyCalorieTarget: integer("daily_calorie_target").notNull().default(2000),
  dailyProteinTarget: integer("daily_protein_target").notNull().default(130),
  dailyCarbsTarget: integer("daily_carbs_target").notNull().default(220),
  dailyFatTarget: integer("daily_fat_target").notNull().default(65),
  onboardingCompleted: boolean("onboarding_completed").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const guestSessions = pgTable(
  "mizan_guest_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tokenHash: text("token_hash").notNull().unique(),
    messageCount: integer("message_count").notNull().default(0),
    claimedByUserId: uuid("claimed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("mizan_guest_expires_idx").on(table.expiresAt)]
);

export const conversations = pgTable(
  "mizan_conversations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    guestSessionId: uuid("guest_session_id").references(() => guestSessions.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull().default("محادثة جديدة"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("mizan_conv_user_idx").on(table.userId),
    index("mizan_conv_user_updated_idx").on(table.userId, table.updatedAt),
    index("mizan_conv_guest_idx").on(table.guestSessionId),
  ]
);

export const messages = pgTable(
  "mizan_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    role: text("role").notNull(), // user | assistant
    content: text("content").notNull(),
    structuredCard: jsonb("structured_card"),
    feedback: text("feedback"), // up | down | null
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("mizan_msg_conv_idx").on(table.conversationId),
    index("mizan_msg_conv_created_idx").on(table.conversationId, table.createdAt),
  ]
);

export const meals = pgTable(
  "mizan_meals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    mealType: text("meal_type").notNull().default("lunch"), // breakfast | lunch | dinner | snack | custom
    quantityGrams: real("quantity_grams").notNull().default(100),
    calories: real("calories").notNull().default(0),
    protein: real("protein").notNull().default(0),
    carbs: real("carbs").notNull().default(0),
    fat: real("fat").notNull().default(0),
    fiber: real("fiber"),
    source: text("source").notNull().default("verified_db"), // verified_db | estimate
    idempotencyKey: text("idempotency_key"),
    loggedDate: text("logged_date").notNull(), // YYYY-MM-DD in user's local day
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("mizan_meals_user_date_idx").on(table.userId, table.loggedDate),
    uniqueIndex("mizan_meals_user_idempotency_uq").on(table.userId, table.idempotencyKey),
  ]
);

export const rateLimits = pgTable(
  "mizan_rate_limits",
  {
    key: text("key").primaryKey(),
    count: integer("count").notNull().default(1),
    resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("mizan_rate_limits_reset_idx").on(table.resetAt)]
);

export const dailyActivities = pgTable(
  "mizan_daily_activities",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    activityDate: text("activity_date").notNull(), // YYYY-MM-DD in user's timezone
    category: text("category").notNull(), // sport_training | strength | cardio | daily_movement
    activityType: text("activity_type").notNull(),
    durationMinutes: integer("duration_minutes").notNull().default(30),
    intensity: text("intensity").notNull().default("moderate"), // low | moderate | high
    isRecovery: boolean("is_recovery").notNull().default(false),
    completedAt: timestamp("completed_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("mizan_daily_act_user_date_idx").on(table.userId, table.activityDate),
    uniqueIndex("mizan_daily_act_user_date_cat_uq").on(
      table.userId,
      table.activityDate,
      table.category
    ),
  ]
);

export const dailyActivitySummaries = pgTable(
  "mizan_daily_activity_summaries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    activityDate: text("activity_date").notNull(), // YYYY-MM-DD in user's timezone
    completedCategories: jsonb("completed_categories").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    completedCount: integer("completed_count").notNull().default(0),
    totalGoals: integer("total_goals").notNull().default(4),
    completionPct: integer("completion_pct").notNull().default(0),
    allGoalsCompleted: boolean("all_goals_completed").notNull().default(false),
    qualifiesForStreak: boolean("qualifies_for_streak").notNull().default(false),
    isRecoveryDay: boolean("is_recovery_day").notNull().default(false),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("mizan_act_sum_user_date_idx").on(table.userId, table.activityDate),
    uniqueIndex("mizan_act_sum_user_date_uq").on(table.userId, table.activityDate),
  ]
);

export const userAchievements = pgTable(
  "mizan_user_achievements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    achievementCode: text("achievement_code").notNull(),
    titleEn: text("title_en").notNull(),
    titleAr: text("title_ar").notNull(),
    unlockedAt: timestamp("unlocked_at", { withTimezone: true }).defaultNow().notNull(),
    metadata: jsonb("metadata"),
  },
  (table) => [
    index("mizan_ach_user_idx").on(table.userId),
    uniqueIndex("mizan_ach_user_code_uq").on(table.userId, table.achievementCode),
  ]
);
