import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "../db/client.ts";
import { addressCheck, blockedSite } from "../db/schema.ts";

export type CheckRow = typeof addressCheck.$inferSelect;

export async function createCheck(userId: string, address: string): Promise<string> {
  const [row] = await db().insert(addressCheck).values({ userId, address }).returning({ id: addressCheck.id });
  return row!.id;
}

export async function findCheck(userId: string, id: string): Promise<CheckRow | undefined> {
  const [row] = await db().select().from(addressCheck).where(and(eq(addressCheck.userId, userId), eq(addressCheck.id, id)));
  return row;
}

export async function blockedDomains(): Promise<string[]> {
  const rows = await db().select({ domain: blockedSite.domain }).from(blockedSite);
  return rows.map((row) => row.domain);
}
