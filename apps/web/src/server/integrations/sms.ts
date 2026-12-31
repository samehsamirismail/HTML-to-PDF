import "server-only";
import { addToCounter } from "../data/limits.ts";
import { env } from "../env.ts";
import { AppError } from "../errors.ts";
import { log } from "../log.ts";
import { sendEmail } from "./email.ts";

export const SMS_COUNTER = "sms:day:86400";

/**
 * AUTH-04. No provider is connected, because decision D-2 is open. Outside
 * production the text goes to the mail catcher. env.ts refuses to start
 * production with mobile sign-in on. To connect a provider, call its API here.
 */
export async function sendSms(to: string, text: string): Promise<void> {
  const { count } = await addToCounter(SMS_COUNTER, 86_400);
  if (count > env().SMS_DAILY_CAP) {
    log("warn", "sms_cap_reached");
    throw new AppError("SERVICE_UNAVAILABLE");
  }
  if (env().APP_ENV === "production") throw new AppError("SERVICE_UNAVAILABLE");
  await sendEmail(`${to.replace("+", "")}@sms.example`, "Text message", text);
}
