import "server-only";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { db } from "../db/client.ts";
import { oneTimeCode } from "../db/schema.ts";

const at = (purpose: string, destinationHash: string) =>
  and(eq(oneTimeCode.purpose, purpose), eq(oneTimeCode.destinationHash, destinationHash));

export async function findCode(purpose: string, destinationHash: string) {
  const [row] = await db().select().from(oneTimeCode).where(at(purpose, destinationHash));
  return row;
}

/** One row per purpose and destination, so a new code replaces the old one (AUTH-06). */
export async function replaceCode(row: { purpose: string; destinationHash: string; codeHash: string; expiresAt: Date }) {
  const fresh = { codeHash: row.codeHash, expiresAt: row.expiresAt, attempts: 0, usedAt: null, createdAt: sql`now()` };
  await db()
    .insert(oneTimeCode)
    .values(row)
    .onConflictDoUpdate({ target: [oneTimeCode.purpose, oneTimeCode.destinationHash], set: fresh });
}

/** Counts the attempt before the code is compared, so parallel guesses cannot exceed the limit. */
export async function countAttempt(purpose: string, destinationHash: string, limit: number) {
  const [row] = await db()
    .update(oneTimeCode)
    .set({ attempts: sql`${oneTimeCode.attempts} + 1` })
    .where(
      and(at(purpose, destinationHash), lt(oneTimeCode.attempts, limit), gt(oneTimeCode.expiresAt, sql`now()`), isNull(oneTimeCode.usedAt)),
    )
    .returning();
  return row;
}

export async function markCodeUsed(purpose: string, destinationHash: string): Promise<boolean> {
  const rows = await db()
    .update(oneTimeCode)
    .set({ usedAt: sql`now()` })
    .where(and(at(purpose, destinationHash), isNull(oneTimeCode.usedAt)))
    .returning({ purpose: oneTimeCode.purpose });
  return rows.length === 1;
}
