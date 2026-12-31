import "server-only";
import type { ConversionOptions, ConversionState, Format } from "@app/shared";
import { and, arrayContains, asc, count, desc, eq, gt, inArray, lt, min, or, sql } from "drizzle-orm";
import { db, type Tx } from "../db/client.ts";
import { conversion, conversionPage, fileDeletion, outputFile, quotaUse, termsAcceptance, user } from "../db/schema.ts";

export type ConversionRow = typeof conversion.$inferSelect;
export type FileRow = typeof outputFile.$inferSelect;

const DAY_AGO = sql`now() - interval '24 hours'`;

export type NewConversion = {
  sourceAddress: string;
  siteDomain: string;
  title: string;
  pageDir: "ltr" | "rtl";
  formats: Format[];
  options: ConversionOptions;
  pages: string[];
  idempotencyKey: string;
};

export type Limits = { perDay: number; active: number };
export type CreateOutcome =
  | { kind: "created" | "existing"; id: string }
  | { kind: "active" }
  | { kind: "limit"; nextAt: Date }
  | { kind: "terms" };

/** CNV-14, CNV-15. The lock on the user's row makes two quick requests wait for each other. */
export async function createConversion(
  userId: string,
  input: NewConversion,
  limits: Limits,
  terms: { version: string; confirmed: boolean },
): Promise<CreateOutcome> {
  return db().transaction(async (tx) => {
    await tx.select({ id: user.id }).from(user).where(eq(user.id, userId)).for("update");
    const [same] = await tx
      .select({ id: conversion.id })
      .from(conversion)
      .where(and(eq(conversion.userId, userId), eq(conversion.idempotencyKey, input.idempotencyKey)));
    if (same) return { kind: "existing", id: same.id };

    if (terms.confirmed) {
      await tx.insert(termsAcceptance).values({ userId, termsVersion: terms.version }).onConflictDoNothing();
    } else {
      const accepted = await tx
        .select({ userId: termsAcceptance.userId })
        .from(termsAcceptance)
        .where(and(eq(termsAcceptance.userId, userId), eq(termsAcceptance.termsVersion, terms.version)));
      if (!accepted.length) return { kind: "terms" };
    }

    const [active] = await tx
      .select({ total: count() })
      .from(conversion)
      .where(and(eq(conversion.userId, userId), inArray(conversion.status, ["queued", "running"])));
    if (active!.total >= limits.active) return { kind: "active" };
    const used = await quotaIn(tx, userId);
    if (used.count >= limits.perDay) return { kind: "limit", nextAt: used.nextAt! };

    const { pages, ...fields } = input;
    const [row] = await tx
      .insert(conversion)
      .values({ ...fields, userId, pagesTotal: pages.length })
      .returning({ id: conversion.id });
    const id = row!.id;
    await tx.insert(conversionPage).values(pages.map((address, position) => ({ conversionId: id, position, address })));
    await tx.insert(quotaUse).values({ conversionId: id, userId });
    return { kind: "created", id };
  });
}

async function quotaIn(tx: Pick<Tx, "select">, userId: string): Promise<{ count: number; nextAt: Date | null }> {
  const [row] = await tx
    .select({ total: count(), first: min(quotaUse.usedAt) })
    .from(quotaUse)
    .where(and(eq(quotaUse.userId, userId), gt(quotaUse.usedAt, DAY_AGO)));
  return { count: row!.total, nextAt: row!.first ? new Date(row!.first.getTime() + 86_400_000) : null };
}

export const usedQuota = (userId: string) => quotaIn(db(), userId);

const owned = (userId: string, id: string) => and(eq(conversion.userId, userId), eq(conversion.id, id));

export async function findConversion(userId: string, id: string) {
  const [row] = await db().select().from(conversion).where(owned(userId, id));
  if (!row) return undefined;
  const [files, pages, ahead] = await Promise.all([
    filesOf([id]),
    db().select().from(conversionPage).where(eq(conversionPage.conversionId, id)).orderBy(asc(conversionPage.position)),
    row.status === "queued"
      ? db().select({ total: count() }).from(conversion).where(and(eq(conversion.status, "queued"), lt(conversion.queuedAt, row.queuedAt)))
      : [{ total: 0 }],
  ]);
  return { row, files, pages, ahead: ahead[0]!.total };
}

