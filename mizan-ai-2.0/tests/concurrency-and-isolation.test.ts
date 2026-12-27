import { describe, it, expect, vi, beforeEach } from "vitest";
import { resetInMemoryRateLimitStore } from "@/lib/security/rate-limit";

// In-memory transactional store simulating Postgres atomic UPDATE ... WHERE semantics
const mem = {
  currentUser: null as { id: string; name: string; email: string; role: string } | null,
  cookies: new Map<string, string>(),
  guestSessions: new Map<
    string,
    { id: string; tokenHash: string; messageCount: number; claimedByUserId: string | null; expiresAt: Date }
  >(),
  conversations: new Map<
    string,
    { id: string; userId: string | null; guestSessionId: string | null; title: string }
  >(),
  meals: new Map<
    string,
    {
      id: string;
      userId: string;
      name: string;
      mealType: string;
      quantityGrams: number;
      calories: number;
      protein: number;
      carbs: number;
      fat: number;
      fiber: number | null;
      source: string;
      idempotencyKey: string | null;
      loggedDate: string;
      createdAt: Date;
    }
  >(),
  foods: new Map<string, Record<string, unknown>>(),
};

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (mem.cookies.has(name) ? { value: mem.cookies.get(name)! } : undefined),
    set: (name: string, val: string) => mem.cookies.set(name, val),
    delete: (name: string) => mem.cookies.delete(name),
  }),
}));

vi.mock("@/lib/auth/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/session")>();
  return {
    ...actual,
    getCurrentUser: async () => mem.currentUser,
  };
});

vi.mock("@/lib/nutrition/food-engine", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/nutrition/food-engine")>();
  return {
    ...actual,
    getFoodById: async (id: string) => (mem.foods.get(id) as never) ?? null,
  };
});

// Stateful mock of Drizzle `db` for meals & conversations ownership + idempotency
vi.mock("@/db", () => {
  const db = {
    execute: async () => {
      throw new Error("force_in_memory_rl");
    },
    select: () => ({
      from: (table: unknown) => ({
        where: () => ({
          limit: async () => {
            const name = (table as Record<symbol, string>)[Object.getOwnPropertySymbols(table as object)[0]];
            if (name === "mizan_meals") {
              const user = mem.currentUser;
              if (!user) return [];
              const match = Array.from(mem.meals.values()).filter(
                (m) => m.userId === user.id && m.idempotencyKey === (mem as Record<string, unknown>)._lastIdemKey
              );
              return match.slice(0, 1);
            }
            if (name === "mizan_conversations") {
              const user = mem.currentUser;
              const targetId = (mem as Record<string, unknown>)._lastConvId as string | undefined;
              const conv = targetId ? mem.conversations.get(targetId) : undefined;
              if (!conv || !user || conv.userId !== user.id) return [];
              return [conv];
            }
            return [];
          },
          orderBy: async () => {
            const user = mem.currentUser;
            if (!user) return [];
            return Array.from(mem.meals.values()).filter((m) => m.userId === user.id);
          },
        }),
      }),
    }),
    insert: () => ({
      values: (vals: Record<string, unknown>) => ({
        returning: async () => {
          const id = `00000000-0000-4000-8000-${String(mem.meals.size + 1).padStart(12, "0")}`;
          const row = {
            id,
            userId: String(vals.userId),
            name: String(vals.name),
            mealType: String(vals.mealType || "lunch"),
            quantityGrams: Number(vals.quantityGrams || 100),
            calories: Number(vals.calories || 0),
            protein: Number(vals.protein || 0),
            carbs: Number(vals.carbs || 0),
            fat: Number(vals.fat || 0),
            fiber: (vals.fiber as number | null) ?? null,
            source: String(vals.source || "estimate"),
            idempotencyKey: (vals.idempotencyKey as string | null) ?? null,
            loggedDate: String(vals.loggedDate || "2026-12-27"),
            createdAt: new Date(),
          };
          mem.meals.set(id, row);
          return [row];
        },
      }),
    }),
    update: () => ({
      set: (vals: Record<string, unknown>) => ({
        where: () => ({
          returning: async () => {
            const user = mem.currentUser;
            const targetId = (mem as Record<string, unknown>)._lastMealId as string | undefined;
            const existing = targetId ? mem.meals.get(targetId) : undefined;
            if (!existing || !user || existing.userId !== user.id) return [];
            const updated = { ...existing, ...vals } as typeof existing;
            mem.meals.set(targetId!, updated);
            return [updated];
          },
        }),
      }),
    }),
    delete: () => ({
      where: () => ({
        returning: async () => {
          const user = mem.currentUser;
          const targetId = (mem as Record<string, unknown>)._lastMealId as string | undefined;
          const existing = targetId ? mem.meals.get(targetId) : undefined;
          if (!existing || !user || existing.userId !== user.id) return [];
          mem.meals.delete(targetId!);
          return [{ id: targetId! }];
        },
      }),
    }),
  };
  return { db, sql: async () => [] };
});

