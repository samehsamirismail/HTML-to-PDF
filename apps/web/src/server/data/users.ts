import "server-only";
import { and, count, desc, eq, gt, isNull, ne, sql } from "drizzle-orm";
import { db, type Tx } from "../db/client.ts";
import { account, conversion, fileDeletion, outputFile, session, termsAcceptance, user } from "../db/schema.ts";

export type UserRow = typeof user.$inferSelect;
export type SessionRow = typeof session.$inferSelect;

export async function findUserById(userId: string): Promise<UserRow | undefined> {
  const [row] = await db().select().from(user).where(eq(user.id, userId));
  return row;
}

export async function findUserByEmail(email: string): Promise<UserRow | undefined> {
  const [row] = await db().select().from(user).where(eq(user.email, email.toLowerCase()));
  return row;
}

export async function findUserByPhone(phoneNumber: string): Promise<UserRow | undefined> {
  const [row] = await db().select().from(user).where(eq(user.phoneNumber, phoneNumber));
  return row;
}

export async function providersOf(userId: string): Promise<string[]> {
  const rows = await db().select({ providerId: account.providerId }).from(account).where(eq(account.userId, userId));
  return rows.map((row) => row.providerId);
}

export async function setName(userId: string, name: string): Promise<void> {
  await db().update(user).set({ name, updatedAt: new Date() }).where(eq(user.id, userId));
}

export async function touchSession(userId: string, sessionId: string): Promise<void> {
  await db()
    .update(session)
    .set({ lastUsedAt: sql`now()` })
    .where(and(eq(session.id, sessionId), eq(session.userId, userId)));
}

export async function recordSignIn(userId: string): Promise<void> {
  await db().update(user).set({ lastSignInAt: sql`now()` }).where(eq(user.id, userId));
}

export async function listSessions(userId: string): Promise<SessionRow[]> {
  return db()
    .select()
    .from(session)
    .where(and(eq(session.userId, userId), gt(session.expiresAt, sql`now()`)))
    .orderBy(desc(session.lastUsedAt));
}

export async function deleteSession(userId: string, sessionId: string): Promise<boolean> {
  const rows = await db()
    .delete(session)
    .where(and(eq(session.userId, userId), eq(session.id, sessionId)))
    .returning({ id: session.id });
  return rows.length > 0;
}

export async function deleteSessions(userId: string, exceptId?: string): Promise<void> {
  await db()
    .delete(session)
    .where(and(eq(session.userId, userId), exceptId ? ne(session.id, exceptId) : undefined));
}

/** Frees an address that someone typed at sign-up and never proved to own. */
export async function deleteUnverifiedSignUp(email: string): Promise<void> {
  await db().transaction(async (tx) => {
    const [row] = await tx
      .select({ id: user.id })
      .from(user)
      .where(and(eq(user.email, email.toLowerCase()), eq(user.emailVerified, false), isNull(user.phoneNumber)))
      .for("update");
    if (!row) return;
    const [other] = await tx
      .select({ total: count() })
      .from(account)
      .where(and(eq(account.userId, row.id), ne(account.providerId, "credential")));
    if (other?.total === 0) await tx.delete(user).where(eq(user.id, row.id));
  });
}

/** AUTH-10: adds email sign-in once the address has been proved with a code. */
export async function addEmailMethod(userId: string, email: string, passwordHash: string): Promise<void> {
  await db().transaction(async (tx) => {
    await tx.update(user).set({ email, emailVerified: true, updatedAt: new Date() }).where(eq(user.id, userId));
    await tx.delete(account).where(and(eq(account.userId, userId), eq(account.providerId, "credential")));
    await tx.insert(account).values({
      id: crypto.randomUUID(),
      accountId: userId,
      providerId: "credential",
      userId,
      password: passwordHash,
    });
  });
}

export async function addMobileMethod(userId: string, phoneNumber: string): Promise<void> {
  await db().update(user).set({ phoneNumber, phoneNumberVerified: true, updatedAt: new Date() }).where(eq(user.id, userId));
}

export type MethodType = "email" | "facebook" | "mobile";

/** AUTH-12: the row lock keeps two requests from removing the last two methods together. */
export async function removeMethod(userId: string, type: MethodType, placeholder: string): Promise<"removed" | "last" | "missing"> {
  return db().transaction(async (tx) => {
    const [owner] = await tx.select().from(user).where(eq(user.id, userId)).for("update");
    if (!owner) return "missing";
    const accounts = await tx.select({ providerId: account.providerId }).from(account).where(eq(account.userId, userId));
    const methods = methodsFrom(owner, accounts.map((row) => row.providerId));
    if (!methods.includes(type)) return "missing";
    if (methods.length === 1) return "last";
    if (type === "mobile") {
      await tx.update(user).set({ phoneNumber: null, phoneNumberVerified: false }).where(eq(user.id, userId));
    } else {
      const providerId = type === "email" ? "credential" : "facebook";
      await tx.delete(account).where(and(eq(account.userId, userId), eq(account.providerId, providerId)));
      if (type === "email") {
        await tx.update(user).set({ email: placeholder, emailVerified: false }).where(eq(user.id, userId));
      }
    }
    return "removed";
  });
}

export function methodsFrom(owner: UserRow, providers: string[]): MethodType[] {
  const methods: MethodType[] = [];
  if (providers.includes("credential") && owner.emailVerified) methods.push("email");
  if (providers.includes("facebook")) methods.push("facebook");
  if (owner.phoneNumber && owner.phoneNumberVerified) methods.push("mobile");
  return methods;
}

/** Queues the user's files for removal and deletes every record they own, in one step. */
export async function deleteUserIn(tx: Tx, userId: string): Promise<void> {
  const keys = await tx
    .select({ storageKey: outputFile.storageKey })
    .from(outputFile)
    .innerJoin(conversion, eq(conversion.id, outputFile.conversionId))
    .where(eq(conversion.userId, userId));
  if (keys.length) await tx.insert(fileDeletion).values(keys).onConflictDoNothing();
  await tx.delete(user).where(eq(user.id, userId));
}

export async function deleteUser(userId: string): Promise<void> {
  await db().transaction((tx) => deleteUserIn(tx, userId));
}

export async function hasAcceptedTerms(userId: string, termsVersion: string): Promise<boolean> {
  const rows = await db()
    .select({ userId: termsAcceptance.userId })
    .from(termsAcceptance)
    .where(and(eq(termsAcceptance.userId, userId), eq(termsAcceptance.termsVersion, termsVersion)));
  return rows.length > 0;
}

export async function passwordHashOf(userId: string): Promise<string | null> {
  const [row] = await db()
    .select({ password: account.password })
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, "credential")));
  return row?.password ?? null;
}

export async function setPasswordHash(userId: string, password: string): Promise<void> {
  await db()
    .update(account)
    .set({ password, updatedAt: new Date() })
    .where(and(eq(account.userId, userId), eq(account.providerId, "credential")));
}
