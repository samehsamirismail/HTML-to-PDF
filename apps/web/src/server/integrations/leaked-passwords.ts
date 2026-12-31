import "server-only";
import { createHash } from "node:crypto";
import { log } from "../log.ts";

// Passwords shorter than 15 characters are refused earlier, so only long common ones matter here.
const COMMON = [
  "passwordpassword", "password123456789", "123456789123456789", "qwertyuiopasdfgh", "qwertyuiopasdfghjkl",
  "iloveyouiloveyou", "administrator123", "letmeinletmein123", "welcomewelcome123", "correcthorsebatterystaple",
  "correct horse battery staple", "changemechangeme", "thisisapassword", "thisismypassword", "mypasswordispassword",
  "1q2w3e4r5t6y7u8i9o0p", "1qaz2wsx3edc4rfv", "zaq12wsxcde34rfv", "abcdefghijklmnop", "abcdefghijklmnopqrstuvwxyz",
  "football123456789", "superman123456789", "princess123456789", "sunshine123456789", "computer123456789",
];

/** Very long runs, repeats and keyboard rows pass a length rule but are guessed first. */
export function isCommonPassword(password: string): boolean {
  const text = password.toLowerCase();
  if (COMMON.includes(text)) return true;
  if (/^(.{1,5})\1+.{0,4}$/su.test(text)) return true;
  const digits = "01234567890123456789012345678901234567890";
  return digits.includes(text) || [...digits].reverse().join("").includes(text);
}

/** INT-08: only the first 5 characters of a SHA-1 hash leave the server. */
export async function isLeakedPassword(password: string): Promise<boolean> {
  if (isCommonPassword(password)) return true;
  const digest = createHash("sha1").update(password).digest("hex").toUpperCase();
  try {
    const reply = await fetch(`https://api.pwnedpasswords.com/range/${digest.slice(0, 5)}`, {
      headers: { "add-padding": "true" },
      signal: AbortSignal.timeout(5_000),
    });
    if (!reply.ok) throw new Error("bad reply");
    const rows = (await reply.text()).split(/\r?\n/);
    return rows.some((row) => row.startsWith(digest.slice(5)) && !row.endsWith(":0"));
  } catch {
    log("warn", "leaked_password_check_unavailable");
    return false;
  }
}
