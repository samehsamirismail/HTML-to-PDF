import "server-only";
import {
  CONVERSION_STATES,
  formatSchema,
  pageKey,
  type ConversionOptions,
  type ConversionState,
  type CreateConversion,
  type Format,
  type PageError,
  type Step,
} from "@app/shared";
import { z } from "zod";
import * as data from "../data/conversions.ts";
import { env } from "../env.ts";
import { AppError } from "../errors.ts";
import { downloadLink } from "../integrations/storage.ts";
import { acceptAddress, getCheck } from "./checks.ts";
import { HOUR, takeToken } from "./limits.ts";

export const LIST_SIZE = 25;

export async function createConversion(userId: string, input: CreateConversion, idempotencyKey: string): Promise<{ id: string }> {
  const settings = env();
  const check = await getCheck(userId, input.checkId);
  if (check.status !== "completed") throw new AppError("INVALID_REQUEST");
  const { result } = check;
  const host = new URL(result.finalAddress).hostname;

  if (new Set(input.formats).size !== input.formats.length) throw new AppError("INVALID_REQUEST");
  if (input.pages.length > settings.MAX_PAGES) throw new AppError("VALIDATION_FAILED", { fields: { pages: "TOO_LONG" } });
  const pages = new Map<string, string>();
  for (const typed of input.pages) {
    const address = await acceptAddress(typed);
    // MUL-03: one file holds pages of one host.
    if (address.host !== host) throw new AppError("VALIDATION_FAILED", { fields: { pages: "OTHER_HOST" } });
    const key = pageKey(address.url);
    if (!pages.has(key)) pages.set(key, address.url);
  }

  const outcome = await data.createConversion(
    userId,
    {
      sourceAddress: [...pages.values()][0]!,
      siteDomain: host,
      title: input.options.title || result.title || host,
      pageDir: result.dir,
      formats: input.formats,
      options: input.options,
      pages: [...pages.values()],
      idempotencyKey,
    },
    { perDay: settings.CONVERSIONS_PER_DAY, active: settings.ACTIVE_CONVERSIONS },
    { version: settings.TERMS_VERSION, confirmed: input.rightsConfirmed },
  );
  if (outcome.kind === "active") throw new AppError("TOO_MANY_ACTIVE");
  if (outcome.kind === "limit") throw new AppError("LIMIT_REACHED", { retryAt: outcome.nextAt });
  if (outcome.kind === "terms") throw new AppError("VALIDATION_FAILED", { fields: { rightsConfirmed: "REQUIRED" } });
  return { id: outcome.id };
}

export type FileView = { id: string; format: Format; sizeBytes: number };
export type ConversionView = {
  id: string;
  title: string;
  site: string;
  address: string;
  dir: "ltr" | "rtl";
  formats: Format[];
  options: ConversionOptions;
  status: ConversionState;
  step: Step | null;
  pagesDone: number;
  pagesTotal: number;
  errorCode: PageError | null;
  notes: string[];
  skipped: { address: string; code: PageError }[];
  createdAt: string;
  expiresAt: string | null;
  files: FileView[];
};
export type ConversionDetail = ConversionView & { ahead: number; pages: string[]; countsIfCancelled: boolean };

function view(row: data.ConversionRow, files: data.FileRow[]): ConversionView {
  // A file past its date is gone for the user, even before the cleanup has run.
  const over = row.status === "completed" && row.expiresAt !== null && row.expiresAt <= new Date();
  const status = over ? "expired" : row.status;
  return {
    id: row.id,
    title: row.title,
    site: row.siteDomain,
    address: row.sourceAddress,
    dir: row.pageDir,
    formats: row.formats,
    options: row.options,
    status,
    step: row.step,
    pagesDone: row.pagesDone,
    pagesTotal: row.pagesTotal,
    errorCode: row.errorCode,
    notes: row.notes.kinds,
    skipped: row.notes.skipped,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt?.toISOString() ?? null,
    files: status === "completed" ? files.map(({ id, format, sizeBytes }) => ({ id, format, sizeBytes })) : [],
  };
}

