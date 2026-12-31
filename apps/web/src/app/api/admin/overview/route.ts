import { adminRoute, readQuery } from "@/server/route.ts";
import { overview, periodSchema } from "@/server/services/admin.ts";

export const GET = adminRoute(({ request }) => overview(readQuery(request, periodSchema).period));
