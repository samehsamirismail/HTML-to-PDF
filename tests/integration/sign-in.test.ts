import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import * as accountRoute from "@/app/api/account/route.ts";
import * as methodRoute from "@/app/api/account/methods/[type]/route.ts";
import * as methodsRoute from "@/app/api/account/methods/route.ts";
import * as passwordRoute from "@/app/api/account/password/route.ts";
import * as sessionsRoute from "@/app/api/account/sessions/route.ts";
import * as auth from "@/app/api/auth/[...path]/route.ts";
import * as quotaRoute from "@/app/api/quota/route.ts";
import { db } from "@/server/db/client.ts";
import { account, oneTimeCode, rateLimit, session, user } from "@/server/db/schema.ts";
import { sha256 } from "@/server/auth/crypto.ts";
import { Client, codeTo, mailTo, newAdmin, newEmail, newPhone, outside, PASSWORD, signedUp, totp, wrongCode } from "../support/api.ts";

const isIn = async (client: Client) => (await client.call(quotaRoute.GET, "GET", "/api/quota")).status === 200;
const userBy = async (email: string) => (await db().select().from(user).where(eq(user.email, email)))[0];
const allowNewCode = () => db().update(oneTimeCode).set({ createdAt: new Date(Date.now() - 120_000) });

beforeEach(() => {
  outside.mockReset();
  outside.mockImplementation(async () => new Response("", { status: 200 }));
});

