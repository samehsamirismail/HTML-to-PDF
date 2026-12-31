import { userRoute, uuidParam } from "@/server/route.ts";
import { cancelConversion } from "@/server/services/conversions.ts";

export const POST = userRoute(({ params, viewer }) => cancelConversion(viewer.user.id, uuidParam(params.id)));
