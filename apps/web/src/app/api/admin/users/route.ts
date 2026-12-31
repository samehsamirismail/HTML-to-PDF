import { adminRoute, readQuery } from "@/server/route.ts";
import { cursorSchema, listUsers } from "@/server/services/admin.ts";

export const GET = adminRoute(({ request, viewer }) => listUsers(viewer, readQuery(request, cursorSchema).cursor));
