import { NextResponse } from "next/server";
import { sql as neonSql } from "@/db";

const NO_STORE = { "Cache-Control": "no-store, private" };

/**
 * Lightweight, secret-free production health & schema readiness check.
 * Never returns database URLs, table rows, or sensitive configuration values.
 */
export async function GET() {
  const checkedAt = new Date().toISOString();

  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      { status: "degraded", dbConnected: false, schemaReady: false, checkedAt },
      { status: 503, headers: NO_STORE }
    );
  }

  try {
    const rows = (await neonSql`
      SELECT
        1 AS ok,
        to_regclass('public.mizan_daily_activities') IS NOT NULL AS has_activity_table,
        EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'mizan_profiles'
            AND column_name = 'primary_sport'
        ) AS has_sports_profile_columns
    `) as {
      ok: number;
      has_activity_table: boolean;
      has_sports_profile_columns: boolean;
    }[];

    const r = rows[0];
    const schemaReady = Boolean(r?.has_activity_table && r?.has_sports_profile_columns);

    return NextResponse.json(
      {
        status: schemaReady ? "ok" : "degraded",
        dbConnected: true,
        schemaReady,
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
        checkedAt,
      },
      { status: schemaReady ? 200 : 503, headers: NO_STORE }
    );
  } catch {
    return NextResponse.json(
      { status: "error", dbConnected: false, schemaReady: false, checkedAt },
      { status: 503, headers: NO_STORE }
    );
  }
}
