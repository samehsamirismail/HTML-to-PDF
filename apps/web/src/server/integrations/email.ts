import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../env.ts";
import { AppError } from "../errors.ts";
import { logError } from "../log.ts";

let transport: Transporter | undefined;

export async function sendEmail(to: string, subject: string, text: string): Promise<void> {
  // Accounts without an email carry a placeholder that must never be used (architecture 10.1).
  if (to.endsWith("@placeholder.invalid")) return;
  transport ??= nodemailer.createTransport(env().SMTP_URL, {
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 10_000,
  } as object);
  try {
    await transport.sendMail({ from: { name: env().APP_NAME, address: env().EMAIL_FROM }, to, subject, text });
  } catch (error) {
    logError("email_failed", error);
    throw new AppError("SERVICE_UNAVAILABLE");
  }
}
