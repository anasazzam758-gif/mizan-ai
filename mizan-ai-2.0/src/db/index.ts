import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import * as schema from "./schema";

function getDatabaseUrl(): string {
  const url = (process.env.DATABASE_URL || "").trim().replace(/^["']|["']$/g, "");
  if (!url) {
    throw new Error("DATABASE_URL is not configured on the server.");
  }
  return url;
}

let cachedSql: NeonQueryFunction<false, false> | null = null;
let cachedDb: NeonHttpDatabase<typeof schema> | null = null;

function getSqlInstance(): NeonQueryFunction<false, false> {
  if (!cachedSql) {
    cachedSql = neon(getDatabaseUrl());
  }
  return cachedSql;
}

function getDbInstance(): NeonHttpDatabase<typeof schema> {
  if (!cachedDb) {
    cachedDb = drizzle(getSqlInstance(), { schema });
  }
  return cachedDb;
}

export const sql: NeonQueryFunction<false, false> = new Proxy(
  (() => {}) as unknown as NeonQueryFunction<false, false>,
  {
    apply(_target, thisArg, argArray) {
      return Reflect.apply(getSqlInstance() as unknown as (...a: unknown[]) => unknown, thisArg, argArray);
    },
    get(_target, prop, receiver) {
      const inst = getSqlInstance();
      const val = Reflect.get(inst, prop, receiver);
      return typeof val === "function" ? val.bind(inst) : val;
    },
  }
);

export const db: NeonHttpDatabase<typeof schema> = new Proxy(
  {} as NeonHttpDatabase<typeof schema>,
  {
    get(_target, prop, receiver) {
      const inst = getDbInstance();
      const val = Reflect.get(inst, prop, receiver);
      return typeof val === "function" ? val.bind(inst) : val;
    },
  }
);
