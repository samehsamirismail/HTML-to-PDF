import { progressSchema } from "@app/shared";
import { handle, readBody, uuidParam } from "@/server/route.ts";
import { progress, requireJob } from "@/server/services/jobs.ts";

export const POST = handle(async ({ request, params }) => {
  const job = await requireJob(request.headers, uuidParam(params.id));
  return progress(job, await readBody(request, progressSchema));
});
