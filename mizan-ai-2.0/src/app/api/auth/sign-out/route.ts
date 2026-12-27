import { NextResponse } from "next/server";
import { destroySession } from "@/lib/auth/session";
import { verifySameOrigin } from "@/lib/security/csrf";

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  await destroySession();
  return NextResponse.json({ ok: true });
}
