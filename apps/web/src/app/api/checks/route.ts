import { z } from "zod";
import { readBody, verifiedRoute } from "@/server/route.ts";
import { startCheck } from "@/server/services/checks.ts";

const schema = z.strictObject({ address: z.string().max(4096) });

export const POST = verifiedRoute(async ({ request, viewer }) => startCheck(viewer.user.id, (await readBody(request, schema)).address));
