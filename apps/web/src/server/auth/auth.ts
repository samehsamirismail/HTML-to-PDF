import "server-only";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { twoFactor } from "better-auth/plugins";
import { findUserById, recordSignIn } from "../data/users.ts";
import { env, facebookEnabled } from "../env.ts";
import { sendEmail } from "../integrations/email.ts";
import { log } from "../log.ts";
import { authDatabase } from "./adapter.ts";
import { codeSignIn } from "./code-plugin.ts";
import { hashPassword, verifyPassword } from "./crypto.ts";

export const PASSWORD_MIN = 15;
export const PASSWORD_MAX = 128;

const placeholderEmail = () => `${crypto.randomUUID()}@placeholder.invalid`;
export const hasRealEmail = (email: string) => !email.endsWith("@placeholder.invalid");

const withoutTokens = async (row: Record<string, unknown>) => ({
  data: {
    ...row,
    accessToken: null,
    refreshToken: null,
    idToken: null,
    accessTokenExpiresAt: null,
    refreshTokenExpiresAt: null,
  },
});

/** The settings in architecture 10.1. Pin the library version and rerun the sign-in tests on every update. */
function create() {
  const settings = env();
  return betterAuth({
    appName: settings.APP_NAME,
    baseURL: settings.APP_ORIGIN,
    basePath: "/api/auth",
    secret: settings.BETTER_AUTH_SECRET,
    trustedOrigins: [settings.APP_ORIGIN],
    database: authDatabase(),
    telemetry: { enabled: false },
    // Our own limits also count by account and destination (PRD 13.2).
    rateLimit: { enabled: false },
    logger: { log: (level, message) => level !== "debug" && log(level === "error" ? "warn" : "info", "auth", { message }) },
    advanced: {
      useSecureCookies: settings.APP_ORIGIN.startsWith("https://"),
      ipAddress: { ipAddressHeaders: ["x-forwarded-for"] },
      database: { generateId: () => crypto.randomUUID() },
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: PASSWORD_MIN,
      maxPasswordLength: PASSWORD_MAX,
      password: { hash: hashPassword, verify: ({ hash, password }) => verifyPassword(hash, password) },
      onExistingUserSignUp: async ({ user }) => {
        if (!user.emailVerified) return;
        await sendEmail(
          user.email,
          "You already have an account",
          `Someone tried to create a ${settings.APP_NAME} account with this email address, which already has one. If it was you, sign in, or reset your password. If it wasn't, you don't need to do anything.`,
        );
      },
    },
    session: {
      // AUTH-11: 30 days in any case. The limit without use is checked in guards.ts.
      expiresIn: 30 * 86_400,
      disableSessionRefresh: true,
      cookieCache: { enabled: false },
      additionalFields: { lastUsedAt: { type: "date", input: false, defaultValue: () => new Date() } },
    },
    user: {
      additionalFields: {
        role: { type: "string", input: false, defaultValue: "user" },
        status: { type: "string", input: false, defaultValue: "active" },
        phoneNumber: { type: "string", input: false, required: false },
        phoneNumberVerified: { type: "boolean", input: false, required: false, defaultValue: false },
        lastSignInAt: { type: "date", input: false, required: false },
      },
    },
    account: {
      accountLinking: {
        enabled: true,
        // AUTH-10: only a signed-in user can add Facebook. It is "trusted" so that linking by hand works.
        disableImplicitLinking: true,
        trustedProviders: ["facebook"],
        allowDifferentEmails: true,
      },
    },
    socialProviders: facebookEnabled()
      ? {
          facebook: {
            clientId: settings.FACEBOOK_CLIENT_ID!,
            clientSecret: settings.FACEBOOK_CLIENT_SECRET!,
            // AUTH-03: an account may come without an email. The picture is not needed (NFR-10).
            mapProfileToUser: (profile) => ({ email: profile.email || placeholderEmail(), emailVerified: false, image: undefined }),
          },
        }
      : {},
    databaseHooks: {
      account: { create: { before: withoutTokens }, update: { before: withoutTokens } },
      session: {
        create: {
          before: async (session) => {
            const owner = await findUserById(session.userId);
            // Suspended users cannot sign in, and an admin never signs in without a second factor (SEC-03).
            if (!owner || owner.status !== "active" || (owner.role === "admin" && !owner.twoFactorEnabled)) {
              throw new APIError("BAD_REQUEST", { code: "WRONG_DETAILS" });
            }
          },
          after: async (session) => recordSignIn(session.userId),
        },
      },
    },
    onAPIError: { errorURL: `${settings.APP_ORIGIN}/sign-in` },
    plugins: [codeSignIn(placeholderEmail), twoFactor({ issuer: settings.APP_NAME })],
  });
}

let instance: ReturnType<typeof create> | undefined;
export const auth = () => (instance ??= create());
