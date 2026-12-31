import http from "node:http";
import net, { type AddressInfo } from "node:net";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createProxy } from "../../apps/egress/src/proxy.ts";
import { createRelay } from "../../apps/egress/src/relay.ts";
import { resolvePublic, type Rules } from "../../apps/egress/src/rules.ts";

const rules: Rules = { deniedHosts: new Set(["app.example", "93.184.215.14"]), privateTestHosts: new Set() };
const answers = (...addresses: string[]) => (async () => addresses.map((address) => ({ address, family: address.includes(":") ? 6 : 4 }))) as never;

test.for([
  "127.0.0.1", "2130706433", "0x7f000001", "0177.0.0.1", "127.1", "0.0.0.0", "10.1.2.3", "172.16.0.1", "192.168.0.1", "100.64.0.1",
  "169.254.169.254", "224.0.0.1", "255.255.255.255", "::1", "::ffff:10.0.0.1", "fd00::1", "fe80::1", "64:ff9b::a00:1",
])("SEC-18: the address %s is refused", async (address) => {
  const host = address.includes(":") ? `[${address}]` : address;
  await expect(resolvePublic(host.replace(/^\[|\]$/g, ""), 443, rules)).rejects.toThrow();
  await expect(resolvePublic("name.example", 443, rules, answers(address.includes(":") ? address : "10.0.0.1"))).rejects.toThrow("address range");
});

test("SEC-18: names are refused when any address is private, denied or uses another port", async () => {
  await expect(resolvePublic("mixed.example", 443, rules, answers("8.8.8.8", "10.0.0.1"))).rejects.toThrow("address range");
  await expect(resolvePublic("app.example", 443, rules, answers("8.8.8.8"))).rejects.toThrow("denied host");
  await expect(resolvePublic("APP.example.", 443, rules, answers("8.8.8.8"))).rejects.toThrow("denied host");
  await expect(resolvePublic("other.example", 443, rules, answers("93.184.215.14"))).rejects.toThrow("denied address");
  await expect(resolvePublic("fine.example", 22, rules, answers("8.8.8.8"))).rejects.toThrow("port");
  await expect(resolvePublic("fine.example", 443, rules, answers("2001:4860:4860::8888", "8.8.8.8"))).resolves.toBe("8.8.8.8");
});

const servers: http.Server[] = [];
let proxyPort = 0;
let relayPort = 0;
const listen = (server: http.Server) =>
  new Promise<number>((resolve) => {
    servers.push(server);
    server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port));
  });
beforeAll(async () => {
  const app = await listen(http.createServer((request, response) => response.end(`app ${request.url}`)));
  proxyPort = await listen(createProxy(rules));
  relayPort = await listen(createRelay(`http://127.0.0.1:${app}`));
});
afterAll(() => servers.forEach((server) => (server.closeAllConnections(), server.close())));

const raw = (port: number, text: string) =>
  new Promise<string>((resolve, reject) => {
    const socket = net.connect(port, "127.0.0.1", () => socket.write(text));
    socket.once("data", (data) => (resolve(data.toString()), socket.destroy()));
    socket.on("error", reject);
  });

test("SEC-18: tunnels, which also carry WebSockets, are refused to private addresses", async () => {
  for (const target of ["10.0.0.1:443", "169.254.169.254:80", "[::1]:443", "localhost:443"]) {
    expect(await raw(proxyPort, `CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n\r\n`)).toMatch(/^HTTP\/1\.1 403[^]*x-egress-reason: refused/);
  }
  expect(await raw(proxyPort, "GET http://192.168.1.1/ HTTP/1.1\r\nHost: 192.168.1.1\r\n\r\n")).toMatch(/^HTTP\/1\.1 403/);
  expect(await raw(proxyPort, "GET ftp://192.168.1.1/ HTTP/1.1\r\nHost: x\r\n\r\n")).toMatch(/^HTTP\/1\.1 400/);
});

test("the relay reaches the converter routes only", async () => {
  const get = async (path: string) => raw(relayPort, `GET ${path} HTTP/1.1\r\nHost: egress\r\n\r\n`);
  expect(await get("/api/internal/claim")).toContain("app /api/internal/claim");
  for (const path of ["/api/admin/users", "/", "/api/internal/../admin/users", "/api/internal/%2e%2e/admin/users"]) {
    expect(await get(path)).not.toContain("app /api/admin");
    expect(await get(path)).toMatch(/^HTTP\/1\.1 4/);
  }
});
