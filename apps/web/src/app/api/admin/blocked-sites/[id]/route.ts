import { adminRoute, uuidParam } from "@/server/route.ts";
import { removeBlockedSite } from "@/server/services/admin.ts";

export const DELETE = adminRoute(({ params, viewer }) => removeBlockedSite(viewer, uuidParam(params.id)));
