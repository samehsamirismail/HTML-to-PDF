import { userRoute } from "@/server/route.ts";
import { removeMethod } from "@/server/services/accounts.ts";

export const DELETE = userRoute(({ params, viewer }) => removeMethod(viewer, params.type));