export function filesOf(conversionIds: string[]): Promise<FileRow[]> {
  if (!conversionIds.length) return Promise.resolve([]);
  return db().select().from(outputFile).where(inArray(outputFile.conversionId, conversionIds)).orderBy(desc(outputFile.format));
}

export type ListFilter = { search?: string; format?: Format; status?: ConversionState; cursor?: { at: Date; id: string }; limit: number };

/** FIL-01, FIL-02. Wildcards typed by the user are matched as plain characters. */
export async function listConversions(userId: string, filter: ListFilter): Promise<ConversionRow[]> {
  const pattern = filter.search && `%${filter.search.replace(/[\\%_]/g, "\\$&")}%`;
  return db()
    .select()
    .from(conversion)
    .where(
      and(
        eq(conversion.userId, userId),
        pattern ? sql`(${conversion.title} ILIKE ${pattern} OR ${conversion.sourceAddress} ILIKE ${pattern})` : undefined,
        filter.format && arrayContains(conversion.formats, [filter.format]),
        filter.status && eq(conversion.status, filter.status),
        filter.cursor &&
          or(
            lt(conversion.createdAt, filter.cursor.at),
            and(eq(conversion.createdAt, filter.cursor.at), lt(conversion.id, filter.cursor.id)),
          ),
      ),
    )
    .orderBy(desc(conversion.createdAt), desc(conversion.id))
    .limit(filter.limit);
}

export async function countConversions(userId: string): Promise<number> {
  const [row] = await db().select({ total: count() }).from(conversion).where(eq(conversion.userId, userId));
  return row!.total;
}

/** CNV-10, CNV-14: a cancelled job counts only if it had started. */
export async function cancelConversion(userId: string, id: string): Promise<boolean> {
  return db().transaction(async (tx) => {
    const [row] = await tx.select().from(conversion).where(owned(userId, id)).for("update");
    if (!row || (row.status !== "queued" && row.status !== "running")) return false;
    await tx
      .update(conversion)
      .set({ status: "cancelled", finishedAt: sql`now()`, jobTokenHash: null, step: null })
      .where(eq(conversion.id, id));
    if (row.attempts === 0) await tx.delete(quotaUse).where(eq(quotaUse.conversionId, id));
    await dropFiles(tx, id);
    return true;
  });
}

/** Files go on the removal list in the same transaction that forgets them. */
export async function dropFiles(tx: Tx, conversionId: string): Promise<void> {
  const files = await tx
    .delete(outputFile)
    .where(eq(outputFile.conversionId, conversionId))
    .returning({ storageKey: outputFile.storageKey });
  if (files.length) await tx.insert(fileDeletion).values(files).onConflictDoNothing();
}

/** FIL-03. Deleting does not give the conversion back (architecture 18.2). */
export async function deleteConversion(userId: string, id: string): Promise<boolean> {
  return db().transaction(async (tx) => {
    const [row] = await tx.select().from(conversion).where(owned(userId, id)).for("update");
    if (!row) return false;
    if (row.status === "queued" && row.attempts === 0) await tx.delete(quotaUse).where(eq(quotaUse.conversionId, id));
    await dropFiles(tx, id);
    await tx.delete(conversion).where(eq(conversion.id, id));
    return true;
  });
}

/** SEC-05: a file is found only through a finished conversion of its owner. */
export async function findDownload(userId: string, fileId: string) {
  const [row] = await db()
    .select({ file: outputFile, title: conversion.title, domain: conversion.siteDomain })
    .from(outputFile)
    .innerJoin(conversion, eq(conversion.id, outputFile.conversionId))
    .where(
      and(
        eq(outputFile.id, fileId),
        eq(conversion.userId, userId),
        eq(conversion.status, "completed"),
        gt(conversion.expiresAt, sql`now()`),
      ),
    );
  return row;
}
