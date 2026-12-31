import { NextResponse, type NextRequest } from "next/server";

/**
 * Sets the content security policy with a new nonce for each request (SEC-10).
 * This file is not an access check. Pages and routes check the session themselves.
 */
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  // The development server needs eval and inline styles for hot reload. Production has neither.
  const dev = process.env.NODE_ENV === "development";
  const policy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    dev ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self' data:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("content-security-policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("content-security-policy", policy);
  return response;
}

export const config = {
  // Internal uploads must skip this file, because Next.js would buffer their bodies (architecture 9.3).
  matcher: ["/((?!api/internal|_next/static|_next/image|samples/|icon.svg).*)"],
};