export async function getConversion(userId: string, id: string): Promise<ConversionDetail> {
  const found = await data.findConversion(userId, id);
  if (!found) throw new AppError("NOT_FOUND");
  return {
    ...view(found.row, found.files),
    ahead: found.ahead,
    pages: found.pages.map((page) => page.address),
    countsIfCancelled: found.row.attempts > 0,
  };
}

export const listQuerySchema = z.strictObject({
  search: z.string().trim().max(200).optional(),
  format: formatSchema.optional(),
  status: z.enum(CONVERSION_STATES).optional(),
  cursor: z.string().max(100).optional(),
});
export type ListQuery = z.infer<typeof listQuerySchema>;

export async function listConversions(userId: string, query: ListQuery): Promise<{ items: ConversionView[]; nextCursor: string | null; any: boolean }> {
  const rows = await data.listConversions(userId, {
    search: query.search || undefined,
    format: query.format,
    status: query.status,
    cursor: readCursor(query.cursor),
    limit: LIST_SIZE + 1,
  });
  const page = rows.slice(0, LIST_SIZE);
  const files = Map.groupBy(await data.filesOf(page.map((row) => row.id)), (file) => file.conversionId);
  return {
    items: page.map((row) => view(row, files.get(row.id) ?? [])),
    nextCursor: rows.length > LIST_SIZE ? writeCursor(page.at(-1)!) : null,
    any: page.length > 0 || (await data.countConversions(userId)) > 0,
  };
}

export const writeCursor = (row: { createdAt: Date; id: string }) => `${row.createdAt.getTime()}_${row.id}`;

export function readCursor(cursor: string | undefined): { at: Date; id: string } | undefined {
  if (!cursor) return undefined;
  const match = /^(\d{10,14})_([0-9a-f-]{36})$/.exec(cursor);
  if (!match) throw new AppError("INVALID_REQUEST");
  return { at: new Date(Number(match[1])), id: match[2]! };
}

export async function cancelConversion(userId: string, id: string): Promise<void> {
  if (await data.cancelConversion(userId, id)) return;
  await getConversion(userId, id); // Throws NOT_FOUND for a missing one.
  throw new AppError("STATE_CHANGED");
}

export async function deleteConversion(userId: string, id: string): Promise<void> {
  if (!(await data.deleteConversion(userId, id))) throw new AppError("NOT_FOUND");
}

/** OUT-11: keeps letters of any script and drops what file systems or headers cannot hold. */
export function fileNameFrom(title: string, fallback: string, format: Format): string {
  const clean = title
    .normalize("NFC")
    // Control characters, direction marks and characters reserved by Windows.
    .replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cs}\\/:*?"<>|]/gu, " ")
    .replace(/\s+/g, " ")
    .replace(/^[. ]+|[. ]+$/g, "");
  const short = Array.from(clean).slice(0, 100).join("").trim();
  const safe = !short || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(short) ? fallback : short;
  return `${safe}.${format}`;
}

export async function createDownload(userId: string, fileId: string): Promise<{ url: string }> {
  const found = await data.findDownload(userId, fileId);
  if (!found) throw new AppError("NOT_FOUND");
  await takeToken(`download:user:${userId}`, env().RATE_DOWNLOADS_PER_HOUR, HOUR);
  return { url: await downloadLink(found.file.storageKey, fileNameFrom(found.title, found.domain, found.file.format)) };
}

export async function getQuota(userId: string): Promise<{ limit: number; left: number; nextAt: string | null }> {
  const limit = env().CONVERSIONS_PER_DAY;
  const used = await data.usedQuota(userId);
  const left = Math.max(0, limit - used.count);
  return { limit, left, nextAt: left === 0 ? (used.nextAt?.toISOString() ?? null) : null };
}

