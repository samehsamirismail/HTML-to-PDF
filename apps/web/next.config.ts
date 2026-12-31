import { existsSync } from "node:fs";
import { join } from "node:path";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// "npm run dev" reads the one .env file in the top folder. Production gets real variables.
const envFile = join(import.meta.dirname, "../../.env");
if (process.env.NODE_ENV === "development" && existsSync(envFile)) process.loadEnvFile(envFile);

// The rest of the security headers are set per request in src/proxy.ts. These also cover static files.
const headers = [
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const config: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: join(import.meta.dirname, "../.."),
  transpilePackages: ["@app/shared"],
  serverExternalPackages: ["@node-rs/argon2", "pg", "nodemailer"],
  poweredByHeader: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
  productionBrowserSourceMaps: false,
  headers: async () => [{ source: "/:path*", headers }],
};

export default createNextIntlPlugin("./src/i18n.ts")(config);
