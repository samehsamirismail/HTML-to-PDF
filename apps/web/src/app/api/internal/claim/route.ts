import { jobKindSchema } from "@app/shared";
import { z } from "zod";
import { handle, readBody } from "@/server/route.ts";
import { claim, requireConverter } from "@/server/services/jobs.ts";

const schema = z.strictObject({ kind: jobKindSchema });

export const POST = handle(async ({ request }) => {
  requireConverter(request.headers);
  return { job: await claim((await readBody(request, schema)).kind, request.signal) };
});
