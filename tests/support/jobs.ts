import type { CheckResult, ConversionOptions, Format, Job } from "@app/shared";
import * as checksRoute from "@/app/api/checks/route.ts";
import * as conversionsRoute from "@/app/api/conversions/route.ts";
import * as claimRoute from "@/app/api/internal/claim/route.ts";
import * as fileRoute from "@/app/api/internal/jobs/[id]/files/[format]/route.ts";
import * as finishRoute from "@/app/api/internal/jobs/[id]/finish/route.ts";
import * as progressRoute from "@/app/api/internal/jobs/[id]/progress/route.ts";
import { checkResult, ORIGIN, type Client } from "./api.ts";

const context = (params: Record<string, string>) => ({ params: Promise.resolve(params) });
const internal = (path: string, token: string, body?: unknown, method = "POST") =>
  new Request(`${ORIGIN}/api/internal/${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });

export async function claim(kind: Job["kind"], token = process.env.CONVERTER_TOKEN!): Promise<Job | null> {
  const response = await claimRoute.POST(internal("claim", token, { kind }), context({}));
  return response.ok ? ((await response.json()) as { job: Job | null }).job : null;
}
export const progress = (job: Job, body: object) => progressRoute.POST(internal(`jobs/${job.id}/progress`, job.token, body), context({ id: job.id }));
export const finish = (job: Job, body: object) => finishRoute.POST(internal(`jobs/${job.id}/finish`, job.token, body), context({ id: job.id }));

export const samplePdf = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(2000, "a")]);
export const sampleEpub = Buffer.concat([Buffer.from("PK\x03\x04"), Buffer.alloc(2000, "b")]);

export function upload(job: Job, format: Format, bytes: Uint8Array = format === "pdf" ? samplePdf : sampleEpub, size = bytes.length) {
  const request = new Request(`${ORIGIN}/api/internal/jobs/${job.id}/files/${format}`, {
    method: "PUT",
    headers: { authorization: `Bearer ${job.token}`, "content-length": String(size) },
    body: new Uint8Array(bytes),
  });
  return fileRoute.PUT(request, context({ id: job.id, format }));
}

export async function checked(client: Client, host = "example.com", extra: Partial<CheckResult> = {}): Promise<string> {
  const { body } = await client.call(checksRoute.POST, "POST", "/api/checks", { body: { address: `https://${host}/` } });
  const job = await claim("check");
  await finish(job!, { result: "checked", check: checkResult(host, extra) });
  return body.id;
}

export const OPTIONS: ConversionOptions = { title: "", layout: "clean", pageSize: "A4", orientation: "portrait", images: true };

export const convert = (client: Client, body: object, key: string = crypto.randomUUID()) =>
  client.call(conversionsRoute.POST, "POST", "/api/conversions", {
    body: { formats: ["pdf"], options: OPTIONS, pages: ["https://example.com/"], rightsConfirmed: true, ...body },
    headers: { "idempotency-key": key },
  });

/** A finished conversion with one stored file. Returns its ID. */
export async function converted(client: Client, extra: object = {}): Promise<string> {
  const { body } = await convert(client, { checkId: await checked(client), ...extra });
  const job = (await claim("convert"))!;
  await upload(job, "pdf");
  await finish(job, { result: "converted", title: "A page", notes: [], pages: [{ position: 0, errorCode: null }] });
  return body.id;
}
