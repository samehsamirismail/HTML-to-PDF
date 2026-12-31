import { createConversionSchema } from "@app/shared";
import { AppError } from "@/server/errors.ts";
import { readBody, readQuery, userRoute, verifiedRoute } from "@/server/route.ts";
import { createConversion, listConversions, listQuerySchema } from "@/server/services/conversions.ts";

export const POST = verifiedRoute(async ({ request, viewer }) => {
  const key = request.headers.get("idempotency-key") ?? "";
  if (!/^[\w-]{16,64}$/.test(key)) throw new AppError("INVALID_REQUEST");
  return createConversion(viewer.user.id, await readBody(request, createConversionSchema), key);
});

export const GET = userRoute(({ request, viewer }) => listConversions(viewer.user.id, readQuery(request, listQuerySchema)));