describe("email", () => {
  it("AUTH-01 AUTH-02 signs up, confirms the code and signs in again", async () => {
    const email = newEmail();
    const client = new Client();
    expect((await client.auth("sign-up", { email: email.toUpperCase(), password: PASSWORD })).body).toEqual({ next: "verify" });
    expect(await isIn(client)).toBe(false);
    const code = await codeTo(email);
    expect((await client.auth("verify-email", { email, code })).body).toEqual({ next: "signed-in" });
    expect(await isIn(client)).toBe(true);
    const other = new Client();
    expect((await other.auth("sign-in", { email, password: PASSWORD })).body).toEqual({ next: "signed-in" });
    expect(await isIn(other)).toBe(true);
  });

  it("AUTH-06 a code works once", async () => {
    const email = newEmail();
    const client = new Client();
    await client.auth("sign-up", { email, password: PASSWORD });
    const code = await codeTo(email);
    await client.auth("verify-email", { email, code });
    expect((await client.auth("verify-email", { email, code })).body.error.code).toBe("CODE_EXPIRED");
  });

  it("AUTH-06 a code locks after 5 wrong attempts, even for the right code", async () => {
    const email = newEmail();
    const client = new Client();
    await client.auth("sign-up", { email, password: PASSWORD });
    const code = await codeTo(email);
    const left = [];
    for (let i = 0; i < 4; i++) left.push((await client.auth("verify-email", { email, code: wrongCode(code) })).body.error.attemptsLeft);
    expect(left).toEqual([4, 3, 2, 1]);
    const fifth = await client.auth("verify-email", { email, code: wrongCode(code) });
    expect(fifth.body.error.code).toBe("CODE_LOCKED");
    expect(fifth.body.error.retryAt).toBeTruthy();
    expect((await client.auth("verify-email", { email, code })).body.error.code).toBe("CODE_LOCKED");
  });

  it("AUTH-06 an expired code fails and a new code cancels the old one", async () => {
    const email = newEmail();
    const client = new Client();
    await client.auth("sign-up", { email, password: PASSWORD });
    const first = await codeTo(email);
    await db().update(oneTimeCode).set({ expiresAt: new Date(Date.now() - 1000) });
    expect((await client.auth("verify-email", { email, code: first })).body.error.code).toBe("CODE_EXPIRED");
    await allowNewCode();
    expect((await client.auth("code", { purpose: "verify-email", destination: email })).status).toBe(200);
    const second = await codeTo(email, 2);
    if (first !== second) expect((await client.auth("verify-email", { email, code: first })).body.error.code).toBe("CODE_WRONG");
    expect((await client.auth("verify-email", { email, code: second })).status).toBe(200);
  });

  it("INT-08 AUTH-08 refuses short, common and leaked passwords and accepts any script", async () => {
    const attempt = async (password: string) => (await new Client().auth("sign-up", { email: newEmail(), password })).body.error?.fields?.password;
    expect(await attempt("too short 14ch")).toBe("TOO_SHORT");
    expect(await attempt("passwordpassword")).toBe("COMMON");
    expect(await attempt("abcabcabcabcabcabc")).toBe("COMMON");
    expect(await attempt("x".repeat(129))).toBe("TOO_LONG");
    outside.mockImplementationOnce(async (url) => {
      expect(url).toMatch(/\/range\/[0-9A-F]{5}$/); // INT-08: never more than 5 characters.
      return new Response("49F1F4C2A93C1D9D11D1E9D7C0AF5C0E0F5:12\r\n" + sha1Rest(PASSWORD) + ":3");
    });
    expect(await attempt(PASSWORD)).toBe("COMMON");
    expect(await attempt("سبعة فوانيس هادئة عند النهر")).toBeUndefined();
  });

  it("AUTH-09 answers the same for new, taken and unknown addresses", async () => {
    const taken = (await signedUp()).email;
    const fresh = newEmail();
    const replies = [];
    for (const email of [taken, fresh]) {
      const client = new Client();
      await allowNewCode();
      const signUp = await client.auth("sign-up", { email, password: PASSWORD });
      const wrong = await client.auth("verify-email", { email, code: "000000" });
      replies.push([signUp.status, signUp.body, client.cookies.size, wrong.body.error.code, wrong.body.error.attemptsLeft]);
    }
    expect(replies[0]).toEqual(replies[1]);
    expect((await mailTo(taken, 2)).some((mail) => mail.subject === "You already have an account")).toBe(true);

    const signIns = await Promise.all([taken, newEmail()].map((email) => new Client().auth("sign-in", { email, password: "not the password at all" })));
    expect(signIns[0]!.body.error.code).toBe("WRONG_DETAILS");
    expect(signIns[1]!.body.error.code).toBe("WRONG_DETAILS");
    await allowNewCode();
    const resets = await Promise.all([taken, newEmail()].map((email) => new Client().auth("code", { purpose: "reset-password", destination: email })));
    expect(resets[0]!.body).toEqual(resets[1]!.body);
  });

  it("AUTH-09 a stranger cannot get someone else to verify their account", async () => {
    const email = newEmail();
    const attacker = new Client();
    await attacker.auth("sign-up", { email, password: "the attacker chose this one" });
    const code = await codeTo(email);
    // The owner of the address types the code they received, in their own browser.
    expect((await new Client().auth("verify-email", { email, code })).status).toBe(400);
    expect((await userBy(email))?.emailVerified).toBe(false);
  });

  it("AUTH-07 a reset ends all sessions", async () => {
    const client = await signedUp();
    await allowNewCode();
    const other = new Client();
    await other.auth("code", { purpose: "reset-password", destination: client.email });
    const code = await codeTo(client.email, 2);
    const password = "a different quiet lantern now";
    expect((await other.auth("reset-password", { email: client.email, code, password })).status).toBe(200);
    expect(await isIn(client)).toBe(false);
    expect((await other.auth("sign-in", { email: client.email, password: PASSWORD })).status).toBe(400);
    expect((await other.auth("sign-in", { email: client.email, password })).status).toBe(200);
  });

  it("changes the password and signs out other devices", async () => {
    const client = await signedUp();
    const other = new Client();
    await other.auth("sign-in", { email: client.email, password: PASSWORD });
    const change = (current: string) =>
      client.call(passwordRoute.POST, "POST", "/api/account/password", { body: { current, password: "a different quiet lantern now" } });
    expect((await change("wrong")).body.error.fields).toEqual({ current: "WRONG" });
    expect((await change(PASSWORD)).status).toBe(204);
    expect(await isIn(client)).toBe(true);
    expect(await isIn(other)).toBe(false);
  });
});

