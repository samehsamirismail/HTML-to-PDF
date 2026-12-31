// Applies the SQL files in migrations/ as app_migrator. Run once before a new version starts.
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

const connectionString = process.env.MIGRATION_DATABASE_URL;
if (!connectionString) {
  console.error("Environment check failed: MIGRATION_DATABASE_URL (missing or invalid)");
  process.exit(1);
}
const client = new pg.Client({ connectionString });
await client.connect();
await migrate(drizzle(client), { migrationsFolder: new URL("../migrations", import.meta.url).pathname });
await client.end();
console.log("Migrations applied.");
