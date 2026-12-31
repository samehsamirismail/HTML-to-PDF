import "server-only";
import { env } from "./env.ts";

type Fields = Record<string, string | number | boolean | null | undefined>;

const SECRET_NAMES = /password|code$|token|cookie|secret|authorization/i;

/** SEC-21: contact details, address queries and long random values never reach a log. */
export function scrub(text: string): string {
  return text
    .replace(/[^\s@"'<>]+@[^\s@"'<>]+/g, "[email]")
    .replace(/(https?:\/\/[^\s/?#"'<>]+)[^\s"'<>]*/gi, "$1")
    .replace(/\+?\d{9,15}\b/g, "[number]")
    .replace(/\b[A-Za-z0-9_-]{40,}\b/g, "[value]");
}

export function log(level: "info" | "warn" | "error", event: string, fields: Fields = {}): void {
  const safe = Object.fromEntries(
    Object.entries(fields).map(([name, value]) => {
      if (SECRET_NAMES.test(name) && name !== "errorCode") return [name, "[removed]"];
      return [name, typeof value === "string" ? scrub(value) : value];
    }),
  );
  console.log(JSON.stringify({ time: new Date().toISOString(), level, event, ...safe }));
}

/** Records an unexpected error and, if set up, sends it to the monitoring service (INT-07). */
export function logError(event: string, error: unknown, fields: Fields = {}): void {
  const known = error instanceof Error ? error : new Error("Unknown error");
  const cause = known.cause instanceof Error ? ` Cause: ${known.cause.message}` : "";
  // A failed query's message repeats its parameters, so keep only the first line.
  const message = scrub((known.message.split("\n")[0] ?? "") + cause);
  const stack = scrub(known.stack?.split("\n").filter((line) => line.trim().startsWith("at ")).join("\n") ?? "");
  log("error", event, { ...fields, message, stack });
  void sendToMonitoring(event, known.name, message, stack);
}

/** Sends one event in the Sentry envelope format. shortcut: no batching, add an SDK if volume grows. */
async function sendToMonitoring(event: string, type: string, message: string, stack: string): Promise<void> {
  const dsn = env().ERROR_MONITORING_DSN;
  if (!dsn) return;
  const url = new URL(dsn);
  const id = crypto.randomUUID().replaceAll("-", "");
  const body = [
    { event_id: id, dsn },
    { type: "event" },
    { event_id: id, timestamp: Date.now() / 1000, platform: "node", environment: env().APP_ENV, transaction: event, extra: { stack }, exception: { values: [{ type, value: message }] } },
  ];
  await fetch(`${url.origin}/api${url.pathname}/envelope/`, {
    method: "POST",
    headers: { "content-type": "application/x-sentry-envelope" },
    body: body.map((line) => JSON.stringify(line)).join("\n"),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => {});
}
