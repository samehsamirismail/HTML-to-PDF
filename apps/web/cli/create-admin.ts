// Creates an admin account (ADM-06). Run by hand on the server:
//   npm run admin:create -- someone@example.com
// The authenticator setup key is printed once and cannot be shown again.
import { symmetricEncrypt } from "better-auth/crypto";
import { hashPassword } from "../src/server/auth/crypto.ts";
import { closeDb } from "../src/server/db/client.ts";
import { insertAdmin } from "../src/server/data/operator.ts";
import { env } from "../src/server/env.ts";
import { isCommonPassword } from "../src/server/integrations/leaked-passwords.ts";
import { newAuthenticator } from "./authenticator.ts";
import { readSecret } from "./read-secret.ts";

const email = process.argv[2]?.trim().toLowerCase();
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error("Usage: npm run admin:create -- someone@example.com");
  process.exit(1);
}
const password = await readSecret("Password (at least 15 characters): ");
if (password.length < 15 || password.length > 128 || isCommonPassword(password)) {
  console.error("Choose a password of 15 to 128 characters that isn't a common one.");
  process.exit(1);
}
const authenticator = newAuthenticator(email);
const encrypt = (data: string) => symmetricEncrypt({ key: env().BETTER_AUTH_SECRET, data });
const created = await insertAdmin({
  email,
  passwordHash: await hashPassword(password),
  secret: await encrypt(authenticator.secret),
  backupCodes: await encrypt("[]"),
});
await closeDb();
if (!created) {
  console.error("That email address already has an account. Use another one for the admin.");
  process.exit(1);
}
authenticator.print();
