import { z } from "zod";
import { createProxy } from "./proxy.ts";
import { createRelay } from "./relay.ts";

const list = z.string().default("").transform((text) => new Set(text.toLowerCase().split(",").map((item) => item.trim()).filter(Boolean)));
const parsed = z
  .object({
    APP_ENV: z.enum(["local", "test", "production"]).default("production"),
    APP_PRIVATE_URL: z.url(),
    APP_PRIVATE_CA_FILE: z.string().optional(),
    DENIED_HOSTS: list,
    PRIVATE_TEST_HOSTS: list,
  })
  .refine((env) => env.APP_ENV !== "production" || env.PRIVATE_TEST_HOSTS.size === 0, { path: ["PRIVATE_TEST_HOSTS"] })
  .refine((env) => env.APP_ENV !== "production" || env.DENIED_HOSTS.size > 0, { path: ["DENIED_HOSTS"] })
  .safeParse(process.env);
if (!parsed.success) {
  console.error(`Missing or invalid: ${parsed.error.issues.map((issue) => issue.path.join(".")).join(", ")}`);
  process.exit(1);
}
const env = parsed.data;

createProxy({ deniedHosts: env.DENIED_HOSTS, privateTestHosts: env.PRIVATE_TEST_HOSTS }).listen(3128);
createRelay(env.APP_PRIVATE_URL, env.APP_PRIVATE_CA_FILE).listen(8081);
process.on("SIGTERM", () => process.exit(0));