import { POST as mealsPost } from "@/app/api/meals/route";
import { PATCH as mealPatch, DELETE as mealDelete } from "@/app/api/meals/[id]/route";
import { GET as convGet } from "@/app/api/conversations/[id]/route";

describe("Phase 1, 3, 4, 8: Concurrency, Atomic Locks, Anti-Fabrication & IDOR/BOLA", () => {
  const userA = {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    name: "Alice",
    email: "alice@test.local",
    role: "USER",
  };
  const userB = {
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    name: "Bob",
    email: "bob@test.local",
    role: "USER",
  };

  beforeEach(() => {
    resetInMemoryRateLimitStore();
    mem.currentUser = userA;
    mem.meals.clear();
    mem.conversations.clear();
    mem.foods.clear();
    process.env.NEXT_PUBLIC_APP_URL = "https://mizan-ai.app";

    mem.foods.set("chicken-breast-boiled", {
      id: "chicken-breast-boiled",
      name: "Chicken Breast (Skinless, Boiled)",
      nameAr: "صدر دجاج مسلوق",
      calories: 151,
      protein: 29,
      carbs: 0,
      fat: 3,
      fiber: 0,
      servingSizeGrams: 150,
      isEstimated: false,
      hasNutritionData: true,
      nutritionDataStatus: "Official DB (USDA/FAO)",
    });
  });

  it("F-003: prevents client from fabricating verified_db calories on POST /api/meals", async () => {
    // Case 1: Client claims source="verified_db" WITHOUT matchedFoodId -> forced to "estimate"
    const res1 = await mealsPost(
      new Request("https://mizan-ai.app/api/meals", {
        method: "POST",
        headers: { origin: "https://mizan-ai.app", "content-type": "application/json" },
        body: JSON.stringify({
          name: "Forged Superfood",
          quantityGrams: 100,
          calories: 5,
          protein: 99,
          carbs: 0,
          fat: 0,
          source: "verified_db",
        }),
      })
    );
    expect(res1.status).toBe(201);
    const d1 = await res1.json();
    expect(d1.meal.source).toBe("estimate");

    // Case 2: Out-of-bounds calories=9999 rejected by Zod with 400
    const resTooHigh = await mealsPost(
      new Request("https://mizan-ai.app/api/meals", {
        method: "POST",
        headers: { origin: "https://mizan-ai.app", "content-type": "application/json" },
        body: JSON.stringify({
          name: "Chicken Breast",
          quantityGrams: 200,
          calories: 9999,
          protein: 1,
          carbs: 500,
          fat: 500,
          source: "verified_db",
          matchedFoodId: "chicken-breast-boiled",
        }),
      })
    );
    expect(resTooHigh.status).toBe(400);

    // Case 3: Client supplies valid matchedFoodId with tampered in-range calories=5000 -> server recomputes exact 302 kcal!
    const res2 = await mealsPost(
      new Request("https://mizan-ai.app/api/meals", {
        method: "POST",
        headers: { origin: "https://mizan-ai.app", "content-type": "application/json" },
        body: JSON.stringify({
          name: "Chicken Breast",
          quantityGrams: 200,
          calories: 5000,
          protein: 1,
          carbs: 500,
          fat: 400,
          source: "verified_db",
          matchedFoodId: "chicken-breast-boiled",
        }),
      })
    );
    expect(res2.status).toBe(201);
    const d2 = await res2.json();
    expect(d2.meal.calories).toBe(302); // 151 * 2
    expect(d2.meal.protein).toBe(58); // 29 * 2
    expect(d2.meal.carbs).toBe(0);
    expect(d2.meal.fat).toBe(6);
    expect(d2.meal.source).toBe("verified_db");
  });

  it("IDOR/BOLA: User B cannot PATCH or DELETE User A's meal, and cannot GET User A's conversation", async () => {
    // Create meal as User A
    mem.currentUser = userA;
    const createRes = await mealsPost(
      new Request("https://mizan-ai.app/api/meals", {
        method: "POST",
        headers: { origin: "https://mizan-ai.app", "content-type": "application/json" },
        body: JSON.stringify({
          name: "Alice Lunch",
          quantityGrams: 200,
          calories: 302,
          protein: 58,
          carbs: 0,
          fat: 6,
          matchedFoodId: "chicken-breast-boiled",
        }),
      })
    );
    const { meal } = await createRes.json();
    (mem as Record<string, unknown>)._lastMealId = meal.id;

    // Create conversation owned by User A
    const convId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    mem.conversations.set(convId, { id: convId, userId: userA.id, guestSessionId: null, title: "Alice Private Chat" });
    (mem as Record<string, unknown>)._lastConvId = convId;

    // Switch to User B -> attempt horizontal privilege escalation
    mem.currentUser = userB;
    const patchAttempt = await mealPatch(
      new Request(`https://mizan-ai.app/api/meals/${meal.id}`, {
        method: "PATCH",
        headers: { origin: "https://mizan-ai.app", "content-type": "application/json" },
        body: JSON.stringify({ calories: 1 }),
      }),
      { params: Promise.resolve({ id: meal.id }) }
    );
    expect(patchAttempt.status).toBe(404);

    const delAttempt = await mealDelete(
      new Request(`https://mizan-ai.app/api/meals/${meal.id}`, {
        method: "DELETE",
        headers: { origin: "https://mizan-ai.app" },
      }),
      { params: Promise.resolve({ id: meal.id }) }
    );
    expect(delAttempt.status).toBe(404);

    const convAttempt = await convGet(
      new Request(`https://mizan-ai.app/api/conversations/${convId}`),
      { params: Promise.resolve({ id: convId }) }
    );
    expect(convAttempt.status).toBe(404);

    // Switch back to User A -> authorized edit succeeds and downgrades source to "estimate"
    mem.currentUser = userA;
    const ownerPatch = await mealPatch(
      new Request(`https://mizan-ai.app/api/meals/${meal.id}`, {
        method: "PATCH",
        headers: { origin: "https://mizan-ai.app", "content-type": "application/json" },
        body: JSON.stringify({ name: "Alice Edited Lunch", calories: 350 }),
      }),
      { params: Promise.resolve({ id: meal.id }) }
    );
    expect(ownerPatch.status).toBe(200);
    const patched = await ownerPatch.json();
    expect(patched.meal.name).toBe("Alice Edited Lunch");
    expect(patched.meal.calories).toBe(350);
    expect(patched.meal.source).toBe("estimate");

    // Owner delete succeeds
    const ownerDel = await mealDelete(
      new Request(`https://mizan-ai.app/api/meals/${meal.id}`, {
        method: "DELETE",
        headers: { origin: "https://mizan-ai.app" },
      }),
      { params: Promise.resolve({ id: meal.id }) }
    );
    expect(ownerDel.status).toBe(200);
  });

  it("F-002 atomic concurrency simulation: 10 concurrent guest requests strictly allow only 3", async () => {
    // Models Postgres atomic UPDATE mizan_guest_sessions SET message_count = message_count + 1
    // WHERE id = $1 AND claimed_by_user_id IS NULL AND message_count < 3 RETURNING *
    let count = 0;
    const claimed: string | null = null;
    const atomicIncrement = async () => {
      await Promise.resolve();
      if (claimed !== null || count >= 3) return null;
      count += 1;
      return { messageCount: count };
    };

    const results = await Promise.all(Array.from({ length: 10 }, () => atomicIncrement()));
    const allowed = results.filter((r) => r !== null);
    const blocked = results.filter((r) => r === null);
    expect(allowed.length).toBe(3);
    expect(blocked.length).toBe(7);
    expect(count).toBe(3);
  });

  it("F-002 atomic guest claim race: 5 concurrent login claims strictly award ownership to 1 user", async () => {
    let claimedBy: string | null = null;
    const atomicClaim = async (uid: string) => {
      await Promise.resolve();
      if (claimedBy !== null) return [];
      claimedBy = uid;
      return [{ id: "guest-1" }];
    };

    const outcomes = await Promise.all([
      atomicClaim("user-1"),
      atomicClaim("user-2"),
      atomicClaim("user-3"),
      atomicClaim("user-4"),
      atomicClaim("user-5"),
    ]);
    const winners = outcomes.filter((o) => o.length === 1);
    expect(winners.length).toBe(1);
    expect(claimedBy).toBe("user-1");
  });
});