describe("sessions", () => {
  it("SEC-15 stores passwords, codes and session tokens only as hashes", async () => {
    const client = await signedUp();
    const owner = (await userBy(client.email))!;
    const [login] = await db().select().from(account).where(eq(account.userId, owner.id));
    expect(login!.password).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    const cookie = decodeURIComponent([...client.cookies].find(([name]) => name.includes("session_token"))![1]);
    const token = cookie.split(".")[0]!;
    const [row] = await db().select().from(session).where(eq(session.userId, owner.id));
    expect(row!.token).toBe(sha256(token));
    // A stolen hash is not a working cookie.
    const thief = new Client();
    for (const [name, value] of client.cookies) thief.cookies.set(name, value.replace(token, row!.token));
    expect(await isIn(thief)).toBe(false);
  });

  it("SEC-04 session cookies are HttpOnly and SameSite, and change at every sign-in", async () => {
    const client = await signedUp();
    const before = [...client.cookies.values()].join();
    const again = await client.auth("sign-in", { email: client.email, password: PASSWORD });
    const header = again.response.headers.getSetCookie().find((cookie) => cookie.includes("session_token"))!;
    expect(header).toMatch(/HttpOnly/i);
    expect(header).toMatch(/SameSite=Lax/i);
    expect([...client.cookies.values()].join()).not.toBe(before);
  });

  it("AUTH-11 ends after 14 days without use, and signs out of all devices", async () => {
    const client = await signedUp();
    const owner = (await userBy(client.email))!;
    await db().update(session).set({ lastUsedAt: new Date(Date.now() - 15 * 86_400_000) }).where(eq(session.userId, owner.id));
    expect(await isIn(client)).toBe(false);
    const [one, two] = [new Client(), new Client()];
    for (const device of [one, two]) await device.auth("sign-in", { email: client.email, password: PASSWORD });
    expect((await one.call(sessionsRoute.GET, "GET", "/api/account/sessions")).body[0].device).toBe("Chrome on Windows");
    await one.auth("sign-out");
    expect([await isIn(one), await isIn(two)]).toEqual([false, true]);
    expect((await two.call(sessionsRoute.DELETE, "DELETE", "/api/account/sessions")).status).toBe(204);
    expect(await isIn(two)).toBe(false);
  });

  it("AUTH-11 ends after 30 days in any case", async () => {
    const client = await signedUp();
    const owner = (await userBy(client.email))!;
    const [row] = await db().select().from(session).where(eq(session.userId, owner.id));
    expect(row!.expiresAt.getTime() - row!.createdAt.getTime()).toBeLessThanOrEqual(30 * 86_400_000 + 1000);
    await db().update(session).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(session.userId, owner.id));
    expect(await isIn(client)).toBe(false);
  });

  it("US-14 a suspended user is signed out and cannot sign in", async () => {
    const client = await signedUp();
    await db().update(user).set({ status: "suspended" }).where(eq(user.email, client.email));
    expect(await isIn(client)).toBe(false);
    expect((await client.auth("sign-in", { email: client.email, password: PASSWORD })).body.error.code).toBe("WRONG_DETAILS");
  });
});

describe("mobile", () => {
  it("DAT-03 AUTH-04 signs up and in with a code, for Saudi numbers only", async () => {
    const phone = newPhone();
    const client = new Client();
    expect((await client.auth("code", { purpose: "mobile-sign-in", destination: "+447700900123" })).status).toBe(422);
    await client.auth("code", { purpose: "mobile-sign-in", destination: phone });
    const code = await codeTo(phone);
    expect((await client.auth("mobile", { phoneNumber: phone, code: wrongCode(code) })).body.error.code).toBe("CODE_WRONG");
    expect((await client.auth("mobile", { phoneNumber: phone, code })).status).toBe(200);
    expect(await isIn(client)).toBe(true);
    const account = (await client.call(methodsRoute.POST, "POST", "/api/account/methods", { body: { type: "mobile", destination: newPhone() } })).body;
    expect(account.error.code).toBe("STATE_CHANGED"); // One number per account.
    await allowNewCode();
    const again = new Client();
    await again.auth("code", { purpose: "mobile-sign-in", destination: phone });
    await again.auth("mobile", { phoneNumber: phone, code: await codeTo(phone, 2) });
    expect((await db().select().from(user).where(eq(user.phoneNumber, phone))).length).toBe(1); // DAT-03
  });
});

