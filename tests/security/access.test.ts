import { readdirSync, readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import * as activityRoute from "@/app/api/admin/activity/route.ts";
import * as blockedRoute from "@/app/api/admin/blocked-sites/route.ts";
import * as unblockRoute from "@/app/api/admin/blocked-sites/[id]/route.ts";
import * as adminConversionsRoute from "@/app/api/admin/conversions/route.ts";
import * as overviewRoute from "@/app/api/admin/overview/route.ts";
import * as adminUsersRoute from "@/app/api/admin/users/route.ts";
import * as restoreRoute from "@/app/api/admin/users/[id]/restore/route.ts";
import * as suspendRoute from "@/app/api/admin/users/[id]/suspend/route.ts";
import * as accountRoute from "@/app/api/account/route.ts";
import * as sessionRoute from "@/app/api/account/sessions/[id]/route.ts";
import * as sessionsRoute from "@/app/api/account/sessions/route.ts";
import * as checkRoute from "@/app/api/checks/[id]/route.ts";
import * as checksRoute from "@/app/api/checks/route.ts";
import * as cancelRoute from "@/app/api/conversions/[id]/cancel/route.ts";
import * as conversionRoute from "@/app/api/conversions/[id]/route.ts";
import * as conversionsRoute from "@/app/api/conversions/route.ts";
import * as linkRoute from "@/app/api/files/[id]/link/route.ts";
import * as quotaRoute from "@/app/api/quota/route.ts";
import { db } from "@/server/db/client.ts";
import { activityLog, session, user } from "@/server/db/schema.ts";
import { Client, signedInAdmin, signedUp } from "../support/api.ts";
import { checked, convert, converted } from "../support/jobs.ts";

type Handler = Parameters<Client["call"]>[0];
let anna: Awaited<ReturnType<typeof signedUp>>;
let badr: Awaited<ReturnType<typeof signedUp>>;
let admin: Awaited<ReturnType<typeof signedInAdmin>>;
let annasId: string;
const missing = "00000000-0000-4000-8000-000000000000";

beforeAll(async () => {
  [anna, badr, admin] = [await signedUp(), await signedUp(), await signedInAdmin()];
  annasId = (await db().select().from(user).where(eq(user.email, anna.email)))[0]!.id;
});

describe("SEC-05 DAT-01 each user sees only their own data", () => {
  it("another user's records answer exactly like missing ones", async () => {
    const id = await converted(anna);
    const checkId = await checked(anna);
    const file = (await anna.call(conversionRoute.GET, "GET", "/", { params: { id } })).body.files[0].id;
    const sessionId = (await anna.call(sessionsRoute.GET, "GET", "/")).body[0].id;
    const attempts: [string, Handler, string, string][] = [
      ["read", conversionRoute.GET, "GET", id],
      ["delete", conversionRoute.DELETE, "DELETE", id],
      ["cancel", cancelRoute.POST, "POST", id],
      ["download", linkRoute.POST, "POST", file],
      ["read check", checkRoute.GET, "GET", checkId],
      ["end session", sessionRoute.DELETE, "DELETE", sessionId],
    ];
    for (const [name, handler, method, target] of attempts) {
      const theirs = await badr.call(handler, method, "/", { params: { id: target } });
      const none = await badr.call(handler, method, "/", { params: { id: missing } });
      expect([name, theirs.status, theirs.body.error.code]).toEqual([name, 404, "NOT_FOUND"]);
      expect({ ...theirs.body.error, requestId: "" }).toEqual({ ...none.body.error, requestId: "" });
    }
    expect((await badr.call(conversionsRoute.GET, "GET", "/api/conversions?search=page")).body.items).toEqual([]);
    expect((await convert(badr, { checkId })).status).toBe(404);
    expect((await anna.call(conversionRoute.GET, "GET", "/", { params: { id } })).body.status).toBe("completed");
  });

  it("visitors get nothing, and admins cannot open conversions", async () => {
    const visitor = new Client();
    for (const [handler, method] of [[conversionsRoute.GET, "GET"], [quotaRoute.GET, "GET"], [sessionsRoute.GET, "GET"], [accountRoute.DELETE, "DELETE"]] as [Handler, string][]) {
      expect((await visitor.call(handler, method, "/")).body.error.code).toBe("SIGN_IN_AGAIN");
    }
    expect((await visitor.call(checksRoute.POST, "POST", "/", { body: { address: "https://example.com" } })).status).toBe(401); // D-4
    expect((await admin.call(checksRoute.POST, "POST", "/", { body: { address: "https://example.com" } })).status).toBe(403);
    const id = await converted(anna);
    expect((await admin.call(conversionRoute.GET, "GET", "/", { params: { id } })).status).toBe(404);
  });
});

describe("SEC-03 admin routes", () => {
  const routes: [Handler, string, string][] = [
    [overviewRoute.GET, "GET", "/api/admin/overview"],
    [adminUsersRoute.GET, "GET", "/api/admin/users"],
    [suspendRoute.POST, "POST", `/api/admin/users/${missing}/suspend`],
    [restoreRoute.POST, "POST", `/api/admin/users/${missing}/restore`],
    [adminConversionsRoute.GET, "GET", "/api/admin/conversions"],
    [blockedRoute.GET, "GET", "/api/admin/blocked-sites"],
    [blockedRoute.POST, "POST", "/api/admin/blocked-sites"],
    [unblockRoute.DELETE, "DELETE", `/api/admin/blocked-sites/${missing}`],
    [activityRoute.GET, "GET", "/api/admin/activity"],
  ];

  it("answer not found to visitors and users", async () => {
    for (const [handler, method, path] of routes) {
      for (const who of [new Client(), anna]) {
        expect([path, (await who.call(handler, method, path, { params: { id: missing } })).status]).toEqual([path, 404]);
      }
    }
  });

  it("ADM-01 ADM-02 ADM-03 show numbers and masked contacts, never private content", async () => {
    const overview = (await admin.call(overviewRoute.GET, "GET", "/api/admin/overview?period=7d")).body;
    expect(overview.users).toBeGreaterThanOrEqual(2);
    expect(overview.successRate).toBeGreaterThan(0);
    const users = JSON.stringify((await admin.call(adminUsersRoute.GET, "GET", "/api/admin/users")).body);
    const conversions = (await admin.call(adminConversionsRoute.GET, "GET", "/api/admin/conversions")).body;
    expect(users).not.toContain(anna.email);
    expect(Object.keys(conversions.items[0]).sort()).toEqual(["createdAt", "domain", "errorCode", "id", "seconds", "status", "userId"]);
  });

  it("ADM-02 ADM-05 suspend takes effect at once and is recorded", async () => {
    const other = await signedUp();
    const id = (await db().select().from(user).where(eq(user.email, other.email)))[0]!.id;
    expect((await admin.call(suspendRoute.POST, "POST", "/", { params: { id } })).status).toBe(204);
    expect((await other.call(quotaRoute.GET, "GET", "/")).status).toBe(401);
    expect((await admin.call(restoreRoute.POST, "POST", "/", { params: { id } })).status).toBe(204);
    const actions = (await admin.call(activityRoute.GET, "GET", "/api/admin/activity")).body.items.map((item: { action: string }) => item.action);
    expect(actions.slice(0, 2)).toEqual(["restore_user", "suspend_user"]);
    const adminId = (await db().select().from(user).where(eq(user.email, admin.email)))[0]!.id;
    expect((await admin.call(suspendRoute.POST, "POST", "/", { params: { id: adminId } })).status).toBe(404); // Not themselves.
  });

  it("ADM-04 blocks and unblocks a site with a reason", async () => {
    const add = (body: object) => admin.call(blockedRoute.POST, "POST", "/", { body });
    expect((await add({ domain: "https://www.Spam.example/path", reason: "Spam" })).status).toBe(204);
    expect((await add({ domain: "spam.example", reason: "Again" })).body.error.fields).toEqual({ domain: "TAKEN" });
    expect((await add({ domain: "other.example", reason: "" })).status).toBe(422);
    expect((await anna.call(checksRoute.POST, "POST", "/", { body: { address: "https://a.spam.example/" } })).body.error.code).toBe("ADDRESS_NOT_ALLOWED");
    const site = (await admin.call(blockedRoute.GET, "GET", "/")).body.find((item: { domain: string }) => item.domain === "spam.example");
    expect((await admin.call(unblockRoute.DELETE, "DELETE", "/", { params: { id: site.id } })).status).toBe(204);
  });

  it("ADM-05 SEC-14 the app's database account cannot change the log or the tables", async () => {
    await expect(db().delete(activityLog)).rejects.toThrow();
    await expect(db().update(activityLog).set({ action: "x" })).rejects.toThrow();
    await expect(db().execute("DROP TABLE conversion")).rejects.toThrow();
  });

  it("SEC-03 an admin session ends after 30 minutes without use", async () => {
    const other = await signedInAdmin();
    const id = (await db().select().from(user).where(eq(user.email, other.email)))[0]!.id;
    await db().update(session).set({ lastUsedAt: new Date(Date.now() - 31 * 60_000) }).where(eq(session.userId, id));
    expect((await other.call(overviewRoute.GET, "GET", "/")).status).toBe(404);
  });
});

describe("requests", () => {
  it("SEC-06 SEC-09 refuse another origin, another type, unknown fields and large bodies", async () => {
    const post = (options: Parameters<Client["call"]>[3]) => anna.call(checksRoute.POST, "POST", "/api/checks", options);
    const body = { address: "https://example.com" };
    for (const origin of ["https://evil.example", "null", ""]) expect((await post({ body, headers: { origin } })).body.error.code).toBe("BAD_ORIGIN");
    expect((await post({ body, headers: { "content-type": "text/plain" } })).status).toBe(400);
    expect((await post({ body: { ...body, userId: annasId } })).body.error.code).toBe("VALIDATION_FAILED");
    expect((await post({ body: { address: "a".repeat(70_000) } })).status).toBe(413);
    expect((await post({ body: { address: { $ne: 1 } } })).status).toBe(422);
    const reply = await anna.call(quotaRoute.GET, "GET", "/api/quota");
    expect(reply.response.headers.has("access-control-allow-origin")).toBe(false);
    expect(reply.response.headers.get("cache-control")).toBe("no-store");
  });

  it("SEC-08 limits all other requests per user", async () => {
    const { limitRequests } = await import("@/server/services/limits.ts");
    const { env } = await import("@/server/env.ts");
    const before = env().RATE_REQUESTS_PER_MINUTE;
    env().RATE_REQUESTS_PER_MINUTE = 3;
    const outcomes = await Promise.allSettled(Array.from({ length: 5 }, () => limitRequests("test")));
    env().RATE_REQUESTS_PER_MINUTE = before;
    expect(outcomes.filter((outcome) => outcome.status === "rejected").length).toBeGreaterThanOrEqual(1);
  });

  it("every route file names its access check", () => {
    const root = new URL("../../apps/web/src/app/api/", import.meta.url).pathname;
    const open = ["auth/[...path]/route.ts", "health/route.ts"];
    const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith("route.ts"));
    expect(files.length).toBeGreaterThan(20);
    for (const file of files) {
      const source = readFileSync(root + file, "utf8");
      if (open.includes(file)) continue;
      const guard = file.startsWith("admin/") ? /adminRoute\(/g : file.startsWith("internal/") ? /require(Converter|Job)\(request/g : /(userRoute|verifiedRoute)\(/g;
      const handlers = source.match(/export const (GET|POST|PUT|PATCH|DELETE)/g)?.length;
      expect([file, source.match(guard)?.length]).toEqual([file, handlers]);
    }
  });
});
