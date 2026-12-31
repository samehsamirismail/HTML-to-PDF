import "server-only";
import { Readable } from "node:stream";
import {
  finishSchema,
  isBlockedHost,
  normalizeAddress,
  progressSchema,
  type Format,
  type Job,
  type JobKind,
  type PageError,
  type ProgressReply,
} from "@app/shared";
import type { z } from "zod";
import { randomToken, sameText, sha256 } from "../auth/crypto.ts";
import { blockedDomains } from "../data/checks.ts";
import * as data from "../data/jobs.ts";
import { env } from "../env.ts";
import { AppError } from "../errors.ts";
import { storeFile } from "../integrations/storage.ts";
import { log } from "../log.ts";

// Everything a converter sends is treated as hostile (architecture 9.3).

const HOLD_MS = 25_000;

export function requireConverter(headers: Headers): void {
  const token = /^Bearer (\S+)$/.exec(headers.get("authorization") ?? "")?.[1];
  if (!token || !sameText(token, env().CONVERTER_TOKEN)) throw new AppError("NOT_FOUND");
}

/** Waits up to 25 seconds for work, reading the table once a second. */
export async function claim(kind: JobKind, signal: AbortSignal): Promise<Job | null> {
  const end = Date.now() + HOLD_MS;
  do {
    // Once claimed, a job belongs to this caller, so never claim for one that has gone.
    if (signal.aborted) return null;
    const job = await claimOnce(kind);
    if (job) return job;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  } while (Date.now() < end);
  return null;
}

async function claimOnce(kind: JobKind): Promise<Job | null> {
  const settings = env();
  const token = randomToken();
  const base = { token, pageTimeoutSeconds: settings.PAGE_TIMEOUT_SECONDS, jobTimeoutSeconds: settings.JOB_TIMEOUT_SECONDS };
  if (kind === "check") {
    const row = await data.claimCheck(sha256(token));
    return row ? { ...base, kind, id: row.id, address: row.address } : null;
  }
  const found = await data.claimConversion(sha256(token));
  if (!found) return null;
  const { row, pages } = found;
  return { ...base, kind, id: row.id, formats: row.formats, options: row.options, pages, maxFileMb: settings.MAX_FILE_MB };
}

export async function requireJob(headers: Headers, id: string) {
  const token = /^Bearer (\S+)$/.exec(headers.get("authorization") ?? "")?.[1] ?? "";
  const tokenHash = sha256(token);
  const job = await data.findRunningJob(id, tokenHash);
  if (!job) throw new AppError("NOT_FOUND");
  return { ...job, tokenHash };
}

type RunningJob = Awaited<ReturnType<typeof requireJob>>;

async function isAllowed(address: string): Promise<boolean> {
  const normal = normalizeAddress(address);
  return normal.ok && !isBlockedHost(normal.host, await blockedDomains());
}

export async function progress(job: RunningJob, body: z.infer<typeof progressSchema>): Promise<ProgressReply> {
  const alive = await data.recordProgress(job.row.id, job.tokenHash, body);
  return { stop: !alive, allowed: !body.opened || (await isAllowed(body.opened.address)) };
}

const TYPES: Record<Format, { mime: string; start: Buffer }> = {
  pdf: { mime: "application/pdf", start: Buffer.from("%PDF-") },
  epub: { mime: "application/epub+zip", start: Buffer.from("PK\x03\x04") },
};

/** Passes on a body of the announced length, and fails if it turns out longer or shorter. */
async function* exactly(size: number, first: Buffer, reader: ReadableStreamDefaultReader<Uint8Array>) {
  let seen = 0;
  for (let chunk: Uint8Array | undefined = first; chunk; chunk = (await reader.read()).value) {
    seen += chunk.byteLength;
    if (seen > size) break;
    yield chunk;
  }
  if (seen !== size) throw new Error("Wrong length");
}

