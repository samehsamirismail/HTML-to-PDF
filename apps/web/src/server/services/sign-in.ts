import "server-only";
import { API_ERRORS, type ApiErrorCode } from "@app/shared";
import { z } from "zod";
import { auth, hasRealEmail, PASSWORD_MAX, PASSWORD_MIN } from "../auth/auth.ts";
import { PENDING_COOKIE } from "../auth/code-plugin.ts";
import { hashPassword, seal, unseal } from "../auth/crypto.ts";
import { readViewer } from "../auth/guards.ts";
import * as users from "../data/users.ts";
import { env, facebookEnabled } from "../env.ts";
import { AppError } from "../errors.ts";
import { isLeakedPassword } from "../integrations/leaked-passwords.ts";
import { log } from "../log.ts";
import { check } from "../validate.ts";
import { sendCode, redeemCode } from "./codes.ts";
import { clientIp, contactKey, HOUR, MINUTE, takeToken } from "./limits.ts";

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const newPasswordSchema = z.string().min(PASSWORD_MIN).max(PASSWORD_MAX);
export const codeSchema = z.string().regex(/^\d{6}$/);
/** D-3: Saudi mobile numbers only. */
export const phoneSchema = z.string().regex(/^\+9665\d{8}$/);

const signUpSchema = z.strictObject({ email: emailSchema, password: newPasswordSchema });
const signInSchema = z.strictObject({ email: emailSchema, password: z.string().min(1).max(PASSWORD_MAX) });
const socialSchema = z.strictObject({ next: z.string().max(200).optional() });

