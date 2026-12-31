import { writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { jobKindSchema, jobSchema } from "@app/shared";
import { z } from "zod";

export const JOB_FILE = "/tmp/job.json";

const env = z
  .object({ CONVERTER_TOKEN: z.string().min(32), JOB_KIND: jobKindSchema, API_URL: z.url(), PROXY_URL: z.url() })
  .safeParse(process.env);
if (!env.success) {
  console.error(`Missing or invalid: ${env.error.issues.map((issue) => issue.path.join(".")).join(", ")}`);
  await sleep(11_000);
  process.exit(1);
}
const { API_URL, CONVERTER_TOKEN, JOB_KIND } = env.data;

for (;;) {
  try {
    const response = await fetch(`${API_URL}/api/internal/claim`, {
      method: "POST",
      headers: { authorization: `Bearer ${CONVERTER_TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify({ kind: JOB_KIND }),
      signal: AbortSignal.timeout(40_000),
    });
    if (!response.ok) throw new Error(`Status ${response.status}`);
    const { job } = (await response.json()) as { job: unknown };
    if (job) {
      writeFileSync(JOB_FILE, JSON.stringify(jobSchema.parse(job)));
      break;
    }
  } catch (error) {
    console.error(`Waiting for the app: ${(error as Error).message}`);
    await sleep(3_000);
  }
}
