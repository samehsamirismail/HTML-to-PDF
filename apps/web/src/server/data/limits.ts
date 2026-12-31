import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { db } from "../db/client.ts";
import { rateLimit } from "../db/schema.ts";

/** Adds one to a counter in a single statement, so parallel requests cannot pass together. */
export async function addToCounter(key: string, windowSeconds: number, amount = 1): Promise<{ count: number; endsAt: Date }> {
  const start = sql`to_timestamp(floor(extract(epoch from now()) / ${windowSeconds}::int) * ${windowSeconds}::int)`;
  const [row] = await db()
    .insert(rateLimit)
    .values({ key, windowStart: start, count: amount, expiresAt: sql`${start} + make_interval(secs => ${windowSeconds}::int)` })
    .onConflictDoUpdate({
      target: [rateLimit.key, rateLimit.windowStart],
      set: { count: sql`${rateLimit.count} + ${amount}` },
    })
    .returning();
  return { count: row!.count, endsAt: row!.expiresAt };
}

export async function giveBack(key: string, endsAt: Date): Promise<void> {
  await db()
    .update(rateLimit)
    .set({ count: sql`greatest(${rateLimit.count} - 1, 0)` })
    .where(and(eq(rateLimit.key, key), eq(rateLimit.expiresAt, endsAt)));
}
