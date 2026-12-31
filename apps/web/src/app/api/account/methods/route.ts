import { z } from "zod";
import { readBody, userRoute } from "@/server/route.ts";
import { confirmAddMethod, startAddMethod } from "@/server/services/accounts.ts";
import { clientIp } from "@/server/services/limits.ts";

/** POST sends a code to the new address or number. PUT adds it once the code is right. */
export const POST = userRoute(async ({ request, viewer }) =>
  startAddMethod(viewer, await readBody(request, z.unknown()), clientIp(request.headers)),
);
export const PUT = userRoute(async ({ request, viewer }) => confirmAddMethod(viewer, await readBody(request, z.unknown())));