/** Checks size and first bytes while streaming to the bucket. */
export async function receiveFile(job: RunningJob, format: Format, request: Request): Promise<void> {
  if (job.kind !== "convert" || !job.row.formats.includes(format)) throw new AppError("NOT_FOUND");
  const size = Number(request.headers.get("content-length"));
  if (!request.body || !Number.isSafeInteger(size) || size < 100) throw new AppError("INVALID_REQUEST");
  if (size > env().MAX_FILE_MB * 1024 * 1024) throw new AppError("TOO_LARGE");
  const { mime, start } = TYPES[format];
  const reader = request.body.getReader();
  let first = Buffer.alloc(0);
  while (first.length < start.length) {
    const { done, value } = await reader.read();
    if (done) throw new AppError("INVALID_REQUEST");
    first = Buffer.concat([first, value]);
  }
  if (!first.subarray(0, start.length).equals(start)) throw new AppError("INVALID_REQUEST");

  const broken = new AbortController();
  const body = Readable.from(exactly(size, first, reader));
  // A wrong length or a dropped connection must end the upload, not the process.
  body.on("error", () => broken.abort());
  const storageKey = `files/${job.row.id}/${crypto.randomUUID()}.${format}`;
  try {
    await storeFile(storageKey, body, size, mime, broken.signal);
  } catch (error) {
    // The object may exist even though the reply was lost.
    await data.queueFileRemoval(storageKey);
    throw broken.signal.aborted ? new AppError("INVALID_REQUEST") : error;
  }
  if (!(await data.addFile(job.row.id, job.tokenHash, { format, sizeBytes: size, storageKey }))) throw new AppError("NOT_FOUND");
}

export async function finish(job: RunningJob, body: z.infer<typeof finishSchema>): Promise<void> {
  const id = job.row.id;
  let saved: boolean;
  let errorCode: PageError | undefined;
  if (job.kind === "check") {
    if (body.result === "checked" && !(await isAllowed(body.check.finalAddress))) errorCode = "ADDRESS_NOT_ALLOWED";
    else if (body.result === "failed") errorCode = body.errorCode;
    if (body.result !== "checked" && !errorCode) throw new AppError("INVALID_REQUEST");
    const links = body.result === "checked" ? body.check.links.filter((link) => normalizeAddress(link.address).ok) : [];
    saved = await data.finishCheck(id, job.tokenHash, body.result === "checked" && !errorCode ? { result: { ...body.check, links } } : { errorCode: errorCode! });
  } else if (body.result === "failed") {
    errorCode = body.errorCode;
    saved = await data.failConversion(id, errorCode, job.tokenHash);
  } else if (body.result === "converted") {
    saved = await completeConversion(job, body);
  } else {
    throw new AppError("INVALID_REQUEST");
  }
  if (!saved) throw new AppError("NOT_FOUND");
  const domain = job.kind === "convert" ? job.row.siteDomain : new URL(job.row.address).hostname;
  log("info", "job_finished", { kind: job.kind, id, domain, result: body.result, errorCode });
}

async function completeConversion(job: Extract<RunningJob, { kind: "convert" }>, body: Extract<z.infer<typeof finishSchema>, { result: "converted" }>) {
  const { row, tokenHash } = job;
  const pages = await data.pagesOf(row.id);
  const stored = await data.storedFormats(row.id);
  if (!row.formats.every((format) => stored.includes(format))) throw new AppError("INVALID_REQUEST");
  const skipped = body.pages.flatMap((page) => {
    const address = pages.find((item) => item.position === page.position)?.address;
    return page.errorCode && address ? [{ address, code: page.errorCode }] : [];
  });
  return data.completeConversion(row.id, tokenHash, {
    title: row.options.title || body.title || row.siteDomain,
    notes: { kinds: [...new Set(body.notes)], skipped },
    pages: body.pages,
    retentionDays: env().FILE_RETENTION_DAYS,
  });
}
