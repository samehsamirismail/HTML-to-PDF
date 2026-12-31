import { userRoute, uuidParam } from "@/server/route.ts";
import { createDownload } from "@/server/services/conversions.ts";

export const POST = userRoute(({ params, viewer }) => createDownload(viewer.user.id, uuidParam(params.id)));
