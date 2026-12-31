import { userRoute } from "@/server/route.ts";
import { getQuota } from "@/server/services/conversions.ts";

export const GET = userRoute(({ viewer }) => getQuota(viewer.user.id));
