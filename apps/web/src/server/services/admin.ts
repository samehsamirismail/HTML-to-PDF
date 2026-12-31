import "server-only";
import { CONVERSION_STATES, normalizeAddress, PAGE_ERRORS } from "@app/shared";
import { z } from "zod";
import type { Viewer } from "../auth/guards.ts";
import * as data from "../data/admin.ts";
import { AppError } from "../errors.ts";
import { readCursor, writeCursor } from "./conversions.ts";
import { maskedContact } from "./sign-in.ts";

const SIZE = 25;
const PERIODS = { "24h": 24, "7d": 168, "30d": 720 } as const;

export const periodSchema = z.strictObject({ period: z.enum(["24h", "7d", "30d"]).default("24h") });
export const cursorSchema = z.strictObject({ cursor: z.string().max(100).optional() });
export const conversionQuerySchema = z.strictObject({
  cursor: z.string().max(100).optional(),
  status: z.enum(CONVERSION_STATES).optional(),
  errorCode: z.enum(PAGE_ERRORS).optional(),
});

/** ADM-01. The success rate leaves out cancelled jobs and those still waiting or running. */
export async function overview(period: keyof typeof PERIODS) {
  const { people, numbers, reasons } = await data.totals(PERIODS[period]);
  const finished = numbers.succeeded + numbers.failed;
  return {
    users: people.total,
    newUsers: people.recent,
    conversions: numbers.total,
    waiting: numbers.waiting,
    successRate: finished ? numbers.succeeded / finished : null,
    averageSeconds: numbers.seconds,
    failures: reasons.map((row) => ({ code: row.code ?? "INTERNAL_ERROR", count: row.total, share: row.total / numbers.failed })),
  };
}
export type Overview = Awaited<ReturnType<typeof overview>>;

function page<Row, View>(rows: Row[], key: (row: Row) => { createdAt: Date; id: string }, view: (row: Row) => View) {
  const shown = rows.slice(0, SIZE);
  return { items: shown.map(view), nextCursor: rows.length > SIZE ? writeCursor(key(shown.at(-1)!)) : null };
}

/** ADM-02. Contacts are masked here, so full ones never leave the server. */
export async function listUsers(viewer: Viewer, cursor?: string) {
  const rows = await data.listUsers(readCursor(cursor), SIZE + 1);
  return page(rows, (row) => row.user, ({ user, conversions }) => ({
    id: user.id,
    contact: maskedContact(user),
    status: user.status,
    createdAt: user.createdAt.toISOString(),
    conversions,
    admin: user.role === "admin",
    self: user.id === viewer.user.id,
  }));
}
export type AdminUser = Awaited<ReturnType<typeof listUsers>>["items"][number];

export async function setUserStatus(viewer: Viewer, userId: string, status: "active" | "suspended"): Promise<void> {
  if (!(await data.setUserStatus(viewer.user.id, userId, status))) throw new AppError("NOT_FOUND");
}

export async function listConversions(query: z.infer<typeof conversionQuerySchema>) {
  const rows = await data.listConversions({ ...query, cursor: readCursor(query.cursor), limit: SIZE + 1 });
  return page(rows, (row) => row, ({ createdAt, startedAt, finishedAt, ...row }) => ({
    ...row,
    createdAt: createdAt.toISOString(),
    seconds: startedAt && finishedAt ? (finishedAt.getTime() - startedAt.getTime()) / 1000 : null,
  }));
}
export type AdminConversion = Awaited<ReturnType<typeof listConversions>>["items"][number];

export async function listBlockedSites() {
  const rows = await data.listBlockedSites();
  return rows.map(({ id, domain, reason, createdAt }) => ({ id, domain, reason, createdAt: createdAt.toISOString() }));
}
export type BlockedSite = Awaited<ReturnType<typeof listBlockedSites>>[number];

export const blockedSiteSchema = z.strictObject({ domain: z.string().trim().max(253), reason: z.string().trim().min(1).max(300) });

export async function addBlockedSite(viewer: Viewer, input: z.infer<typeof blockedSiteSchema>): Promise<void> {
  const address = normalizeAddress(input.domain);
  if (!address.ok) throw new AppError("VALIDATION_FAILED", { fields: { domain: "INVALID" } });
  const domain = address.host.replace(/^www\./, "");
  if (!(await data.addBlockedSite(viewer.user.id, domain, input.reason))) {
    throw new AppError("VALIDATION_FAILED", { fields: { domain: "TAKEN" } });
  }
}

export async function removeBlockedSite(viewer: Viewer, id: string): Promise<void> {
  if (!(await data.removeBlockedSite(viewer.user.id, id))) throw new AppError("NOT_FOUND");
}

export async function listActivity(cursor?: string) {
  const rows = await data.listActivity(readCursor(cursor), SIZE + 1);
  return page(rows, (row) => row, ({ createdAt, ...row }) => ({ ...row, createdAt: createdAt.toISOString() }));
}
export type Activity = Awaited<ReturnType<typeof listActivity>>["items"][number];
