import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import * as cancelRoute from "@/app/api/conversions/[id]/cancel/route.ts";
import * as conversionRoute from "@/app/api/conversions/[id]/route.ts";
import * as conversionsRoute from "@/app/api/conversions/route.ts";
import * as checksRoute from "@/app/api/checks/route.ts";
import * as checkRoute from "@/app/api/checks/[id]/route.ts";
import * as linkRoute from "@/app/api/files/[id]/link/route.ts";
import * as quotaRoute from "@/app/api/quota/route.ts";
import { db } from "@/server/db/client.ts";
import { blockedSite, conversion, fileDeletion, outputFile, quotaUse, rateLimit, termsAcceptance } from "@/server/db/schema.ts";
import { runMaintenance } from "@/server/jobs/maintenance.ts";
import { signedUp, type Client } from "../support/api.ts";
import { checked, claim, convert, converted, finish, OPTIONS, progress, sampleEpub, samplePdf, upload } from "../support/jobs.ts";

let client: Client;
const get = async (id: string, who = client) => (await who.call(conversionRoute.GET, "GET", `/api/conversions/${id}`, { params: { id } })).body;
const left = async (who = client) => (await who.call(quotaRoute.GET, "GET", "/api/quota")).body.left;
const cancel = (id: string, who = client) => who.call(cancelRoute.POST, "POST", `/api/conversions/${id}/cancel`, { params: { id } });
const age = (id: string, values: Partial<typeof conversion.$inferInsert>) => db().update(conversion).set(values).where(eq(conversion.id, id));
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);

beforeAll(async () => {
  client = await signedUp();
});

describe("address check", () => {
  const start = (address: string, who = client) => who.call(checksRoute.POST, "POST", "/api/checks", { body: { address } });

  it("URL-02 SEC-18 refuses addresses before a browser sees them", async () => {
    for (const address of ["http://127.0.0.1/", "http://0x7f.1/", "http://2130706433/", "http://[::1]/", "http://169.254.169.254/", "http://10.0.0.1", "http://localhost/", "https://me:pw@example.com/", "https://example.com:8080/"]) {
      expect([address, (await start(address)).body.error?.code]).toEqual([address, "ADDRESS_NOT_ALLOWED"]);
    }
    for (const address of ["", "not an address", "ftp://example.com", "javascript:alert(1)", "example"]) {
      expect([address, (await start(address)).body.error?.code]).toEqual([address, "INVALID_ADDRESS"]);
    }
  });

  it("URL-05 refuses blocked sites, their subdomains, and pages that lead to them", async () => {
    await db().insert(blockedSite).values({ domain: "blocked.example", reason: "Test", adminId: "test" });
    expect((await start("https://www.blocked.example/a")).body.error.code).toBe("ADDRESS_NOT_ALLOWED");
    const id = (await start("https://short.example/x")).body.id;
    const job = (await claim("check"))!;
    await finish(job, { result: "checked", check: { finalAddress: "https://blocked.example/a", title: "", lang: "", dir: "ltr", links: [] } });
    expect((await client.call(checkRoute.GET, "GET", `/api/checks/${id}`, { params: { id } })).body).toEqual({ id, status: "failed", errorCode: "ADDRESS_NOT_ALLOWED" });
  });
});

