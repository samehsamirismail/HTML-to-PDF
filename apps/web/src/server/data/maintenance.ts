import "server-only";
import { and, eq, inArray, isNull, lt, notExists, sql } from "drizzle-orm";
import { db } from "../db/client.ts";
import { account, addressCheck, conversion, fileDeletion, oneTimeCode, quotaUse, rateLimit, session, user, verification } from "../db/schema.ts";
import { dropFiles } from "./conversions.ts";
import { deleteUserIn } from "./users.ts";

const ago = (seconds: number) => sql`now() - make_interval(secs => ${seconds}::int)`;
const LOCK = 7_203_911;

/** Runs the tasks in one process only, even if two web servers overlap during a release. */
export async function withMaintenanceLock(run: () => Promise<void>): Promise<void> {
  await db().transaction(async (tx) => {
    const { rows } = await tx.execute<{ locked: boolean }>(sql`select pg_try_advisory_xact_lock(${LOCK}) as locked`);
    if (rows[0]?.locked) await run();
  });
}

/** NFR-06: a job whose converter went silent runs again once, then fails. */
export async function recoverJobs(): Promise<string[]> {
  return db().transaction(async (tx) => {
    const lost = and(eq(conversion.status, "running"), lt(conversion.heartbeatAt, ago(60)));
    const again = await tx
      .update(conversion)
      .set({ status: "queued", step: null, pagesDone: 0, jobTokenHash: null })
      .where(and(lost, lt(conversion.attempts, 2)))
      .returning({ id: conversion.id });
    for (const { id } of again) await dropFiles(tx, id);
    const failed = await tx.select({ id: conversion.id }).from(conversion).where(lost);
    return failed.map((row) => row.id);
  });
}

export async function jobsRunningOver(seconds: number): Promise<string[]> {
  const rows = await db()
    .select({ id: conversion.id })
    .from(conversion)
    .where(and(eq(conversion.status, "running"), lt(conversion.startedAt, ago(seconds))));
  return rows.map((row) => row.id);
}

export async function failLostChecks(): Promise<void> {
  const failed = { status: "failed", errorCode: "INTERNAL_ERROR", jobTokenHash: null } as const;
  await db().update(addressCheck).set(failed).where(and(eq(addressCheck.status, "running"), lt(addressCheck.heartbeatAt, ago(120))));
  await db().update(addressCheck).set(failed).where(and(eq(addressCheck.status, "queued"), lt(addressCheck.createdAt, ago(180))));
}

/** FIL-04: the entry stays, the file goes. */
export async function expireFiles(): Promise<void> {
  await db().transaction(async (tx) => {
    const rows = await tx
      .update(conversion)
      .set({ status: "expired" })
      .where(and(eq(conversion.status, "completed"), lt(conversion.expiresAt, sql`now()`)))
      .returning({ id: conversion.id });
    for (const { id } of rows) await dropFiles(tx, id);
  });
}

export async function filesToRemove(): Promise<string[]> {
  const rows = await db().select().from(fileDeletion).orderBy(fileDeletion.attempts, fileDeletion.createdAt).limit(100);
  return rows.map((row) => row.storageKey);
}

export async function fileRemoved(storageKey: string): Promise<void> {
  await db().delete(fileDeletion).where(eq(fileDeletion.storageKey, storageKey));
}

export async function fileNotRemoved(storageKeys: string[]): Promise<void> {
  if (!storageKeys.length) return;
  await db().update(fileDeletion).set({ attempts: sql`${fileDeletion.attempts} + 1` }).where(inArray(fileDeletion.storageKey, storageKeys));
}

/** PRD 11.3. */
export async function cleanUp(): Promise<void> {
  const DAY = 86_400;
  await db().delete(oneTimeCode).where(lt(oneTimeCode.expiresAt, ago(DAY)));
  await db().delete(verification).where(lt(verification.expiresAt, ago(DAY)));
  await db().delete(addressCheck).where(lt(addressCheck.createdAt, ago(DAY)));
  await db().delete(session).where(lt(session.expiresAt, sql`now()`));
  await db().delete(session).where(lt(session.lastUsedAt, ago(14 * DAY)));
  await db().delete(rateLimit).where(lt(rateLimit.expiresAt, sql`now()`));
  await db().delete(quotaUse).where(lt(quotaUse.usedAt, ago(2 * DAY)));
  await db().execute(sql`select purge_activity_log()`);
  // Sign-ups that never confirmed their email hold an address its owner may want.
  const abandoned = await db()
    .select({ id: user.id })
    .from(user)
    .where(
      and(
        eq(user.emailVerified, false),
        isNull(user.phoneNumber),
        lt(user.createdAt, ago(DAY)),
        notExists(db().select({ id: account.id }).from(account).where(and(eq(account.userId, user.id), eq(account.providerId, "facebook")))),
      ),
    )
    .limit(100);
  for (const { id } of abandoned) await db().transaction((tx) => deleteUserIn(tx, id));
}

export async function lastHour(): Promise<{ finished: number; succeeded: number }> {
  const [row] = await db()
    .select({
      finished: sql<number>`count(*)::int`,
      succeeded: sql<number>`count(*) filter (where ${conversion.status} = 'completed')::int`,
    })
    .from(conversion)
    .where(and(inArray(conversion.status, ["completed", "failed"]), sql`${conversion.finishedAt} > ${ago(3600)}`));
  return row!;
}

export async function counterValue(key: string): Promise<number> {
  const rows = await db().select({ count: rateLimit.count }).from(rateLimit).where(and(eq(rateLimit.key, key), sql`${rateLimit.expiresAt} > now()`));
  return rows[0]?.count ?? 0;
}
