import { readBody, userRoute } from "@/server/route.ts";
import { deleteAccount, nameSchema, saveName } from "@/server/services/accounts.ts";

export const PATCH = userRoute(async ({ request, viewer }) => saveName(viewer.user.id, (await readBody(request, nameSchema)).name));
export const DELETE = userRoute(({ viewer }) => deleteAccount(viewer));