describe("conversion", () => {
  it("US-09 INT-04 CNV-01 CNV-08 CNV-09 runs from start to download", async () => {
    const checkId = await checked(client);
    const { body } = await convert(client, { checkId, formats: ["pdf", "epub"] });
    expect(await get(body.id)).toMatchObject({ status: "queued", ahead: 0, files: [] });
    const job = (await claim("convert"))!;
    expect(job).toMatchObject({ id: body.id, formats: ["pdf", "epub"], maxFileMb: 50 });
    expect(await (await progress(job, { step: "building_pdf", pagesDone: 1 })).json()).toEqual({ stop: false, allowed: true });
    expect(await get(body.id)).toMatchObject({ status: "running", step: "building_pdf", pagesDone: 1 });
    expect((await upload(job, "pdf")).status).toBe(204);
    // Not finished until every requested file is there.
    const done = { result: "converted", title: "Title", notes: ["whole_page_used"], pages: [{ position: 0, errorCode: null }] };
    expect((await finish(job, done)).status).toBe(400);
    expect((await upload(job, "epub")).status).toBe(204);
    expect((await finish(job, done)).status).toBe(204);
    const result = await get(body.id);
    expect(result).toMatchObject({ status: "completed", title: "Title", notes: ["whole_page_used"] });
    expect(result.files.map((file: { format: string }) => file.format)).toEqual(["pdf", "epub"]);

    const file = result.files[1];
    const link = (await client.call(linkRoute.POST, "POST", `/api/files/${file.id}/link`, { params: { id: file.id } })).body.url;
    const download = await fetch(link);
    expect(Buffer.from(await download.arrayBuffer())).toEqual(sampleEpub);
    expect(download.headers.get("content-disposition")).toMatch(/^attachment; filename="Title.epub"/); // FIL-05
    expect(Number(new URL(link).searchParams.get("X-Amz-Expires"))).toBeLessThanOrEqual(300); // SEC-05
    expect((await fetch(link.split("?")[0])).status).toBe(403); // INT-04: nothing without a signed link.
  });

  it("CNV-15 needs the rights confirmation once per terms version", async () => {
    const who = await signedUp();
    const checkId = await checked(who);
    expect((await convert(who, { checkId, rightsConfirmed: false })).body.error.fields).toEqual({ rightsConfirmed: "REQUIRED" });
    expect((await convert(who, { checkId, rightsConfirmed: true })).status).toBe(200);
    expect((await convert(who, { checkId, rightsConfirmed: false })).status).toBe(200);
    const rows = await db().select().from(termsAcceptance);
    expect(rows.some((row) => row.termsVersion === process.env.TERMS_VERSION && row.acceptedAt)).toBe(true);
    await db().delete(conversion);
  });

  it("CNV-14 allows 2 active and 10 a day, and a repeated form gives the first conversion", async () => {
    const who = await signedUp();
    const checkId = await checked(who);
    const key = crypto.randomUUID();
    // Two requests at the same moment must not slip past the limit.
    const results = await Promise.all([convert(who, { checkId }, key), convert(who, { checkId }, key), convert(who, { checkId }), convert(who, { checkId })]);
    expect(new Set([results[0]!.body.id, results[1]!.body.id]).size).toBe(1);
    expect(results.map((result) => result.status).sort()).toEqual([200, 200, 200, 409]);
    expect(await left(who)).toBe(8);
    const owner = (await db().select().from(conversion).where(eq(conversion.id, results[0]!.body.id)))[0]!.userId;
    await db().delete(conversion);
    await db().insert(quotaUse).values(Array.from({ length: 8 }, () => ({ conversionId: crypto.randomUUID(), userId: owner })));
    const over = await convert(who, { checkId });
    expect(over.body.error.code).toBe("LIMIT_REACHED");
    expect(new Date(over.body.error.retryAt).getTime()).toBeGreaterThan(Date.now() + 23 * 3_600_000);
  });

  it("CNV-10 CNV-14 cancelled queued job does not count, a cancelled running one does", async () => {
    const who = await signedUp();
    const checkId = await checked(who);
    const queued = (await convert(who, { checkId })).body.id;
    expect(await left(who)).toBe(9);
    expect((await cancel(queued, who)).status).toBe(204);
    expect(await left(who)).toBe(10);
    const running = (await convert(who, { checkId })).body.id;
    const job = (await claim("convert"))!;
    expect((await cancel(running, who)).status).toBe(204);
    expect(await left(who)).toBe(9);
    expect((await progress(job, { step: "opening", pagesDone: 0 })).status).toBe(404); // The converter learns to stop.
    expect((await cancel(running, who)).body.error.code).toBe("STATE_CHANGED");
  });

  it("CNV-14 a failure counts only if the user's input caused it", async () => {
    const who = await signedUp();
    const checkId = await checked(who);
    for (const [errorCode, expected] of [["SITE_UNREACHABLE", 10], ["PAGE_NOT_FOUND", 9], ["INTERNAL_ERROR", 9]] as const) {
      const { id } = (await convert(who, { checkId })).body;
      const job = (await claim("convert"))!;
      await finish(job, { result: "failed", errorCode, pages: [] });
      expect(await get(id, who)).toMatchObject({ status: "failed", errorCode });
      expect([errorCode, await left(who)]).toEqual([errorCode, expected]);
    }
  });

  it("MUL-02 MUL-03 MUL-05 keeps the order, one host and at most 25 pages, and lists skipped pages", async () => {
    const who = await signedUp();
    const checkId = await checked(who);
    const pages = ["https://example.com/b", "https://example.com/", "https://example.com/b/", "https://example.com/c"];
    expect((await convert(who, { checkId, pages: [...pages, "https://other.example/"] })).body.error.fields).toEqual({ pages: "OTHER_HOST" });
    const many = Array.from({ length: 26 }, (_, i) => `https://example.com/${i}`);
    expect((await convert(who, { checkId, pages: many })).body.error.fields).toEqual({ pages: "TOO_LONG" });
    const { id } = (await convert(who, { checkId, pages })).body;
    const job = (await claim("convert"))!;
    expect(job.kind === "convert" && job.pages.map((page) => page.address)).toEqual(["https://example.com/b", "https://example.com/", "https://example.com/c"]);
    await upload(job, "pdf");
    await finish(job, { result: "converted", title: "", notes: [], pages: [{ position: 0, errorCode: null }, { position: 1, errorCode: null }, { position: 2, errorCode: "ROBOTS_DISALLOWED" }] });
    expect((await get(id, who)).skipped).toEqual([{ address: "https://example.com/c", code: "ROBOTS_DISALLOWED" }]);
  });

  it("CNV-13 refuses uploads that are too large, longer than announced or of another type", async () => {
    const who = await signedUp();
    await convert(who, { checkId: await checked(who), formats: ["pdf"] });
    const job = (await claim("convert"))!;
    expect((await upload(job, "pdf", samplePdf, 51 * 1024 * 1024)).status).toBe(413);
    expect((await upload(job, "pdf", Buffer.from("<html>".repeat(50)))).status).toBe(400);
    expect((await upload(job, "pdf", samplePdf, samplePdf.length + 10)).status).toBe(400);
    expect((await upload(job, "pdf", samplePdf, samplePdf.length - 10)).status).toBe(400);
    expect((await upload(job, "epub")).status).toBe(404);
    expect((await db().select().from(outputFile).where(eq(outputFile.conversionId, job.id))).length).toBe(0);
    await finish(job, { result: "failed", errorCode: "FILE_TOO_LARGE", pages: [] });
  });

  it("SEC-19 a job token works for its own job only, and only while it runs", async () => {
    const who = await signedUp();
    const checkId = await checked(who);
    await convert(who, { checkId });
    await convert(who, { checkId });
    const [one, two] = [(await claim("convert"))!, (await claim("convert"))!];
    expect((await progress({ ...two, token: one.token }, { step: "opening", pagesDone: 0 })).status).toBe(404);
    expect(await claim("convert", "wrong-token")).toBeNull();
    for (const job of [one, two]) await finish(job, { result: "failed", errorCode: "INTERNAL_ERROR", pages: [] });
    expect((await upload(one, "pdf")).status).toBe(404);
  });

  it("SEC-19 treats converter messages as hostile", async () => {
    const who = await signedUp();
    const { id } = (await convert(who, { checkId: await checked(who) })).body;
    const job = (await claim("convert"))!;
    expect((await progress(job, { step: "opening", pagesDone: 0, opened: { position: 0, address: "http://blocked.example/" } }).then((r) => r.json()))).toEqual({ stop: false, allowed: false });
    expect((await finish(job, { result: "converted", title: "x", notes: ["<b>"], pages: [] })).status).toBe(422);
    expect((await finish(job, { result: "converted", title: "x", notes: [], pages: [], userId: "other" })).status).toBe(422);
    await upload(job, "pdf");
    await finish(job, { result: "converted", title: "t".repeat(5000), notes: [], pages: [{ position: 0, errorCode: null }] });
    expect((await get(id, who)).title.length).toBe(300);
  });
});

