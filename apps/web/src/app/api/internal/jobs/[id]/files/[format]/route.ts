import { formatSchema } from "@app/shared";
import { handle, uuidParam } from "@/server/route.ts";
import { receiveFile, requireJob } from "@/server/services/jobs.ts";
import { check } from "@/server/validate.ts";

export const PUT = handle(async ({ request, params }) => {
  const job = await requireJob(request.headers, uuidParam(params.id));
  await receiveFile(job, check(formatSchema, params.format), request);
});
