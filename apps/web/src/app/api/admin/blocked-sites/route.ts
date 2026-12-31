import { adminRoute, readBody } from "@/server/route.ts";
import { addBlockedSite, blockedSiteSchema, listBlockedSites } from "@/server/services/admin.ts";

export const GET = adminRoute(() => listBlockedSites());
export const POST = adminRoute(async ({ request, viewer }) => addBlockedSite(viewer, await readBody(request, blockedSiteSchema)));
