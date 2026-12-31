import "server-only";
import { keyedHash, newCode, sameText } from "../auth/crypto.ts";
import { countAttempt, findCode, markCodeUsed, replaceCode } from "../data/codes.ts";
import { env } from "../env.ts";
import { AppError } from "../errors.ts";
import { sendEmail } from "../integrations/email.ts";
import { sendSms } from "../integrations/sms.ts";
import { contactKey, DAY, HOUR, takeToken } from "./limits.ts";

export type CodePurpose = "verify-email" | "reset-password" | "mobile-sign-in" | "add-email" | "add-mobile";

const LIFETIME_MS = 5 * 60_000;
const MAX_ATTEMPTS = 5;

const SUBJECTS: Partial<Record<CodePurpose, string>> = {
  "reset-password": "Your password reset code",
};

/**
 * AUTH-06. `deliver` is false when the destination has no matching account. The
 * code is still recorded and every limit still applies, so the caller sees the
 * same behavior either way (AUTH-09).
 */
export async function sendCode(purpose: CodePurpose, destination: string, ip: string, deliver: boolean): Promise<void> {
  const settings = env();
  const target = keyedHash("destination", destination);
  const previous = await findCode(purpose, target);
  if (previous) {
    const next = new Date(previous.createdAt.getTime() + settings.RATE_CODE_GAP_SECONDS * 1000);
    if (next > new Date()) throw new AppError("RATE_LIMITED", { retryAt: next });
  }
  await takeToken(`code:ip:${ip}`, settings.RATE_CODE_PER_IP_HOUR, HOUR);
  await takeToken(`code:to:${contactKey(destination)}`, settings.RATE_CODE_PER_HOUR, HOUR);
  await takeToken(`code:to:${contactKey(destination)}`, settings.RATE_CODE_PER_DAY, DAY);

  const code = newCode();
  await replaceCode({
    purpose,
    destinationHash: target,
    codeHash: keyedHash("code", purpose, destination, code),
    expiresAt: new Date(Date.now() + LIFETIME_MS),
  });
  if (!deliver) return;
  const text = `${code} is your ${settings.APP_NAME} code. It works for 5 minutes. If you didn't ask for it, ignore this message.`;
  if (destination.startsWith("+")) await sendSms(destination, text);
  else await sendEmail(destination, SUBJECTS[purpose] ?? "Your code", text);
}

/** Uses up a code, or throws what the person can do next. */
export async function redeemCode(purpose: CodePurpose, destination: string, code: string): Promise<void> {
  const target = keyedHash("destination", destination);
  const row = await countAttempt(purpose, target, MAX_ATTEMPTS);
  if (!row) {
    const old = await findCode(purpose, target);
    if (old && !old.usedAt && old.attempts >= MAX_ATTEMPTS) throw locked(old.createdAt);
    throw new AppError("CODE_EXPIRED");
  }
  if (!sameText(row.codeHash, keyedHash("code", purpose, destination, code))) {
    if (row.attempts >= MAX_ATTEMPTS) throw locked(row.createdAt);
    throw new AppError("CODE_WRONG", { attemptsLeft: MAX_ATTEMPTS - row.attempts });
  }
  if (!(await markCodeUsed(purpose, target))) throw new AppError("CODE_EXPIRED");
}

function locked(sentAt: Date): AppError {
  const next = sentAt.getTime() + env().RATE_CODE_GAP_SECONDS * 1000;
  return new AppError("CODE_LOCKED", { retryAt: new Date(Math.max(next, Date.now())) });
}
