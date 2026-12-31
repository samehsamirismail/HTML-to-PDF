import "server-only";
import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { z } from "zod";
import { unseal } from "./crypto.ts";

export const PENDING_COOKIE = "pending_sign_up";

const TICKET_MS = 60_000;
const options = { method: "POST", body: z.strictObject({ ticket: z.string() }) } as const;

/** Reads a ticket that services/sign-in.ts seals right after it has checked a code. */
function openTicket(ticket: string): string {
  const [issuedAt, subject] = JSON.parse(unseal(ticket) ?? "[]") as [number?, string?];
  if (!issuedAt || !subject || Date.now() - issuedAt > TICKET_MS) throw new APIError("UNAUTHORIZED");
  return subject;
}

/**
 * Sessions for people who proved an email address or mobile number with a code.
 * The library's own code plugins cannot report the attempts left without
 * revealing whether an account exists, so codes are kept in our own table and
 * only the session comes from the library.
 */
export function codeSignIn(placeholderEmail: () => string) {
  return {
    id: "code-sign-in",
    endpoints: {
      verifyEmailCode: createAuthEndpoint("/code/verify-email", options, async (ctx) => {
        const user = await ctx.context.internalAdapter.updateUser(openTicket(ctx.body.ticket), { emailVerified: true });
        const session = await ctx.context.internalAdapter.createSession(user.id);
        await setSessionCookie(ctx, { session, user });
        return ctx.json({ ok: true });
      }),
      mobileCodeSignIn: createAuthEndpoint("/code/mobile-sign-in", options, async (ctx) => {
        const phoneNumber = openTicket(ctx.body.ticket);
        const existing = await ctx.context.adapter.findOne<{ id: string }>({
          model: "user",
          where: [{ field: "phoneNumber", value: phoneNumber }],
        });
        const user = existing
          ? await ctx.context.internalAdapter.findUserById(existing.id)
          : await ctx.context.internalAdapter.createUser(
              { email: placeholderEmail(), name: "", emailVerified: false, phoneNumber, phoneNumberVerified: true },
              { method: "mobile-code" },
            );
        if (!user) throw new APIError("INTERNAL_SERVER_ERROR");
        const session = await ctx.context.internalAdapter.createSession(user.id);
        await setSessionCookie(ctx, { session, user });
        return ctx.json({ ok: true });
      }),
    },
  } satisfies BetterAuthPlugin;
}
