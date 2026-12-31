import "server-only";
import { drizzle, type NodePgDatabase, type NodePgTransaction } from "drizzle-orm/node-postgres";
import type { ExtractTablesWithRelations } from "drizzle-orm";
import pg from "pg";
import { env } from "../env.ts";
import * as schema from "./schema.ts";

type Schema = typeof schema;
export type Db = NodePgDatabase<Schema>;
export type Tx = NodePgTransaction<Schema, ExtractTablesWithRelations<Schema>>;

// Development reloads modules, so the pool lives on the global object.
const store = globalThis as { appPool?: pg.Pool };

function pool(): pg.Pool {
  if (!store.appPool) {
    store.appPool = new pg.Pool({ connectionString: env().DATABASE_URL, max: 10, statement_timeout: 10_000 });
    // An idle connection that drops must not end the process.
    store.appPool.on("error", () => {});
  }
  return store.appPool;
}

let instance: Db | undefined;
export function db(): Db {
  return (instance ??= drizzle(pool(), { schema }));
}

export async function closeDb(): Promise<void> {
  await store.appPool?.end();
  store.appPool = undefined;
  instance = undefined;
}