describe("sign-in methods", () => {
  it("AUTH-10 AUTH-12 adds a mobile number, and never removes the last method", async () => {
    const client = await signedUp();
    const phone = newPhone();
    const remove = (type: string) => client.call(methodRoute.DELETE, "DELETE", `/api/account/methods/${type}`, { params: { type } });
    expect((await remove("email")).body.error.code).toBe("LAST_METHOD");
    await client.call(methodsRoute.POST, "POST", "/api/account/methods", { body: { type: "mobile", destination: phone } });
    const body = { type: "mobile", destination: phone, code: await codeTo(phone) };
    expect((await client.call(methodsRoute.PUT, "PUT", "/api/account/methods", { body })).status).toBe(204);
    expect((await remove("email")).status).toBe(204);
    expect((await remove("mobile")).body.error.code).toBe("LAST_METHOD");
    expect((await new Client().auth("sign-in", { email: client.email, password: PASSWORD })).status).toBe(400);
  });

  it("AUTH-10 adds an email address, but not one that belongs to someone else", async () => {
    const taken = (await signedUp()).email;
    const phone = newPhone();
    const client = new Client();
    await client.auth("code", { purpose: "mobile-sign-in", destination: phone });
    await client.auth("mobile", { phoneNumber: phone, code: await codeTo(phone) });
    const start = (destination: string) => client.call(methodsRoute.POST, "POST", "/api/account/methods", { body: { type: "email", destination } });
    const before = (await mailTo(taken)).length;
    expect((await start(taken)).status).toBe(204); // Same answer, but no code goes out.
    expect((await mailTo(taken)).length).toBe(before);
    const email = newEmail();
    await start(email);
    const body = { type: "email", destination: email, code: await codeTo(email), password: PASSWORD };
    expect((await client.call(methodsRoute.PUT, "PUT", "/api/account/methods", { body })).status).toBe(204);
    expect((await new Client().auth("sign-in", { email, password: PASSWORD })).status).toBe(200);
  });

  it("AUTH-12 deleting an account needs a recent sign-in and removes everything", async () => {
    const client = await signedUp();
    const owner = (await userBy(client.email))!;
    const remove = () => client.call(accountRoute.DELETE, "DELETE", "/api/account");
    await db().update(session).set({ createdAt: new Date(Date.now() - 6 * 60_000) }).where(eq(session.userId, owner.id));
    expect((await remove()).body.error.code).toBe("SIGN_IN_AGAIN");
    await client.auth("sign-in", { email: client.email, password: PASSWORD });
    expect((await remove()).status).toBe(204);
    expect(await userBy(client.email)).toBeUndefined();
    expect(await isIn(client)).toBe(false);
  });
});

