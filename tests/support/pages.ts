import { readFile } from "node:fs/promises";
import http from "node:http";
import net, { type AddressInfo } from "node:net";
import path from "node:path";
import { createProxy } from "../../apps/egress/src/proxy.ts";

const folder = new URL("../pages/", import.meta.url).pathname;
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".png": "image/png", ".txt": "text/plain" };

/** Serves tests/pages as http://samples.test through the real egress filter. */
export async function servePages() {
  const seen: { path: string; cookie?: string; at: number; agent?: string }[] = [];
  /** Requests that pages sent to other hosts, with the filter's answer. */
  const elsewhere: { host: string; status: number }[] = [];
  let flaky = 0;
  const site = http.createServer(async (request, response) => {
    const { pathname } = new URL(request.url!, "http://samples.test");
    seen.push({ path: pathname, cookie: request.headers.cookie, at: Date.now(), agent: request.headers["user-agent"] });
    const status = /^\/status\/(\d+)$/.exec(pathname)?.[1];
    const hop = /^\/redirect\/(\d+)$/.exec(pathname)?.[1];
    if (status) return response.writeHead(Number(status), { "content-type": "text/html" }).end("<p>Status</p>");
    if (hop) return response.writeHead(302, { location: hop === "0" ? "/article.html" : `/redirect/${Number(hop) - 1}` }).end();
    if (pathname === "/to-private") return response.writeHead(302, { location: "http://169.254.169.254/latest/" }).end();
    if (pathname === "/slow.html") return; // Never answers.
    if (pathname === "/flaky.html" && ++flaky < 3) return response.writeHead(503).end();
    if (pathname === "/file.pdf") return response.writeHead(200, { "content-type": "application/pdf" }).end("%PDF-1.7");
    if (pathname === "/download") return response.writeHead(200, { "content-type": "application/octet-stream", "content-disposition": "attachment" }).end("x");
    if (pathname === "/cookie.html") {
      response.writeHead(200, { "content-type": "text/html", "set-cookie": "visitor=secret; Path=/" });
      return response.end(`<!doctype html><html lang="en"><title>Cookie</title><article><p>COOKIE-VALUE ${request.headers.cookie ?? "none"}. ${"Some more words to read on this page. ".repeat(10)}</p></article></html>`);
    }
    try {
      const file = path.join(folder, path.normalize(pathname === "/" ? "/index.html" : pathname === "/flaky.html" ? "/article.html" : pathname));
      const body = await readFile(file);
      response.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" }).end(body);
    } catch {
      response.writeHead(404, { "content-type": "text/html" }).end("<p>Not found</p>");
    }
  });
  const listen = (server: http.Server) => new Promise<number>((resolve) => server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port)));
  const sitePort = await listen(site);
  // The filter allows port 80 only, so the test site is reached through a second hop.
  const proxy = createProxy({ deniedHosts: new Set(["app.test"]), privateTestHosts: new Set() });
  const [filter] = proxy.listeners("request") as http.RequestListener[];
  proxy.removeAllListeners("request");
  proxy.on("request", (request, response) => {
    const url = new URL(request.url!);
    if (url.host !== "samples.test") {
      response.on("finish", () => elsewhere.push({ host: url.host, status: response.statusCode }));
      return filter!(request, response);
    }
    const upstream = http.request({ host: "127.0.0.1", port: sitePort, path: url.pathname + url.search, headers: request.headers }, (reply) => {
      response.writeHead(reply.statusCode!, reply.headers);
      reply.pipe(response);
    });
    upstream.on("error", () => response.destroy());
    response.on("close", () => upstream.destroy());
    upstream.end();
  });
  // Images and robots.txt are fetched outside the page, through a tunnel.
  const [tunnel] = proxy.listeners("connect") as ((...args: unknown[]) => void)[];
  proxy.removeAllListeners("connect");
  proxy.on("connect", (request, client, head) => {
    if (request.url !== "samples.test:80") return tunnel!(request, client, head);
    const upstream = net.connect(sitePort, "127.0.0.1", () => {
      client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      upstream.pipe(client).pipe(upstream);
    });
    for (const side of [upstream, client]) side.on("error", () => side.destroy());
  });
  const proxyPort = await listen(proxy);
  return {
    seen,
    elsewhere,
    proxyUrl: `http://127.0.0.1:${proxyPort}`,
    close() {
      for (const server of [site, proxy]) {
        server.closeAllConnections();
        server.close();
      }
    },
  };
}
