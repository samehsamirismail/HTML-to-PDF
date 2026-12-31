import { randomInt, randomUUID } from "node:crypto";
import { base32 } from "@better-auth/utils/base32";
import { createOTP } from "@better-auth/utils/otp";
import { symmetricEncrypt } from "better-auth/crypto";
import type { CheckResult } from "@app/shared";
import { vi } from "vitest";
import { hashPassword } from "../../apps/web/src/server/auth/crypto.ts";
import { insertAdmin } from "../../apps/web/src/server/data/operator.ts";
import * as auth from "../../apps/web/src/app/api/auth/[...path]/route.ts";

export { base32 };
export const ORIGIN = process.env.APP_ORIGIN!;
export const PASSWORD = "seven quiet lanterns by the river";
export const newEmail = () => `u${randomUUID().slice(0, 12)}@example.com`;
export const newPhone = () => `+9665${randomInt(10_000_000, 99_999_999)}`;

// Outside services are never called from tests.
const realFetch = globalThis.fetch;
export const outside = vi.fn(async (_url: string, _init?: RequestInit): Promise<Response> => new Response("", { status: 200 }));
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  return /^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(url) ? realFetch(input, init) : outside(url, init);
}) as typeof fetch;

type Handler = (request: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>;
export type Result<T = any> = { status: number; body: T; response: Response };

/** A browser: it keeps cookies and sends the headers a real one would. */
export class Client {
  cookies = new Map<string, string>();
  ip = `203.0.113.${randomInt(1, 255)}, ${randomUUID()}`;
  userAgent = "Mozilla/5.0 (Windows NT 10.0) Chrome/150.0 Safari/537.36";

  async call(handler: Handler, method: string, path: string, options: { body?: unknown; params?: Record<string, string>; headers?: Record<string, string> } = {}): Promise<Result> {
    const headers = new Headers({
      "x-forwarded-for": this.ip.split(", ")[1]!,
      "user-agent": this.userAgent,
      cookie: [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; "),
      ...(method !== "GET" && { origin: ORIGIN }),
      ...(options.body !== undefined && { "content-type": "application/json" }),
      ...options.headers,
    });
    const body = options.body === undefined ? undefined : JSON.stringify(options.body);
    const response = await handler(new Request(`${ORIGIN}${path}`, { method, headers, body }), { params: Promise.resolve(options.params ?? {}) });
    for (const cookie of response.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(cookie)!;
      if (value && !/max-age=0/i.test(cookie)) this.cookies.set(name!, value);
      else this.cookies.delete(name!);
    }
    const text = await response.clone().text();
    return { status: response.status, body: text.startsWith("{") || text.startsWith("[") ? JSON.parse(text) : text, response };
  }

  auth(path: string, body: unknown = {}): Promise<Result> {
    return this.call(auth.POST, "POST", `/api/auth/${path}`, { body });
  }
}

type Mail = { ID: string; Subject: string; To: { Address: string }[] };

/** Waits for the newest message to an address in the mail catcher. */
export async function mailTo(address: string, count = 1): Promise<{ subject: string; text: string }[]> {
  for (let tries = 0; tries < 50; tries++) {
    const found = (await (await realFetch(`http://localhost:8025/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}`)).json()) as { messages: Mail[] };
    if (found.messages.length >= count) {
      return Promise.all(
        found.messages.map(async (message) => {
          const full = (await (await realFetch(`http://localhost:8025/api/v1/message/${message.ID}`)).json()) as { Text: string; Subject: string };
          return { subject: full.Subject, text: full.Text };
        }),
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return [];
}

export async function codeTo(address: string, count = 1): Promise<string> {
  const [newest] = await mailTo(address.startsWith("+") ? `${address.slice(1)}@sms.example` : address, count);
  return /^\d{6}/.exec(newest?.text ?? "")?.[0] ?? "no code";
}

export const wrongCode = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");

export async function signedUp(email = newEmail()): Promise<Client & { email: string }> {
  const client = Object.assign(new Client(), { email });
  await client.auth("sign-up", { email, password: PASSWORD });
  const done = await client.auth("verify-email", { email, code: await codeTo(email) });
  if (done.status !== 200) throw new Error(`Sign-up helper failed: ${JSON.stringify(done.body)}`);
  return client;
}

const ADMIN_SECRET = "test-admin-authenticator-secret-1";
export const totp = () => createOTP(ADMIN_SECRET, { digits: 6, period: 30 }).totp();

export async function newAdmin(): Promise<Client & { email: string }> {
  const email = newEmail();
  const encrypt = (data: string) => symmetricEncrypt({ key: process.env.BETTER_AUTH_SECRET!, data });
  await insertAdmin({ email, passwordHash: await hashPassword(PASSWORD), secret: await encrypt(ADMIN_SECRET), backupCodes: await encrypt("[]") });
  return Object.assign(new Client(), { email });
}

export async function signedInAdmin() {
  const client = await newAdmin();
  await client.auth("sign-in", { email: client.email, password: PASSWORD });
  const done = await client.auth("second-factor", { code: await totp() });
  if (done.status !== 200) throw new Error(`Admin helper failed: ${JSON.stringify(done.body)}`);
  return client;
}

export const checkResult = (host: string, extra: Partial<CheckResult> = {}): CheckResult => ({
  finalAddress: `https://${host}/`,
  title: "A page",
  lang: "en",
  dir: "ltr",
  links: [],
  ...extra,
});
