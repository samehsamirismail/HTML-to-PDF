/** Runs once when the server starts: checks the environment, then starts the scheduled tasks. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { env } = await import("./server/env.ts");
  try {
    env();
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }
  const { startMaintenance } = await import("./server/jobs/maintenance.ts");
  startMaintenance();
}
