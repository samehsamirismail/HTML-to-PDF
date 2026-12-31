import "server-only";
import { z } from "zod";

const count = (fallback: number) => z.coerce.number().int().positive().default(fallback);
const secret = z.string().min(32);

const schema = z
  .object({
    APP_ENV: z.enum(["local", "test", "production"]),
    APP_ORIGIN: z.url().transform((text) => new URL(text).origin),
    APP_NAME: z.string().min(1).default("HTML-to-PDF"),
    DATABASE_URL: z.string().startsWith("postgres"),
    BETTER_AUTH_SECRET: secret,
    CODE_HASH_KEY: secret,
    CONVERTER_TOKEN: secret,

    FACEBOOK_CLIENT_ID: z.string().optional(),
    FACEBOOK_CLIENT_SECRET: z.string().optional(),
    SMTP_URL: z.string().startsWith("smtp"),
    EMAIL_FROM: z.string().min(3),
    MOBILE_SIGN_IN_ENABLED: z.stringbool().default(false),
    SMS_DAILY_CAP: count(200),

    STORAGE_ENDPOINT: z.url(),
    /** Set only when browsers reach the bucket at another address than the server does. */
    STORAGE_PUBLIC_ENDPOINT: z.url().optional(),
    STORAGE_REGION: z.string().min(1),
    STORAGE_BUCKET: z.string().min(1),
    STORAGE_KEY_ID: z.string().min(1),
    STORAGE_SECRET: z.string().min(1),

    ERROR_MONITORING_DSN: z.url().optional(),
    OWNER_ALERT_EMAIL: z.email(),
    CONTACT_EMAIL: z.email(),
    TERMS_VERSION: z.string().min(1),

    CONVERSIONS_PER_DAY: count(10),
    ACTIVE_CONVERSIONS: count(2),
    MAX_PAGES: count(25),
    MAX_FILE_MB: count(50),
    PAGE_TIMEOUT_SECONDS: count(60),
    JOB_TIMEOUT_SECONDS: count(900),
    FILE_RETENTION_DAYS: count(30),

    RATE_SIGN_IN_PER_ACCOUNT: count(5),
    RATE_SIGN_IN_PER_IP: count(20),
    RATE_SIGN_UP_PER_IP_HOUR: count(5),
    RATE_CODE_GAP_SECONDS: count(60),
    RATE_CODE_PER_HOUR: count(5),
    RATE_CODE_PER_DAY: count(10),
    RATE_CODE_PER_IP_HOUR: count(20),
    RATE_CHECKS_PER_HOUR: count(30),
    RATE_DOWNLOADS_PER_HOUR: count(60),
    RATE_REQUESTS_PER_MINUTE: count(120),
  })
  .superRefine((env, context) => {
    const need = (path: string, message: string) => context.addIssue({ code: "custom", path: [path], message });
    if (Boolean(env.FACEBOOK_CLIENT_ID) !== Boolean(env.FACEBOOK_CLIENT_SECRET)) {
      need("FACEBOOK_CLIENT_SECRET", "set both Facebook values or neither");
    }
    if (env.APP_ENV !== "production") return;
    if (!env.APP_ORIGIN.startsWith("https://")) need("APP_ORIGIN", "must use https in production");
    if (!/[?&]sslmode=(require|verify-ca|verify-full)/.test(env.DATABASE_URL)) {
      need("DATABASE_URL", "must set sslmode in production (SEC-14)");
    }
    if (env.MOBILE_SIGN_IN_ENABLED) {
      need("MOBILE_SIGN_IN_ENABLED", "no SMS provider is connected yet (decision D-2)");
    }
  });

export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/** SEC-02: throws with the names of wrong variables, never their values. */
export function env(): Env {
  if (cached) return cached;
  // Compose files pass unset variables as empty text.
  const given = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== ""));
  const parsed = schema.safeParse(given);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `${issue.path.join(".")} (${issue.code === "custom" ? issue.message : "missing or invalid"})`);
    throw new Error(`Environment check failed: ${problems.join(", ")}`);
  }
  return (cached = parsed.data);
}

export const facebookEnabled = () => Boolean(env().FACEBOOK_CLIENT_ID);
