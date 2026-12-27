import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

function getDatabaseUrl(): string {
  const url = (process.env.DATABASE_URL || "").trim().replace(/^["']|["']$/g, "");
  if (!url) {
    throw new Error("DATABASE_URL is not configured on the server.");
  }
  return url;
}

export const sql = neon(getDatabaseUrl());
export const db = drizzle(sql, { schema });
