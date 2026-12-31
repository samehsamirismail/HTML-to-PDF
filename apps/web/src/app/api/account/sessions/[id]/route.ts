import { userRoute } from "@/server/route.ts";
import { endSession } from "@/server/services/accounts.ts";

export const DELETE = userRoute(({ params, viewer }) => endSession(viewer, params.id));
