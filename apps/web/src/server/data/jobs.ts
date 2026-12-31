import "server-only";
import type { CheckResult, PageError, Progress } from "@app/shared";
import { USER_INPUT_ERRORS } from "@app/shared";
import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "../db/client.ts";
import { addressCheck, conversion, conversionPage, fileDeletion, outputFile, quotaUse, type ConversionNotes } from "../db/schema.ts";
import { dropFiles } from "./conversions.ts";

// The internal job API only. These functions find a job by its token, not by its owner.

export async function claimConversion(jobTokenHash: string) {
  const next = db()
    .select({ id: conversion.id })
    .from(conversion)
    .where(eq(conversion.status, "queued"))
    .orderBy(asc(conversion.queuedAt))
    .limit(1)
    .for("update", { skipLocked: true });
  const [row] = await db()
    .update(conversion)
    .set({
      status: "running",
      step: "opening",
      pagesDone: 0,
      startedAt: sql`now()`,
      heartbeatAt: sql`now()`,
      attempts: sql`${conversion.attempts} + 1`,
      jobTokenHash,
    })
    .where(eq(conversion.id, next))
    .returning();
  if (!row) return undefined;
  return { row, pages: await pagesOf(row.id) };
}

export async function claimCheck(jobTokenHash: string) {
  const next = db()
    .select({ id: addressCheck.id })
    .from(addressCheck)
    .where(eq(addressCheck.status, "queued"))
    .orderBy(asc(addressCheck.createdAt))
    .limit(1)
    .for("update", { skipLocked: true });
  const [row] = await db()
    .update(addressCheck)
    .set({ status: "running", heartbeatAt: sql`now()`, jobTokenHash })
    .where(eq(addressCheck.id, next))
    .returning();
  return row;
}

/** A token works for one job, and only while that job is running (architecture 9.3). */
export async function findRunningJob(id: string, jobTokenHash: string) {
  const [convert] = await db()
    .select()
    .from(conversion)
    .where(and(eq(conversion.id, id), eq(conversion.status, "running"), eq(conversion.jobTokenHash, jobTokenHash)));
  if (convert) return { kind: "convert" as const, row: convert };
  const [check] = await db()
    .select()
    .from(addressCheck)
    .where(and(eq(addressCheck.id, id), eq(addressCheck.status, "running"), eq(addressCheck.jobTokenHash, jobTokenHash)));
  return check && { kind: "check" as const, row: check };
}

const running = (id: string, tokenHash: string) =>
  and(eq(conversion.id, id), eq(conversion.status, "running"), eq(conversion.jobTokenHash, tokenHash));

export async function recordProgress(id: string, tokenHash: string, progress: Pick<Progress, "step" | "pagesDone">): Promise<boolean> {
  const rows = await db()
    .update(conversion)
    .set({ step: progress.step, pagesDone: sql`least(${progress.pagesDone}::int, ${conversion.pagesTotal})`, heartbeatAt: sql`now()` })
    .where(running(id, tokenHash))
    .returning({ id: conversion.id });
  return rows.length > 0;
}

/** Records a stored file. Returns false if the job ended meanwhile, so the caller removes the object. */
export async function addFile(
  id: string,
  tokenHash: string,
  file: { format: "pdf" | "epub"; sizeBytes: number; storageKey: string },
): Promise<boolean> {
  return db().transaction(async (tx) => {
    const [row] = await tx.select({ id: conversion.id }).from(conversion).where(running(id, tokenHash)).for("update");
    if (!row) {
      await tx.insert(fileDeletion).values({ storageKey: file.storageKey }).onConflictDoNothing();
      return false;
    }
    const old = await tx
      .delete(outputFile)
      .where(and(eq(outputFile.conversionId, id), eq(outputFile.format, file.format)))
      .returning({ storageKey: outputFile.storageKey });
    if (old.length) await tx.insert(fileDeletion).values(old).onConflictDoNothing();
    await tx.insert(outputFile).values({ conversionId: id, ...file });
    return true;
  });
}

export async function queueFileRemoval(storageKey: string): Promise<void> {
  await db().insert(fileDeletion).values({ storageKey }).onConflictDoNothing();
}

export type PageOutcome = { position: number; errorCode: PageError | null };

export async function completeConversion(
  id: string,
  tokenHash: string,
  done: { title: string; notes: ConversionNotes; pages: PageOutcome[]; retentionDays: number },
): Promise<boolean> {
  return db().transaction(async (tx) => {
    const rows = await tx
      .update(conversion)
      .set({
        status: "completed",
        title: done.title,
        notes: done.notes,
        step: null,
        jobTokenHash: null,
        finishedAt: sql`now()`,
        expiresAt: sql`now() + make_interval(days => ${done.retentionDays}::int)`,
      })
      .where(running(id, tokenHash))
      .returning({ id: conversion.id });
    if (!rows.length) return false;
    for (const page of done.pages) {
      await tx
        .update(conversionPage)
        .set({ status: page.errorCode ? "skipped" : "done", errorCode: page.errorCode })
        .where(and(eq(conversionPage.conversionId, id), eq(conversionPage.position, page.position)));
    }
    return true;
  });
}

/** CNV-14: the conversion is given back unless the user's input caused the failure. */
export async function failConversion(id: string, errorCode: PageError, tokenHash?: string): Promise<boolean> {
  return db().transaction(async (tx) => {
    const rows = await tx
      .update(conversion)
      .set({ status: "failed", errorCode, step: null, jobTokenHash: null, finishedAt: sql`now()` })
      .where(tokenHash ? running(id, tokenHash) : and(eq(conversion.id, id), eq(conversion.status, "running")))
      .returning({ id: conversion.id });
    if (!rows.length) return false;
    if (!USER_INPUT_ERRORS.includes(errorCode)) await tx.delete(quotaUse).where(eq(quotaUse.conversionId, id));
    await dropFiles(tx, id);
    return true;
  });
}

export async function finishCheck(id: string, tokenHash: string, outcome: { result: CheckResult } | { errorCode: PageError }): Promise<boolean> {
  const rows = await db()
    .update(addressCheck)
    .set({ ...outcome, status: "result" in outcome ? "completed" : "failed", jobTokenHash: null })
    .where(and(eq(addressCheck.id, id), eq(addressCheck.status, "running"), eq(addressCheck.jobTokenHash, tokenHash)))
    .returning({ id: addressCheck.id });
  return rows.length > 0;
}

export async function pagesOf(id: string): Promise<{ address: string; position: number }[]> {
  return db()
    .select({ address: conversionPage.address, position: conversionPage.position })
    .from(conversionPage)
    .where(eq(conversionPage.conversionId, id))
    .orderBy(asc(conversionPage.position));
}

export async function storedFormats(id: string): Promise<string[]> {
  const rows = await db().select({ format: outputFile.format }).from(outputFile).where(eq(outputFile.conversionId, id));
  return rows.map((row) => row.format);
}
