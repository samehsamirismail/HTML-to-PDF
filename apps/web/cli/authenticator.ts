import { createOTP } from "@better-auth/utils/otp";
import { base32 } from "@better-auth/utils/base32";
import { randomBytes } from "node:crypto";
import { env } from "../src/server/env.ts";

/** A new authenticator secret in the form the sign-in library stores. */
export function newAuthenticator(email: string) {
  const secret = randomBytes(24).toString("base64url");
  return {
    secret,
    print() {
      console.log("Add this account to an authenticator app now. It is shown once.");
      console.log(`  Setup key: ${base32.encode(secret, { padding: false })}`);
      console.log(`  Or open:   ${createOTP(secret, { digits: 6, period: 30 }).url(env().APP_NAME, email)}`);
      console.log(`Then sign in at ${env().APP_ORIGIN}/admin/sign-in`);
    },
  };
}
