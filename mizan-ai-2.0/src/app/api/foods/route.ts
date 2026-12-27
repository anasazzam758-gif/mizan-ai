import { NextResponse } from "next/server";
import { listFoodsFromDb } from "@/lib/nutrition/food-engine";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = url.searchParams.get("q") || "";
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit") || 24)));
  const offset = Math.max(0, Number(url.searchParams.get("offset") || 0));

  const foods = await listFoodsFromDb(q, limit, offset);
  return NextResponse.json({ foods });
}