describe("my files", () => {
  const list = async (who: Client, query = "") => (await who.call(conversionsRoute.GET, "GET", `/api/conversions?${query}`)).body;

  it("SEC-07 FIL-01 FIL-02 searches, filters and treats wildcards as plain text", async () => {
    const who = await signedUp();
    const checkId = await checked(who);
    for (const title of ["Growth 100%", "تقرير السوق", "Under_score"]) {
      const { id } = (await convert(who, { checkId, options: { ...OPTIONS, title } })).body;
      await cancel(id, who);
    }
    const titles = async (query: string) => (await list(who, query)).items.map((item: { title: string }) => item.title);
    expect(await titles("")).toEqual(["Under_score", "تقرير السوق", "Growth 100%"]);
    expect(await titles("search=%25")).toEqual(["Growth 100%"]);
    expect(await titles("search=_")).toEqual(["Under_score"]);
    expect(await titles(`search=${encodeURIComponent("السوق")}`)).toEqual(["تقرير السوق"]);
    expect(await titles("search=' OR 1=1 --")).toEqual([]); // SEC-07
    expect(await titles("status=completed")).toEqual([]);
    expect(await titles("format=epub")).toEqual([]);
    expect((await list(who, "status=nonsense")).error.code).toBe("VALIDATION_FAILED");
  });

  it("shows 25 rows at a time without gaps", async () => {
    const who = await signedUp();
    const checkId = await checked(who);
    const { id } = (await convert(who, { checkId })).body;
    await cancel(id, who);
    const [row] = await db().select().from(conversion).where(eq(conversion.id, id));
    const { id: _id, ...copy } = row!;
    await db().insert(conversion).values(Array.from({ length: 29 }, (_, i) => ({ ...copy, idempotencyKey: `copy-${i}` })));
    const first = await list(who);
    const second = await list(who, `cursor=${first.nextCursor}`);
    expect([first.items.length, second.items.length, second.nextCursor]).toEqual([25, 5, null]);
    expect(new Set([...first.items, ...second.items].map((item: { id: string }) => item.id)).size).toBe(30);
  });

  it("FIL-03 deleting removes the entry and the stored file", async () => {
    const who = await signedUp();
    const id = await converted(who);
    const [file] = await db().select().from(outputFile).where(eq(outputFile.conversionId, id));
    const link = (await who.call(linkRoute.POST, "POST", "/", { params: { id: file!.id } })).body.url;
    expect((await who.call(conversionRoute.DELETE, "DELETE", `/api/conversions/${id}`, { params: { id } })).status).toBe(204);
    expect((await get(id, who)).error.code).toBe("NOT_FOUND");
    await runMaintenance();
    expect((await fetch(link)).status).toBe(404);
    expect(await db().select().from(fileDeletion)).toEqual([]);
    expect(await left(who)).toBe(9); // Deleting does not give a conversion back.
  });

  it("FIL-04 a file expires, the entry stays", async () => {
    const who = await signedUp();
    const id = await converted(who);
    const days = (new Date((await get(id, who)).expiresAt).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeCloseTo(30, 1);
    const file = (await get(id, who)).files[0];
    await age(id, { expiresAt: minutesAgo(1) });
    expect((await get(id, who)).status).toBe("expired");
    expect((await who.call(linkRoute.POST, "POST", "/", { params: { id: file.id } })).status).toBe(404);
    await runMaintenance();
    expect(await db().select().from(outputFile).where(eq(outputFile.conversionId, id))).toEqual([]);
    expect(await get(id, who)).toMatchObject({ status: "expired", files: [] });
  });

  it("SEC-08 limits downloads to 60 an hour", async () => {
    const who = await signedUp();
    const file = (await get(await converted(who), who)).files[0];
    await db().update(rateLimit).set({ count: 0 });
    const link = () => who.call(linkRoute.POST, "POST", "/", { params: { id: file.id } });
    await link();
    await db().update(rateLimit).set({ count: 60 });
    expect((await link()).status).toBe(429);
    await db().delete(rateLimit);
  });
});

describe("lost jobs", () => {
  it("NFR-06 a silent converter's job runs again once, then fails", async () => {
    const who = await signedUp();
    const { id } = (await convert(who, { checkId: await checked(who) })).body;
    const first = (await claim("convert"))!;
    await age(id, { heartbeatAt: minutesAgo(2) });
    await runMaintenance();
    expect((await get(id, who)).status).toBe("queued");
    expect((await progress(first, { step: "opening", pagesDone: 0 })).status).toBe(404); // The old converter is out.
    expect((await claim("convert"))!.id).toBe(id);
    await age(id, { heartbeatAt: minutesAgo(2) });
    await runMaintenance();
    expect(await get(id, who)).toMatchObject({ status: "failed", errorCode: "INTERNAL_ERROR" });
    expect(await left(who)).toBe(10);
  });

  it("CNV-12 stops a job that runs too long", async () => {
    const who = await signedUp();
    const { id } = (await convert(who, { checkId: await checked(who) })).body;
    await claim("convert");
    await age(id, { startedAt: minutesAgo(17) });
    await runMaintenance();
    expect(await get(id, who)).toMatchObject({ status: "failed", errorCode: "TOO_SLOW" });
  });

  it("NFR-04 parallel claims never take the same job", async () => {
    const [one, two] = [await signedUp(), await signedUp()];
    for (const who of [one, two]) {
      const checkId = await checked(who);
      await convert(who, { checkId });
      await convert(who, { checkId });
    }
    const jobs = await Promise.all([1, 2, 3, 4].map(() => claim("convert")));
    expect(new Set(jobs.map((job) => job!.id)).size).toBe(4);
    for (const job of jobs) await finish(job!, { result: "failed", errorCode: "INTERNAL_ERROR", pages: [] });
  });
});
