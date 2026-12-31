import http from "node:http";
import net from "node:net";
import type { Duplex } from "node:stream";
import { Refused, resolvePublic, type Rules } from "./rules.ts";

const IDLE_MS = 60_000;
const CONNECT_MS = 15_000;
const HOP_HEADERS = ["proxy-connection", "proxy-authorization", "connection", "keep-alive", "te", "trailer", "upgrade"];

/** Tells our own converter why a request failed. A page can only confuse its own job with it. */
export const REASON_HEADER = "x-egress-reason";

/** Forward proxy for the browser: the converter's only way to the internet (architecture 5.2). */
export function createProxy(rules: Rules): http.Server {
  const server = http.createServer(async (request, response) => {
    const fail = (status: number, reason: string) => {
      if (response.headersSent) return void response.destroy();
      response.writeHead(status, { [REASON_HEADER]: reason, "content-length": 0 }).end();
    };
    try {
      const url = URL.parse(request.url ?? "");
      if (url?.protocol !== "http:") return fail(400, "bad-request");
      const port = Number(url.port || 80);
      const address = await resolvePublic(url.hostname.replace(/^\[|\]$/g, ""), port, rules);
      const headers = { ...request.headers, host: url.host };
      for (const name of HOP_HEADERS) delete headers[name as keyof typeof headers];
      const upstream = http.request(
        { host: address, port, method: request.method, path: url.pathname + url.search, headers, timeout: IDLE_MS, agent: false },
        (reply) => {
          const replyHeaders = { ...reply.headers };
          for (const name of [...HOP_HEADERS, REASON_HEADER]) delete replyHeaders[name];
          response.writeHead(reply.statusCode ?? 502, replyHeaders);
          reply.pipe(response);
          reply.on("error", () => response.destroy());
        },
      );
      upstream.on("timeout", () => upstream.destroy(new Error("timeout")));
      upstream.on("error", () => fail(502, "unreachable"));
      response.on("close", () => upstream.destroy());
      request.pipe(upstream);
    } catch (error) {
      fail(error instanceof Refused ? 403 : 502, error instanceof Refused ? "refused" : "unreachable");
    }
  });

  server.on("connect", async (request: http.IncomingMessage, client: Duplex, head: Buffer) => {
    client.on("error", () => client.destroy());
    const fail = (status: string, reason: string) =>
      client.end(`HTTP/1.1 ${status}\r\n${REASON_HEADER}: ${reason}\r\ncontent-length: 0\r\n\r\n`);
    try {
      const target = URL.parse(`http://${request.url}`);
      const port = Number(/:(\d+)$/.exec(request.url ?? "")?.[1]);
      if (!target || !port) return void fail("400 Bad Request", "bad-request");
      const address = await resolvePublic(target.hostname.replace(/^\[|\]$/g, ""), port, rules);
      const upstream = net.connect({ host: address, port, timeout: CONNECT_MS });
      let open = false;
      upstream.on("connect", () => {
        open = true;
        upstream.setTimeout(IDLE_MS);
        client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        upstream.write(head);
        upstream.pipe(client).pipe(upstream);
      });
      upstream.on("timeout", () => upstream.destroy(new Error("timeout")));
      upstream.on("error", () => (open ? client.destroy() : fail("502 Bad Gateway", "unreachable")));
      upstream.on("close", () => open && client.destroy());
      client.on("close", () => upstream.destroy());
    } catch (error) {
      if (error instanceof Refused) fail("403 Forbidden", "refused");
      else fail("502 Bad Gateway", "unreachable");
    }
  });
  return server;
}