/** Only paths inside the app may follow a sign-in. */
export function safeNext(next: string | undefined | null): string {
  return next && /^\/(?![/\\])[\w\-/?=&.%#]*$/.test(next) ? next : "/convert";
}

export async function refuseWeakPassword(password: string): Promise<void> {
  if (await isLeakedPassword(password)) throw new AppError("VALIDATION_FAILED", { fields: { password: "COMMON" } });
}

/** Calls the library with a body we have already checked, keeping the caller's cookies and address. */
function forward(request: Request, path: string, body?: object): Promise<Response> {
  const headers = new Headers();
  for (const name of ["cookie", "user-agent", "x-forwarded-for"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  headers.set("origin", env().APP_ORIGIN);
  if (body) headers.set("content-type", "application/json");
  return auth().handler(
    new Request(`${env().APP_ORIGIN}/api/auth${path}`, {
      method: request.method,
      headers,
      ...(body && { body: JSON.stringify(body) }),
    }),
  );
}

async function failureOf(response: Response): Promise<string> {
  const data = (await response.clone().json().catch(() => null)) as { code?: string } | null;
  return data?.code ?? "";
}

/** Passes on the library's cookies with our own small reply. Its body never leaves the server. */
function done(from: Response, body: object, extraCookie?: string): Response {
  const headers = new Headers({ "cache-control": "no-store" });
  for (const cookie of from.headers.getSetCookie()) headers.append("set-cookie", cookie);
  if (extraCookie) headers.append("set-cookie", extraCookie);
  return Response.json(body, { headers });
}

function pendingCookie(userId: string): string {
  const secure = env().APP_ORIGIN.startsWith("https://") ? "; Secure" : "";
  return `${PENDING_COOKIE}=${encodeURIComponent(seal(userId))}; Path=/api; HttpOnly; SameSite=Lax; Max-Age=86400${secure}`;
}

function readPending(request: Request): string | null {
  const match = new RegExp(`(?:^|;\\s*)${PENDING_COOKIE}=([^;]+)`).exec(request.headers.get("cookie") ?? "");
  return match ? unseal(decodeURIComponent(match[1]!)) : null;
}

/** AUTH-01, AUTH-09: the reply is the same for a new address and a taken one. */
export async function signUp(request: Request, input: unknown): Promise<Response> {
  const { email, password } = check(signUpSchema, input);
  const ip = clientIp(request.headers);
  await takeToken(`signup:ip:${ip}`, env().RATE_SIGN_UP_PER_IP_HOUR, HOUR);
  await refuseWeakPassword(password);
  await users.deleteUnverifiedSignUp(email);
  const response = await forward(request, "/sign-up/email", { email, password, name: "" });
  if (!response.ok) throw new Error(`Sign-up failed: ${await failureOf(response)}`);
  const { user } = (await response.json()) as { user: { id: string } };
  const created = await users.findUserByEmail(email);
  await sendCode("verify-email", email, ip, created?.id === user.id).catch(ignoreWait);
  return done(response, { next: "verify" }, pendingCookie(user.id));
}

/** A code sent less than a minute ago is still on its way, so the person can carry on. */
function ignoreWait(error: unknown): void {
  if (!(error instanceof AppError && error.code === "RATE_LIMITED")) throw error;
}

export async function signIn(request: Request, input: unknown): Promise<Response> {
  const { email, password } = check(signInSchema, input);
  const settings = env();
  const ip = clientIp(request.headers);
  const window = 15 * MINUTE;
  const undoAccount = await takeToken(`signin:account:${contactKey(email)}`, settings.RATE_SIGN_IN_PER_ACCOUNT, window);
  const undoIp = await takeToken(`signin:ip:${ip}`, settings.RATE_SIGN_IN_PER_IP, window);
  const response = await forward(request, "/sign-in/email", { email, password });
  const failure = response.ok ? "" : await failureOf(response);
  if (!response.ok && failure !== "EMAIL_NOT_VERIFIED") {
    log("warn", "sign_in_failed", { ip: contactKey(ip) });
    throw new AppError("WRONG_DETAILS");
  }
  // Only failures count toward the limit.
  await Promise.all([undoAccount(), undoIp()]);
  if (failure) {
    const owner = await users.findUserByEmail(email);
    await sendCode("verify-email", email, ip, true).catch(ignoreWait);
    return done(response, { next: "verify" }, pendingCookie(owner!.id));
  }
  const body = (await response.clone().json()) as { twoFactorRedirect?: boolean };
  return done(response, { next: body.twoFactorRedirect ? "second-factor" : "signed-in" });
}

export async function verifySecondFactor(request: Request, input: unknown): Promise<Response> {
  const { code } = check(z.strictObject({ code: codeSchema }), input);
  await takeToken(`second-factor:ip:${clientIp(request.headers)}`, env().RATE_SIGN_IN_PER_IP, 15 * MINUTE);
  const response = await forward(request, "/two-factor/verify-totp", { code });
  if (response.ok) return done(response, { next: "signed-in" });
  const failure = await failureOf(response);
  throw new AppError(failure === "INVALID_CODE" ? "CODE_WRONG" : failure === "ACCOUNT_TEMPORARILY_LOCKED" ? "RATE_LIMITED" : "SIGN_IN_AGAIN");
}

const sendSchema = z.discriminatedUnion("purpose", [
  z.strictObject({ purpose: z.literal("verify-email"), destination: emailSchema }),
  z.strictObject({ purpose: z.literal("reset-password"), destination: emailSchema }),
  z.strictObject({ purpose: z.literal("mobile-sign-in"), destination: phoneSchema }),
]);

export async function requestCode(request: Request, input: unknown): Promise<object> {
  const { purpose, destination } = check(sendSchema, input);
  if (purpose === "mobile-sign-in") requireMobile();
  let deliver = true;
  if (purpose !== "mobile-sign-in") {
    const owner = await users.findUserByEmail(destination);
    if (purpose === "verify-email") {
      deliver = Boolean(owner && !owner.emailVerified && owner.id === readPending(request));
    } else {
      // AUTH-07: only a verified email with a password can be reset.
      deliver = Boolean(owner?.emailVerified && (await users.providersOf(owner.id)).includes("credential"));
    }
  }
  await sendCode(purpose, destination, clientIp(request.headers), deliver);
  return { sent: true };
}

export function requireMobile(): void {
  if (!env().MOBILE_SIGN_IN_ENABLED) throw new AppError("NOT_FOUND");
}

async function codeSignIn(request: Request, path: string, ticket: string[]): Promise<Response> {
  // The ticket is the library endpoint's proof that the code was checked just now.
  const response = await forward(request, path, { ticket: seal(JSON.stringify([Date.now(), ...ticket])) });
  if (response.ok) return done(response, { next: "signed-in" });
  const failure = await failureOf(response);
  if (failure in API_ERRORS) throw new AppError(failure as ApiErrorCode);
  throw new Error(`Code sign-in failed: ${failure}`);
}

/**
 * AUTH-02. The sealed cookie proves this browser signed up or knows the
 * password. Without it, someone who signed up with another person's address
 * first could get that person to verify the account for them.
 */
export async function verifyEmail(request: Request, input: unknown): Promise<Response> {
  const { email, code } = check(z.strictObject({ email: emailSchema, code: codeSchema }), input);
  await redeemCode("verify-email", email, code);
  const owner = await users.findUserByEmail(email);
  if (!owner || owner.id !== readPending(request)) throw new AppError("CODE_EXPIRED");
  return codeSignIn(request, "/code/verify-email", [owner.id]);
}

/** AUTH-04. A correct code signs in, or creates the account on first use. */
export async function mobileSignIn(request: Request, input: unknown): Promise<Response> {
  requireMobile();
  const { phoneNumber, code } = check(z.strictObject({ phoneNumber: phoneSchema, code: codeSchema }), input);
  await redeemCode("mobile-sign-in", phoneNumber, code);
  return codeSignIn(request, "/code/mobile-sign-in", [phoneNumber]);
}

/** AUTH-07: a reset ends every session. */
export async function resetPassword(input: unknown): Promise<object> {
  const { email, code, password } = check(z.strictObject({ email: emailSchema, code: codeSchema, password: newPasswordSchema }), input);
  await refuseWeakPassword(password);
  await redeemCode("reset-password", email, code);
  const owner = await users.findUserByEmail(email);
  if (!owner?.emailVerified) throw new AppError("CODE_EXPIRED");
  await users.addEmailMethod(owner.id, email, await hashPassword(password));
  await users.deleteSessions(owner.id);
  return { reset: true };
}

/** Starts Facebook sign-in, or linking when the user is already signed in (AUTH-10). */
export async function startFacebook(request: Request, input: unknown): Promise<Response> {
  if (!facebookEnabled()) throw new AppError("NOT_FOUND");
  const { next } = check(socialSchema, input);
  const viewer = await readViewer(request.headers);
  // Admins sign in with a second factor only, which Facebook would skip (architecture 10.4).
  if (viewer?.user.role === "admin") throw new AppError("NOT_FOUND");
  const linking = viewer !== null && next === "/settings";
  const response = await forward(request, linking ? "/link-social" : "/sign-in/social", {
    provider: "facebook",
    callbackURL: linking ? "/settings?added=facebook" : safeNext(next),
    errorCallbackURL: linking ? "/settings" : "/sign-in",
    disableRedirect: true,
  });
  if (!response.ok) throw new AppError("SERVICE_UNAVAILABLE");
  const { url } = (await response.clone().json()) as { url: string };
  return done(response, { url });
}

export const facebookCallback = (request: Request) => {
  if (!facebookEnabled()) throw new AppError("NOT_FOUND");
  return forward(request, `/callback/facebook${new URL(request.url).search}`);
};

export async function signOut(request: Request): Promise<Response> {
  return done(await forward(request, "/sign-out", {}), { ok: true });
}

export function maskEmail(email: string): string {
  const [name = "", domain = ""] = email.split("@");
  const dot = domain.lastIndexOf(".");
  return `${name.slice(0, 1)}***@${domain.slice(0, 1)}***${domain.slice(dot)}`;
}

export const maskPhone = (phone: string) => `${phone.slice(0, 4)}*****${phone.slice(-3)}`;

/** A contact for display that shows enough to recognize and not enough to use. */
export function maskedContact(user: users.UserRow): string {
  if (hasRealEmail(user.email)) return maskEmail(user.email);
  return user.phoneNumber ? maskPhone(user.phoneNumber) : "Facebook";
}
