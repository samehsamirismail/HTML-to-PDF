// Gives an admin who lost their device a new authenticator key and signs them out:
//   npm run admin:reset-second-factor -- someone@example.com
import { symmetricEncrypt } from "better-auth/crypto";
import { closeDb } from "../src/server/db/client.ts";
import { replaceSecondFactor } from "../src/server/data/operator.ts";
import { env } from "../src/server/env.ts";
import { newAuthenticator } from "./authenticator.ts";

const email = process.argv[2]?.trim().toLowerCase() ?? "";
const authenticator = newAuthenticator(email);
const secret = await symmetricEncrypt({ key: env().BETTER_AUTH_SECRET, data: authenticator.secret });
const found = await replaceSecondFactor(email, secret);
await closeDb();
if (!found) {
  console.error("No admin has that email address.");
  process.exit(1);
}
authenticator.print();
