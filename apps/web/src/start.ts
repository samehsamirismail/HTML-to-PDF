// Checks the environment, then starts the scheduled tasks.
import { env } from "./server/env.ts";
import { startMaintenance } from "./server/jobs/maintenance.ts";

try {
  env();
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
startMaintenance();