describe("Facebook", () => {
  const facebook = (profile: { id: string; name: string; email?: string }) =>
    outside.mockImplementation(async (url) => {
      if (url.includes("access_token") && url.includes("oauth")) return Response.json({ access_token: "secret-token", token_type: "bearer" });
      if (url.includes("debug_token")) return Response.json({ data: { is_valid: true, app_id: "test-app", user_id: profile.id } });
      if (url.includes("/me")) return Response.json({ ...profile, picture: { data: { url: "https://example.com/p.jpg" } } });
      return new Response("", { status: 404 });
    });
  const visit = async (client: Client, next: string, query = "") => {
    const start = await client.auth("facebook", { next });
    const address = new URL(start.body.url);
    const state = query.includes("state=") ? "" : `&state=${address.searchParams.get("state")}`;
    const back = await client.call(auth.GET, "GET", `/api/auth/callback/facebook?${query || "code=abc"}${state}`);
    return { address, location: back.response.headers.get("location") ?? "" };
  };

  it("US-03 AUTH-03 DAT-05 creates an account without an email and keeps no tokens", async () => {
    const id = crypto.randomUUID();
    facebook({ id, name: "Mona" });
    const client = new Client();
    const { address, location } = await visit(client, "/convert");
    expect(address.searchParams.get("scope")?.split(/[ ,]/).sort()).toEqual(["email", "public_profile"]);
    expect(location).toMatch(/\/convert$/);
    expect(await isIn(client)).toBe(true);
    const [row] = await db().select().from(account).where(eq(account.accountId, id));
    expect([row!.accessToken, row!.refreshToken, row!.idToken]).toEqual([null, null, null]);
    // A second visit opens the same account.
    const again = new Client();
    await visit(again, "/convert");
    expect((await db().select().from(account).where(eq(account.accountId, id))).length).toBe(1);
    expect(await isIn(again)).toBe(true);
  });

  it("AUTH-10 never joins an existing account, but lets its owner add Facebook", async () => {
    const owner = await signedUp();
    const id = crypto.randomUUID();
    facebook({ id, name: "Mona", email: owner.email });
    const stranger = new Client();
    expect((await visit(stranger, "/convert")).location).toMatch(/\/sign-in\?error=account_not_linked/);
    expect(await isIn(stranger)).toBe(false);
    expect((await visit(owner, "/settings")).location).toMatch(/\/settings\?added=facebook$/);
    const visitor = new Client();
    await visit(visitor, "/convert");
    expect(await isIn(visitor)).toBe(true);
  });

  it("SEC-04 refuses a wrong state and reports a cancelled sign-in", async () => {
    facebook({ id: crypto.randomUUID(), name: "Mona" });
    const forged = new Client();
    expect((await visit(forged, "/convert", "code=abc&state=forged")).location).toMatch(/error=/);
    expect(await isIn(forged)).toBe(false);
    expect((await visit(new Client(), "/convert", "error=access_denied")).location).toMatch(/\/sign-in\?error=access_denied/);
  });

  it("SEC-04 follows only paths inside the app", async () => {
    facebook({ id: crypto.randomUUID(), name: "Mona" });
    for (const next of ["https://evil.example/", "//evil.example", "/\\evil.example"]) {
      expect((await visit(new Client(), next)).location).toMatch(/\/convert$/);
    }
  });
});

describe("admin", () => {
  it("SEC-03 asks for a second factor and ignores a request to trust the device", async () => {
    const admin = await newAdmin();
    expect((await admin.auth("sign-in", { email: admin.email, password: PASSWORD })).body).toEqual({ next: "second-factor" });
    expect(await isIn(admin)).toBe(false);
    expect((await admin.auth("second-factor", { code: "000000" })).body.error.code).toBe("CODE_WRONG");
    expect((await admin.auth("second-factor", { code: await totp(), trustDevice: true })).status).toBe(422);
    expect((await admin.auth("second-factor", { code: await totp() })).status).toBe(200);
    expect(await isIn(admin)).toBe(true);
    expect((await admin.auth("facebook", { next: "/settings" })).status).toBe(404);
  });
});

describe("limits", () => {
  it("SEC-08 stops guessing a password after 5 failures, without locking the account for good", async () => {
    const { email } = await signedUp();
    const guess = (password: string) => new Client().auth("sign-in", { email, password });
    for (let i = 0; i < 5; i++) expect((await guess("not the password")).status).toBe(400);
    const sixth = await guess(PASSWORD);
    expect(sixth.status).toBe(429);
    expect(Number(sixth.response.headers.get("retry-after"))).toBeGreaterThan(0);
    await db().delete(rateLimit);
    expect((await guess(PASSWORD)).status).toBe(200);
  });

  it("SEC-08 limits sign-ups per IP address and codes per destination", async () => {
    const client = new Client();
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await client.auth("sign-up", { email: newEmail(), password: PASSWORD })).status);
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
    const destination = newEmail();
    const ask = () => new Client().auth("code", { purpose: "reset-password", destination });
    expect((await ask()).status).toBe(200);
    expect((await ask()).body.error.code).toBe("RATE_LIMITED"); // One every 60 seconds.
    for (let i = 0; i < 4; i++) {
      await allowNewCode();
      expect((await ask()).status).toBe(200);
    }
    await allowNewCode();
    expect((await ask()).status).toBe(429); // Five an hour.
  });
});

function sha1Rest(text: string): string {
  return createHash("sha1").update(text).digest("hex").toUpperCase().slice(5);
}
