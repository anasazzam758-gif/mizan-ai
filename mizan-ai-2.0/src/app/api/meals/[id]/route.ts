import { NextResponse } from "next/server";
import { db } from "@/db";
import { meals } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { getCurrentUser } from "@/lib/auth/session";
import { verifySameOrigin } from "@/lib/security/csrf";

export async function DELETE(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifySameOrigin(req)) return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  const deleted = await db
    .delete(meals)
    .where(and(eq(meals.id, id), eq(meals.userId, user.id)))
    .returning({ id: meals.id });

  if (deleted.length === 0) return NextResponse.json({ error: "Meal not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
