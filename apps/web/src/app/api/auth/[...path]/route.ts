import { AppError } from "@/server/errors.ts";
import { publicRoute, readBody, type RouteInput } from "@/server/route.ts";
import * as signIn from "@/server/services/sign-in.ts";
import { z } from "zod";

// The only sign-in paths that exist. The library offers more, and none of them can be reached.
const POST_PATHS: Record<string, (request: Request, body: unknown) => Promise<unknown>> = {
  "sign-up": signIn.signUp,
  "sign-in": signIn.signIn,
  "second-factor": signIn.verifySecondFactor,
  "sign-out": signIn.signOut,
  facebook: signIn.startFacebook,
  code: signIn.requestCode,
  "verify-email": signIn.verifyEmail,
  mobile: signIn.mobileSignIn,
  "reset-password": (_request, body) => signIn.resetPassword(body),
};

const pathOf = async ({ request }: RouteInput) => new URL(request.url).pathname.replace(/^\/api\/auth\//, "");

export const POST = publicRoute(async (input) => {
  const path = await pathOf(input);
  if (!Object.hasOwn(POST_PATHS, path)) throw new AppError("NOT_FOUND");
  return POST_PATHS[path]!(input.request, await readBody(input.request, z.unknown()));
});

export const GET = publicRoute(async (input) => {
  if ((await pathOf(input)) !== "callback/facebook") throw new AppError("NOT_FOUND");
  return signIn.facebookCallback(input.request);
});
