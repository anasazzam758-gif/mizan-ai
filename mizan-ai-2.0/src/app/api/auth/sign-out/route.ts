import { NextResponse } from "next/server";
import { destroySession } from "@/lib/auth/session";
import { verifySameOrigin } from "@/lib/security/csrf";

const NO_STORE = { "Cache-Control": "no-store, private" };

export async function POST(req: Request) {
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403, headers: NO_STORE });
  }
  const result = await destroySession();
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: "Session cookie cleared, but server revocation failed." },
      { status: 500, headers: NO_STORE }
    );
  }
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
