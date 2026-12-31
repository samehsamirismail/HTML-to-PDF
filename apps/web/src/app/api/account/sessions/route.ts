import { userRoute } from "@/server/route.ts";
import { endAllSessions, listSessions } from "@/server/services/accounts.ts";

export const GET = userRoute(({ viewer }) => listSessions(viewer));
export const DELETE = userRoute(({ viewer }) => endAllSessions(viewer));
