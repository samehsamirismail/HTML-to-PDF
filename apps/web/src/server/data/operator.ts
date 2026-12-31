import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "../db/client.ts";
import { account, activityLog, session, twoFactor, user } from "../db/schema.ts";

// Used by the commands in cli/ only. No route calls these (ADM-06).

export async function insertAdmin(input: { email: string; passwordHash: string; secret: string; backupCodes: string }): Promise<boolean> {
  const id = crypto.randomUUID();
  return db().transaction(async (tx) => {
    const rows = await tx
      .insert(user)
      .values({ id, name: "", email: input.email, emailVerified: true, role: "admin", twoFactorEnabled: true })
      .onConflictDoNothing()
      .returning({ id: user.id });
    if (!rows.length) return false;
    await tx.insert(account).values({ id: crypto.randomUUID(), accountId: id, providerId: "credential", userId: id, password: input.passwordHash });
    await tx.insert(twoFactor).values({ id: crypto.randomUUID(), userId: id, secret: input.secret, backupCodes: input.backupCodes });
    await tx.insert(activityLog).values({ actorId: "operator", action: "create_admin", targetId: id, result: "done" });
    return true;
  });
}

export async function replaceSecondFactor(email: string, secret: string): Promise<boolean> {
  return db().transaction(async (tx) => {
    const [admin] = await tx.select({ id: user.id }).from(user).where(and(eq(user.email, email), eq(user.role, "admin")));
    if (!admin) return false;
    await tx.update(twoFactor).set({ secret, failedVerificationCount: 0, lockedUntil: null }).where(eq(twoFactor.userId, admin.id));
    await tx.delete(session).where(eq(session.userId, admin.id));
    await tx.insert(activityLog).values({ actorId: "operator", action: "reset_second_factor", targetId: admin.id, result: "done" });
    return true;
  });
}
