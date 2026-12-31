// Creates an empty "app_test" database next to the local one, with the same two accounts.
// Needs: npm run setup && docker compose up -d db mail bucket
import { execFileSync } from "node:child_process";
import pg from "pg";

export default async function setup() {
  process.loadEnvFile(new URL("../../.env", import.meta.url).pathname);
  const { POSTGRES_PASSWORD, APP_USER_PASSWORD, APP_MIGRATOR_PASSWORD } = process.env;
  const url = (user: string, password: string | undefined, name: string) => `postgres://${user}:${password}@localhost:5432/${name}`;
  const run = async (database: string, statements: string[]) => {
    const client = new pg.Client(url("postgres", POSTGRES_PASSWORD, database));
    await client.connect();
    for (const statement of statements) await client.query(statement);
    await client.end();
  };
  await run("postgres", ["DROP DATABASE IF EXISTS app_test WITH (FORCE)", "CREATE DATABASE app_test"]);
  // The grants from deploy/roles.sql, for this database.
  await run("app_test", [
    "GRANT CONNECT, CREATE ON DATABASE app_test TO app_migrator",
    "REVOKE ALL ON SCHEMA public FROM PUBLIC",
    "GRANT USAGE, CREATE ON SCHEMA public TO app_migrator",
    "GRANT USAGE ON SCHEMA public TO app_user",
  ]);
  const root = new URL("../../", import.meta.url).pathname;
  const env = { ...process.env, MIGRATION_DATABASE_URL: url("app_migrator", APP_MIGRATOR_PASSWORD, "app_test") };
  execFileSync("node", ["apps/web/cli/migrate.ts"], { cwd: root, env, stdio: "pipe" });
  execFileSync("node", ["apps/web/cli/create-bucket.ts"], { cwd: root, env, stdio: "pipe" });
  Object.assign(process.env, {
    DATABASE_URL: url("app_user", APP_USER_PASSWORD, "app_test"),
    APP_ENV: "test",
    MOBILE_SIGN_IN_ENABLED: "true",
    FACEBOOK_CLIENT_ID: "test-app",
    FACEBOOK_CLIENT_SECRET: "test-secret",
    RATE_REQUESTS_PER_MINUTE: "100000",
    RATE_SIGN_UP_PER_IP_HOUR: "5",
  });
}
