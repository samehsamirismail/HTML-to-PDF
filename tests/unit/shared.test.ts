import { API_ERRORS, isBlockedHost, isPublicIp, normalizeAddress, PAGE_ERRORS, pageKey } from "@app/shared";
import { describe, expect, it } from "vitest";
import text from "../../apps/web/messages/en.json" with { type: "json" };

describe("addresses", () => {
  it("URL-01 tries https when the scheme is left out", () => {
    expect(normalizeAddress(" example.com/a#part ")).toEqual({ ok: true, url: "https://example.com/a", host: "example.com" });
    expect(normalizeAddress("http://EXAMPLE.com:80/")).toEqual({ ok: true, url: "http://example.com/", host: "example.com" });
    expect(normalizeAddress("مثال.السعودية/صفحة")).toMatchObject({ ok: true, host: "xn--mgbh0fb.xn--mgberp4a5d4ar" });
  });

  it("URL-02 refuses user names, other ports and names inside a network", () => {
    for (const address of ["https://me:pw@example.com", "example.com:8080", "http://localhost", "http://printer.local", "http://a.internal./"]) {
      expect([address, normalizeAddress(address)]).toEqual([address, { ok: false, code: "ADDRESS_NOT_ALLOWED" }]);
    }
    for (const address of ["", "two words", "mailto:a@example.com", "file:///etc/passwd", "example", `https://example.com/${"a".repeat(2050)}`]) {
      expect(normalizeAddress(address)).toEqual({ ok: false, code: "INVALID_ADDRESS" });
    }
  });

  it("SEC-18 knows private addresses in every range and notation", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "::1", "::", "fe80::1", "fc00::1", "::ffff:127.0.0.1", "64:ff9b::7f00:1", "2002:7f00:1::", "not an ip"]) {
      expect([ip, isPublicIp(ip)]).toEqual([ip, false]);
    }
    expect(["8.8.8.8", "2606:4700:4700::1111", "::ffff:8.8.8.8"].map(isPublicIp)).toEqual([true, true, true]);
  });

  it("URL-05 a blocked domain covers its subdomains only", () => {
    expect(isBlockedHost("www.example.com", ["example.com"])).toBe(true);
    expect(isBlockedHost("notexample.com", ["example.com"])).toBe(false);
  });

  it("MUL-01 sees one page behind addresses that differ by a slash or a fragment", () => {
    expect(pageKey("https://example.com/a/#b")).toBe(pageKey("https://example.com/a"));
    expect(pageKey("https://example.com/a?x=1")).not.toBe(pageKey("https://example.com/a"));
  });
});

it("US-10 every failure of a page has a message", () => {
  const errors = text.errors as Record<string, string>;
  expect(PAGE_ERRORS.filter((code) => !errors[code])).toEqual([]);
  // The rest of the API's codes use the general message.
  expect(errors.GENERAL).toBeTruthy();
  expect(Object.values(API_ERRORS).every((status) => status >= 400)).toBe(true);
});
