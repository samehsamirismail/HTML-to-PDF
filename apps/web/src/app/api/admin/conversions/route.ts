import { adminRoute, readQuery } from "@/server/route.ts";
import { conversionQuerySchema, listConversions } from "@/server/services/admin.ts";

export const GET = adminRoute(({ request }) => listConversions(readQuery(request, conversionQuerySchema)));
