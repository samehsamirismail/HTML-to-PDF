import { finishSchema } from "@app/shared";
import { handle, readBody, uuidParam } from "@/server/route.ts";
import { finish, requireJob } from "@/server/services/jobs.ts";

// A check can report 500 links, which needs more room than an ordinary body.
const LIMIT = 4 * 1024 * 1024;

export const POST = handle(async ({ request, params }) => {
  const job = await requireJob(request.headers, uuidParam(params.id));
  await finish(job, await readBody(request, finishSchema, LIMIT));
});
