import { userRoute, uuidParam } from "@/server/route.ts";
import { getCheck } from "@/server/services/checks.ts";

export const GET = userRoute(({ params, viewer }) => getCheck(viewer.user.id, uuidParam(params.id)));
