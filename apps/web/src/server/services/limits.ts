import "server-only";
import { keyedHash } from "../auth/crypto.ts";
import { addToCounter, giveBack } from "../data/limits.ts";
import { env } from "../env.ts";
import { AppError } from "../errors.ts";

export const MINUTE = 60;
export const HOUR = 3600;
export const DAY = 86_400;

/** SEC-08. Throws RATE_LIMITED with the time to wait. Returns a way to undo the count. */
export async function takeToken(key: string, limit: number, windowSeconds: number): Promise<() => Promise<void>> {
  const fullKey = `${key}:${windowSeconds}`;
  const { count, endsAt } = await addToCounter(fullKey, windowSeconds);
  if (count > limit) throw new AppError("RATE_LIMITED", { retryAt: endsAt });
  return () => giveBack(fullKey, endsAt);
}

/** Contact details are hashed before they become part of a key. */
export const contactKey = (contact: string) => keyedHash("limit", contact.toLowerCase()).slice(0, 32);

/** The proxy overwrites this header, so its value can be trusted in production. */
export function clientIp(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}

export const limitRequests = (who: string) => takeToken(`request:${who}`, env().RATE_REQUESTS_PER_MINUTE, MINUTE);
