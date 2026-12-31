import "server-only";
import { methodsFrom, providersOf, touchSession, type MethodType, type SessionRow, type UserRow } from "../data/users.ts";
import { AppError } from "../errors.ts";
import { auth } from "./auth.ts";

export type Viewer = {
  user: UserRow;
  session: Pick<SessionRow, "id" | "createdAt" | "lastUsedAt">;
};

const USER_IDLE_MS = 14 * 86_400_000;
const ADMIN_IDLE_MS = 30 * 60_000;
const FRESH_MS = 5 * 60_000;

/**
 * Reads the session and user from the database on every request, so a
 * suspension or sign-out applies to the next one (US-14, AUTH-11).
 */
export async function readViewer(headers: Headers): Promise<Viewer | null> {
  const found = await auth().api.getSession({ headers });
  if (!found) return null;
  const user = found.user as unknown as UserRow;
  const { id, createdAt, lastUsedAt } = found.session;
  const idle = Date.now() - new Date(lastUsedAt).getTime();
  if (user.status !== "active") return null;
  if (idle > (user.role === "admin" ? ADMIN_IDLE_MS : USER_IDLE_MS)) return null;
  if (idle > 60_000) await touchSession(user.id, id);
  return { user, session: { id, createdAt: new Date(createdAt), lastUsedAt: new Date(lastUsedAt) } };
}

export async function requireUser(headers: Headers): Promise<Viewer> {
  const viewer = await readViewer(headers);
  if (!viewer) throw new AppError("SIGN_IN_AGAIN");
  return viewer;
}

export const methodsOf = async (user: UserRow): Promise<MethodType[]> => methodsFrom(user, await providersOf(user.id));

/** Verified means a proved email or mobile number, or a linked Facebook account (architecture 10.1). */
export async function requireVerifiedUser(headers: Headers): Promise<Viewer> {
  const viewer = await requireUser(headers);
  const allowed = viewer.user.role === "user" && (await methodsOf(viewer.user)).length > 0;
  if (!allowed) throw new AppError("VERIFICATION_REQUIRED");
  return viewer;
}

/** Answers "not found" to everyone else, so admin routes are not revealed (SEC-03). */
export async function requireAdmin(headers: Headers): Promise<Viewer> {
  const viewer = await readViewer(headers);
  if (viewer?.user.role !== "admin" || !viewer.user.twoFactorEnabled) throw new AppError("NOT_FOUND");
  return viewer;
}

/** AUTH-12: deleting an account needs a sign-in from the last 5 minutes. */
export const isFresh = (viewer: Viewer) => Date.now() - viewer.session.createdAt.getTime() < FRESH_MS;
