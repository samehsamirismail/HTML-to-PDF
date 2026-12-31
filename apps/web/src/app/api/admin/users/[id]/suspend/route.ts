import { adminRoute, uuidParam } from "@/server/route.ts";
import { setUserStatus } from "@/server/services/admin.ts";

export const POST = adminRoute(({ params, viewer }) => setUserStatus(viewer, uuidParam(params.id), "suspended"));
