// Writes .env for local use with new random keys. Keeps an existing file.
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const root = new URL("../../", import.meta.url);
const target = new URL(".env", root);
if (existsSync(target)) {
  console.log(".env already exists, so nothing was changed.");
  process.exit(0);
}
const key = () => randomBytes(32).toString("base64url");
const [postgres, app, migrator] = [key(), key(), key()];
const values: Record<string, string> = {
  BETTER_AUTH_SECRET: key(),
  CODE_HASH_KEY: key(),
  CONVERTER_TOKEN: key(),
  POSTGRES_PASSWORD: postgres,
  APP_USER_PASSWORD: app,
  APP_MIGRATOR_PASSWORD: migrator,
  DATABASE_URL: `postgres://app_user:${app}@localhost:5432/app`,
  MIGRATION_DATABASE_URL: `postgres://app_migrator:${migrator}@localhost:5432/app`,
  SMTP_URL: "smtp://localhost:1025",
  STORAGE_ENDPOINT: "http://localhost:8333",
  STORAGE_KEY_ID: "local",
  STORAGE_SECRET: key(),
  MOBILE_SIGN_IN_ENABLED: "true",
};
const text = readFileSync(new URL(".env.example", root), "utf8")
  .split("\n")
  // Docker Compose and Node.js read comments after a value differently, so drop them.
  .map((line) => (line.startsWith("#") ? line : line.replace(/\s+#.*$/, "")))
  .map((line) => {
    const name = line.split("=")[0]!;
    return name in values ? `${name}=${values[name]}` : line;
  })
  .join("\n");
writeFileSync(target, text, { mode: 0o600 });
console.log("Created .env with new random keys.");
