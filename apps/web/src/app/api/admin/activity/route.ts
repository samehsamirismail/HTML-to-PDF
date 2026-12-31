import { adminRoute, readQuery } from "@/server/route.ts";
import { cursorSchema, listActivity } from "@/server/services/admin.ts";

export const GET = adminRoute(({ request }) => listActivity(readQuery(request, cursorSchema).cursor));
