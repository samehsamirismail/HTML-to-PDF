import { userRoute, uuidParam } from "@/server/route.ts";
import { deleteConversion, getConversion } from "@/server/services/conversions.ts";

export const GET = userRoute(({ params, viewer }) => getConversion(viewer.user.id, uuidParam(params.id)));
export const DELETE = userRoute(({ params, viewer }) => deleteConversion(viewer.user.id, uuidParam(params.id)));
