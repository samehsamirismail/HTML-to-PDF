import { readFileSync, rmSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { jobSchema, type Finish, type PageError } from "@app/shared";
import { launch, openContext } from "./browser.ts";
import { checkAddress } from "./check.ts";
import { convert } from "./convert.ts";
import { PageFailure, Reporter, Stopped } from "./report.ts";

// Docker slows down restarts of containers that live for less than 10 seconds.
const MIN_LIFE_MS = 11_000;

const { API_URL, PROXY_URL } = process.env as Record<string, string>;
const jobFile = process.argv[2] ?? "/tmp/job.json";
const job = jobSchema.parse(JSON.parse(readFileSync(jobFile, "utf8")));
rmSync(jobFile);
const reporter = new Reporter(job, API_URL!);

async function leave(): Promise<never> {
  if (!process.argv[2]) await sleep(Math.max(0, MIN_LIFE_MS - process.uptime() * 1000));
  process.exit(0);
}

const failed = (errorCode: PageError): Finish => ({ result: "failed", errorCode, pages: [] });
const tell = (result: Finish) => reporter.finish(result).catch((error) => console.error(`Could not report: ${(error as Error).message}`));

// CNV-12: the whole job has a limit too.
setTimeout(() => void tell(failed("TOO_SLOW")).then(leave), job.jobTimeoutSeconds * 1000).unref();
if (job.kind === "convert") reporter.startHeartbeat(() => void leave());

try {
  const browser = await launch(PROXY_URL!);
  const context = await openContext(browser);
  const result: Finish =
    job.kind === "check" ? { result: "checked", check: await checkAddress(context, job, PROXY_URL!) } : await convert(browser, context, job, reporter, PROXY_URL!);
  await reporter.finish(result);
} catch (error) {
  if (!(error instanceof Stopped)) {
    if (!(error instanceof PageFailure)) console.error((error as Error).stack);
    await tell(failed(error instanceof PageFailure ? error.code : "INTERNAL_ERROR"));
  }
}
await leave();
