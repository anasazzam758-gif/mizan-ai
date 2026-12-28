import { NextResponse } from "next/server";
import { db } from "@/db";
import { userProfiles } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getCurrentUser } from "@/lib/auth/session";
import { calculateDailyTargets } from "@/lib/nutrition/calculator";
import { getAllFoodsForRecommendations } from "@/lib/nutrition/food-engine";
import {
  buildPersonalizedFoodRecommendations,
  normalizeSportId,
  SPORTS_CATALOG,
} from "@/lib/nutrition/sports-engine";
import { checkRateLimitDistributed, getClientIp } from "@/lib/security/rate-limit";
import { getOrLoadUserCache } from "@/lib/cache/user-cache";
import { recordAppError } from "@/lib/monitoring/error-tracker";

const NO_STORE = { "Cache-Control": "no-store, private" };
const VALID_GOALS = new Set(["weight_loss", "maintain", "muscle_gain", "healthy_eating", "performance"]);
const VALID_INTENSITIES = new Set(["low", "moderate", "high"]);

export async function GET(req: Request) {
  const user = await getCurrentUser();
  const ip = getClientIp(req);
  const rlKey = user ? `sports:rec:u:${user.id}` : `sports:rec:ip:${ip}`;
  const rl = await checkRateLimitDistributed(rlKey, 60, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  try {
    const url = new URL(req.url);
    const sportParam = url.searchParams.get("sport");
    const goalParam = url.searchParams.get("goal");
    const intensityParam = url.searchParams.get("intensity");

    const profile = user
      ? await getOrLoadUserCache(user.id, "profile", 10_000, async () => {
          const [p] = await db
            .select()
            .from(userProfiles)
            .where(eq(userProfiles.userId, user.id))
            .limit(1);
          return p ?? null;
        })
      : null;

    const primarySport = normalizeSportId(sportParam || profile?.primarySport || "general_fitness");
    const goal =
      goalParam && VALID_GOALS.has(goalParam)
        ? goalParam
        : profile?.goal || "maintain";
    const trainingIntensity =
      intensityParam && VALID_INTENSITIES.has(intensityParam)
        ? intensityParam
        : profile?.trainingIntensity || "moderate";

    const computedTargets =
      profile && profile.age && profile.sex && profile.heightCm && profile.weightKg
        ? calculateDailyTargets({
            age: profile.age,
            sex: profile.sex,
            heightCm: profile.heightCm,
            weightKg: profile.weightKg,
            activityLevel: profile.activityLevel || "moderate",
            goal,
            primarySport,
            trainingIntensity,
            exerciseFrequency: profile.exerciseFrequency,
          })
        : {
            dailyCalorieTarget: profile?.dailyCalorieTarget ?? 2000,
            dailyProteinTarget: profile?.dailyProteinTarget ?? 130,
            dailyCarbsTarget: profile?.dailyCarbsTarget ?? 220,
            dailyFatTarget: profile?.dailyFatTarget ?? 65,
            bmr: 1650,
            tdee: 2000,
          };

    const foods = await getAllFoodsForRecommendations();
    const recommendations = buildPersonalizedFoodRecommendations({
      foods,
      primarySport,
      goal,
      trainingIntensity,
      targets: computedTargets,
    });

    return NextResponse.json(
      {
        recommendations,
        targets: computedTargets,
        sportsCatalog: Object.values(SPORTS_CATALOG).map((s) => ({
          id: s.id,
          nameEn: s.nameEn,
          nameAr: s.nameAr,
          demandProfile: s.demandProfile,
          defaultGoals: s.defaultGoals,
        })),
      },
      { headers: NO_STORE }
    );
  } catch (err) {
    await recordAppError({
      route: "GET /api/sports/recommendations",
      errorCode: "SPORTS_RECS_FAILED",
      message: err instanceof Error ? err.message : String(err),
      statusCode: 500,
      userId: user?.id ?? null,
      userEmail: user?.email ?? null,
      userName: user?.name ?? null,
      ipAddress: ip,
      userAgent: req.headers.get("user-agent"),
    });
    return NextResponse.json(
      { error: "Failed to build sports recommendations." },
      { status: 500, headers: NO_STORE }
    );
  }
}
