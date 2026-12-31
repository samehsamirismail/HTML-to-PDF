import "server-only";
import { z } from "zod";
import { hasRealEmail } from "../auth/auth.ts";
import { hashPassword, verifyPassword } from "../auth/crypto.ts";
import { isFresh, methodsOf, type Viewer } from "../auth/guards.ts";
import * as users from "../data/users.ts";
import { env, facebookEnabled } from "../env.ts";
import { AppError } from "../errors.ts";
import { check } from "../validate.ts";
import { sendCode, redeemCode } from "./codes.ts";
import { MINUTE, takeToken } from "./limits.ts";
import { codeSchema, emailSchema, maskEmail, maskPhone, newPasswordSchema, phoneSchema, refuseWeakPassword, requireMobile } from "./sign-in.ts";

export type AccountView = {
  name: string;
  methods: { type: users.MethodType; label: string }[];
  canAdd: users.MethodType[];
  fresh: boolean;
};

export async function getAccount(viewer: Viewer): Promise<AccountView> {
  const { user } = viewer;
  const methods = await methodsOf(user);
  const labels: Record<users.MethodType, string> = {
    email: hasRealEmail(user.email) ? maskEmail(user.email) : "",
    facebook: "",
    mobile: user.phoneNumber ? maskPhone(user.phoneNumber) : "",
  };
  const offered: users.MethodType[] = [
    "email",
    ...(facebookEnabled() ? (["facebook"] as const) : []),
    ...(env().MOBILE_SIGN_IN_ENABLED ? (["mobile"] as const) : []),
  ];
  return {
    name: user.name,
    methods: methods.map((type) => ({ type, label: labels[type] })),
    // Admins keep to the one method that asks for a second factor (architecture 10.4).
    canAdd: user.role === "admin" ? [] : offered.filter((type) => !methods.includes(type)),
    fresh: isFresh(viewer),
  };
}

export const nameSchema = z.strictObject({ name: z.string().trim().max(80) });
export const saveName = (userId: string, name: string) => users.setName(userId, name);

export const passwordSchema = z.strictObject({ current: z.string().min(1).max(128), password: newPasswordSchema });

/** Changing the password signs out every other device. */
export async function changePassword(viewer: Viewer, input: z.infer<typeof passwordSchema>): Promise<void> {
  const { user, session } = viewer;
  const undo = await takeToken(`password:user:${user.id}`, env().RATE_SIGN_IN_PER_ACCOUNT, 15 * MINUTE);
  const stored = await users.passwordHashOf(user.id);
  if (!stored || !(await verifyPassword(stored, input.current))) {
    throw new AppError("VALIDATION_FAILED", { fields: { current: "WRONG" } });
  }
  await undo();
  await refuseWeakPassword(input.password);
  await users.setPasswordHash(user.id, await hashPassword(input.password));
  await users.deleteSessions(user.id, session.id);
}

const startSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("email"), destination: emailSchema }),
  z.strictObject({ type: z.literal("mobile"), destination: phoneSchema }),
]);
const confirmSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("email"), destination: emailSchema, code: codeSchema, password: newPasswordSchema }),
  z.strictObject({ type: z.literal("mobile"), destination: phoneSchema, code: codeSchema }),
]);

async function refuseIfPresent(viewer: Viewer, type: users.MethodType): Promise<void> {
  if (viewer.user.role === "admin") throw new AppError("NOT_FOUND");
  if (type === "mobile") requireMobile();
  if ((await methodsOf(viewer.user)).includes(type)) throw new AppError("STATE_CHANGED");
}

const ownerOf = (type: "email" | "mobile", destination: string) =>
  type === "email" ? users.findUserByEmail(destination) : users.findUserByPhone(destination);

/** AUTH-10. The code goes out only if nobody else has the address, but the reply does not say so. */
export async function startAddMethod(viewer: Viewer, input: unknown, ip: string): Promise<void> {
  const { type, destination } = check(startSchema, input);
  await refuseIfPresent(viewer, type);
  if (type === "email") await users.deleteUnverifiedSignUp(destination);
  const owner = await ownerOf(type, destination);
  await sendCode(type === "email" ? "add-email" : "add-mobile", `${destination}`, ip, !owner || owner.id === viewer.user.id);
}

export async function confirmAddMethod(viewer: Viewer, input: unknown): Promise<void> {
  const data = check(confirmSchema, input);
  await refuseIfPresent(viewer, data.type);
  if (data.type === "email") await refuseWeakPassword(data.password);
  await redeemCode(data.type === "email" ? "add-email" : "add-mobile", data.destination, data.code);
  const owner = await ownerOf(data.type, data.destination);
  if (owner && owner.id !== viewer.user.id) throw new AppError("METHOD_TAKEN");
  if (data.type === "email") await users.addEmailMethod(viewer.user.id, data.destination, await hashPassword(data.password));
  else await users.addMobileMethod(viewer.user.id, data.destination);
}

export async function removeMethod(viewer: Viewer, type: string | undefined): Promise<void> {
  const method = z.enum(["email", "facebook", "mobile"]).safeParse(type);
  if (!method.success) throw new AppError("NOT_FOUND");
  const outcome = await users.removeMethod(viewer.user.id, method.data, `${crypto.randomUUID()}@placeholder.invalid`);
  if (outcome === "last") throw new AppError("LAST_METHOD");
  if (outcome === "missing") throw new AppError("NOT_FOUND");
}

export type SessionView = { id: string; device: string; lastUsedAt: string; current: boolean };

/** A short device name such as "Chrome on Windows". */
export function deviceName(userAgent: string | null): string {
  const text = userAgent ?? "";
  const pick = (names: [RegExp, string][]) => names.find(([pattern]) => pattern.test(text))?.[1];
  const browser = pick([[/Edg\//, "Edge"], [/OPR\//, "Opera"], [/Firefox\/|FxiOS/, "Firefox"], [/Chrome\/|CriOS/, "Chrome"], [/Safari\//, "Safari"]]);
  const system = pick([[/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"], [/Windows/, "Windows"], [/Mac OS X/, "Mac"], [/Linux/, "Linux"]]);
  return [browser, system].filter(Boolean).join(" on ");
}

export async function listSessions(viewer: Viewer): Promise<SessionView[]> {
  const rows = await users.listSessions(viewer.user.id);
  return rows.map((row) => ({
    id: row.id,
    device: deviceName(row.userAgent),
    lastUsedAt: row.lastUsedAt.toISOString(),
    current: row.id === viewer.session.id,
  }));
}

export async function endSession(viewer: Viewer, id: string | undefined): Promise<void> {
  if (!id || !(await users.deleteSession(viewer.user.id, id))) throw new AppError("NOT_FOUND");
}

export const endAllSessions = (viewer: Viewer) => users.deleteSessions(viewer.user.id);

/** AUTH-12. Admins are removed on the server, so their last actions stay traceable. */
export async function deleteAccount(viewer: Viewer): Promise<void> {
  if (viewer.user.role === "admin") throw new AppError("NOT_FOUND");
  if (!isFresh(viewer)) throw new AppError("SIGN_IN_AGAIN");
  await users.deleteUser(viewer.user.id);
}

export const needsRightsConfirmation = async (userId: string) => !(await users.hasAcceptedTerms(userId, env().TERMS_VERSION));
