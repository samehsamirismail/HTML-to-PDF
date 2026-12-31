import { afterEach, describe, expect, it, vi } from "vitest";

process.env.APP_ENV = "test";
const { fileNameFrom } = await import("@/server/services/conversions.ts");
const { log, scrub } = await import("@/server/log.ts");
const { deviceName } = await import("@/server/services/accounts.ts");
const { safeNext } = await import("@/server/services/sign-in.ts");

afterEach(() => vi.unstubAllEnvs());

describe("OUT-11 file names", () => {
  it("keep any script and drop unsafe characters", () => {
    expect(fileNameFrom("كيف تعمل مقاسات الورق", "example.com", "pdf")).toBe("كيف تعمل مقاسات الورق.pdf");
    expect(fileNameFrom('a/b\\c:"d"\r\n<e>|?*', "example.com", "epub")).toBe("a b c d e.epub");
    expect(fileNameFrom("evil\u202efdp.exe", "example.com", "pdf")).toBe("evil fdp.exe.pdf");
    expect(fileNameFrom("..", "example.com", "pdf")).toBe("example.com.pdf");
    expect(fileNameFrom("CON", "example.com", "pdf")).toBe("example.com.pdf");
    expect(fileNameFrom("x".repeat(500), "example.com", "pdf")).toHaveLength(104);
  });
});

describe("SEC-21 INT-07 logs", () => {
  it("never hold contacts, address queries or long random values", () => {
    const line = scrub(`for me@example.com or +966501234567 at https://example.com/reset?token=abc with ${"k".repeat(43)}`);
    expect(line).toBe("for [email] or [number] at https://example.com with [value]");
  });
  it("remove fields with secret names", () => {
    const write = vi.spyOn(console, "log").mockImplementation(() => {});
    log("info", "test", { password: "a", token: "b", code: "c", errorCode: "TOO_SLOW" });
    expect(JSON.parse(write.mock.calls[0]![0] as string)).toMatchObject({ password: "[removed]", token: "[removed]", code: "[removed]", errorCode: "TOO_SLOW" });
    write.mockRestore();
  });
});

it("SEC-02 the app names wrong variables and never their values", async () => {
  vi.resetModules();
  vi.stubEnv("APP_ENV", "production");
  vi.stubEnv("BETTER_AUTH_SECRET", "too-short-value");
  const { env } = await import("@/server/env.ts");
  expect(env).toThrow(/BETTER_AUTH_SECRET/);
  try {
    env();
  } catch (error) {
    expect((error as Error).message).not.toContain("too-short-value");
    expect((error as Error).message).toContain("DATABASE_URL");
  }
});

it("names a device from its browser", () => {
  expect(deviceName("Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) Version/26.0 Mobile Safari/604.1")).toBe("Safari on iPhone");
  expect(deviceName(null)).toBe("");
});

it("SEC-04 only follows paths inside the app after sign-in", () => {
  expect(["/files?search=a", "//evil.example", "/\\evil.example", "https://evil.example", undefined].map(safeNext)).toEqual(["/files?search=a", "/convert", "/convert", "/convert", "/convert"]);
});
