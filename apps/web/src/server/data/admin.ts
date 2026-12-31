import "server-only";
import type { ConversionState, PageError } from "@app/shared";
import { and, count, desc, eq, gt, lt, or, sql } from "drizzle-orm";
import { db } from "../db/client.ts";
import { activityLog, blockedSite, conversion, session, user } from "../db/schema.ts";

// ADM-03: nothing here selects a title, a full address or a file.

export type Cursor = { at: Date; id: string } | undefined;

export async function totals(hours: number) {
  const since = sql`now() - make_interval(hours => ${hours}::int)`;
  const [[people], [numbers], reasons] = await Promise.all([
    db()
      .select({ total: count(), recent: sql<number>`count(*) filter (where ${user.createdAt} > ${since})::int` })
      .from(user)
      .where(eq(user.role, "user")),
    db()
      .select({
        total: count(),
        succeeded: sql<number>`count(*) filter (where ${conversion.status} in ('completed', 'expired'))::int`,
        failed: sql<number>`count(*) filter (where ${conversion.status} = 'failed')::int`,
        seconds: sql<number | null>`avg(extract(epoch from ${conversion.finishedAt} - ${conversion.startedAt})) filter (where ${conversion.status} in ('completed', 'expired'))::float8`,
        waiting: sql<number>`count(*) filter (where ${conversion.status} = 'queued')::int`,
      })
      .from(conversion)
      .where(gt(conversion.createdAt, since)),
    db()
      .select({ code: conversion.errorCode, total: count() })
      .from(conversion)
      .where(and(gt(conversion.createdAt, since), eq(conversion.status, "failed")))
      .groupBy(conversion.errorCode)
      .orderBy(desc(count())),
  ]);
  return { people: people!, numbers: numbers!, reasons };
}

export async function listUsers(cursor: Cursor, limit: number) {
  const used = db()
    .select({ userId: conversion.userId, total: count().as("total") })
    .from(conversion)
    .groupBy(conversion.userId)
    .as("used");
  return db()
    .select({ user, conversions: sql<number>`coalesce(${used.total}, 0)::int` })
    .from(user)
    .leftJoin(used, eq(used.userId, user.id))
    .where(cursor && or(lt(user.createdAt, cursor.at), and(eq(user.createdAt, cursor.at), lt(user.id, cursor.id))))
    .orderBy(desc(user.createdAt), desc(user.id))
    .limit(limit);
}

export async function listConversions(filter: { status?: ConversionState; errorCode?: PageError; cursor: Cursor; limit: number }) {
  const { cursor } = filter;
  return db()
    .select({
      id: conversion.id,
      userId: conversion.userId,
      domain: conversion.siteDomain,
      status: conversion.status,
      errorCode: conversion.errorCode,
      createdAt: conversion.createdAt,
      startedAt: conversion.startedAt,
      finishedAt: conversion.finishedAt,
    })
    .from(conversion)
    .where(
      and(
        filter.status && eq(conversion.status, filter.status),
        filter.errorCode && eq(conversion.errorCode, filter.errorCode),
        cursor && or(lt(conversion.createdAt, cursor.at), and(eq(conversion.createdAt, cursor.at), lt(conversion.id, cursor.id))),
      ),
    )
    .orderBy(desc(conversion.createdAt), desc(conversion.id))
    .limit(filter.limit);
}

const record = (actorId: string, action: string, targetId: string) => ({ actorId, action, targetId, result: "done" });

/** ADM-05: every change and its log entry are saved together or not at all. */
export async function setUserStatus(adminId: string, userId: string, status: "active" | "suspended"): Promise<boolean> {
  return db().transaction(async (tx) => {
    const rows = await tx
      .update(user)
      .set({ status, updatedAt: new Date() })
      .where(and(eq(user.id, userId), eq(user.role, "user")))
      .returning({ id: user.id });
    if (!rows.length) return false;
    if (status === "suspended") await tx.delete(session).where(eq(session.userId, userId));
    await tx.insert(activityLog).values(record(adminId, status === "suspended" ? "suspend_user" : "restore_user", userId));
    return true;
  });
}

export const listBlockedSites = () => db().select().from(blockedSite).orderBy(desc(blockedSite.createdAt));

export async function addBlockedSite(adminId: string, domain: string, reason: string): Promise<boolean> {
  return db().transaction(async (tx) => {
    const rows = await tx.insert(blockedSite).values({ domain, reason, adminId }).onConflictDoNothing().returning({ id: blockedSite.id });
    if (!rows.length) return false;
    await tx.insert(activityLog).values(record(adminId, "block_site", domain));
    return true;
  });
}

export async function removeBlockedSite(adminId: string, id: string): Promise<boolean> {
  return db().transaction(async (tx) => {
    const [row] = await tx.delete(blockedSite).where(eq(blockedSite.id, id)).returning({ domain: blockedSite.domain });
    if (!row) return false;
    await tx.insert(activityLog).values(record(adminId, "unblock_site", row.domain));
    return true;
  });
}

export async function listActivity(cursor: Cursor, limit: number) {
  return db()
    .select()
    .from(activityLog)
    .where(cursor && or(lt(activityLog.createdAt, cursor.at), and(eq(activityLog.createdAt, cursor.at), lt(activityLog.id, cursor.id))))
    .orderBy(desc(activityLog.createdAt), desc(activityLog.id))
    .limit(limit);
}
