import { defineConfig } from "vitest/config";

const path = (relative: string) => new URL(relative, import.meta.url).pathname;

export default defineConfig({
  envDir: false,
  resolve: {
    alias: [
      { find: /^@\//, replacement: path("./apps/web/src/") },
      // Next.js supplies this marker module. Tests run on the server side only.
      { find: "server-only", replacement: path("./tests/support/empty.ts") },
    ],
  },
  test: {
    silent: "passed-only",
    projects: [
      { extends: true, test: { name: "unit", include: ["tests/unit/**/*.test.ts"] } },
      // Needs Chromium with its sandbox, so it does not run as root.
      { extends: true, test: { name: "converter", include: ["tests/converter/**/*.test.ts"], testTimeout: 90_000, hookTimeout: 60_000 } },
      {
        extends: true,
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts", "tests/security/**/*.test.ts"],
          globalSetup: "tests/support/database.ts",
          // One database, so files run one after another.
          fileParallelism: false,
          testTimeout: 20_000,
        },
      },
    ],
  },
});
