import { readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";

/** Passes /api/internal calls to the web app's private listener and nothing else. */
export function createRelay(appUrl: string, caFile?: string): http.Server {
  const target = new URL(appUrl);
  const secure = target.protocol === "https:";
  const send = secure ? https.request : http.request;
  // The private listener has its own certificate authority, so trust only that one.
  const trust = secure && caFile ? { ca: readFileSync(caFile) } : {};
  return http.createServer((request, response) => {
    const path = new URL(request.url ?? "/", "http://relay").pathname;
    if (!path.startsWith("/api/internal/")) return void response.writeHead(404).end();
    const upstream = send(
      { ...trust, host: target.hostname, port: target.port || (secure ? 443 : 80), method: request.method, path, headers: { ...request.headers, host: target.host }, timeout: 180_000 },
      (reply) => {
        response.writeHead(reply.statusCode ?? 502, reply.headers);
        reply.pipe(response);
        reply.on("error", () => response.destroy());
      },
    );
    upstream.on("timeout", () => upstream.destroy(new Error("timeout")));
    upstream.on("error", () => (response.headersSent ? response.destroy() : response.writeHead(502).end()));
    response.on("close", () => upstream.destroy());
    request.pipe(upstream);
  });
}
