import { readBody, userRoute } from "@/server/route.ts";
import { changePassword, passwordSchema } from "@/server/services/accounts.ts";

export const POST = userRoute(async ({ request, viewer }) => changePassword(viewer, await readBody(request, passwordSchema)));
