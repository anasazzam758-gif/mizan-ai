import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/session";
import { verifySameOrigin } from "@/lib/security/csrf";
import { checkRateLimitDistributed } from "@/lib/security/rate-limit";
import {
  deleteUserUsualMeal,
  listUserUsualMeals,
  saveUsualMealSchema,
  saveUserUsualMeal,
  touchUserUsualMeal,
} from "@/lib/nutrition/usual-meals";

const NO_STORE = { "Cache-Control": "no-store, private" };
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const touchSchema = z.object({
  id: z.string().uuid(),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  try {
    const usualMeals = await listUserUsualMeals(user.id);
    return NextResponse.json({ usualMeals }, { headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { error: "Failed to load saved usual meals." },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403, headers: NO_STORE });
  }
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Please sign in to save usual meals." }, { status: 401, headers: NO_STORE });
  }

  const rl = await checkRateLimitDistributed(`usual:post:${user.id}`, 30, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests." },
      { status: 429, headers: { ...NO_STORE, "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400, headers: NO_STORE });
  }

  const parsed = saveUsualMealSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid usual meal data." }, { status: 400, headers: NO_STORE });
  }

  try {
    const usualMeal = await saveUserUsualMeal(user.id, parsed.data);
    return NextResponse.json({ ok: true, usualMeal }, { status: 201, headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { error: "Failed to save usual meal." },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function PATCH(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403, headers: NO_STORE });
  }
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400, headers: NO_STORE });
  }

  const parsed = touchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid usual meal ID." }, { status: 400, headers: NO_STORE });
  }

  try {
    const ok = await touchUserUsualMeal(user.id, parsed.data.id);
    if (!ok) {
      return NextResponse.json({ error: "Usual meal not found." }, { status: 404, headers: NO_STORE });
    }
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { error: "Failed to update usual meal." },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function DELETE(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403, headers: NO_STORE });
  }
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }

  const url = new URL(req.url);
  const id = url.searchParams.get("id") || "";
  if (!UUID_REGEX.test(id)) {
    return NextResponse.json({ error: "Valid usual meal ID is required." }, { status: 400, headers: NO_STORE });
  }

  try {
    const ok = await deleteUserUsualMeal(user.id, id);
    if (!ok) {
      return NextResponse.json({ error: "Usual meal not found." }, { status: 404, headers: NO_STORE });
    }
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { error: "Failed to delete usual meal." },
      { status: 500, headers: NO_STORE }
    );
  }
}
