import "server-only";
import { API_ERRORS, type ApiErrorCode } from "@app/shared";
import type { z } from "zod";
import { readViewer, requireAdmin, requireUser, requireVerifiedUser, type Viewer } from "./auth/guards.ts";
import { env } from "./env.ts";
import { AppError, type ErrorDetails } from "./errors.ts";
import { log, logError } from "./log.ts";
import { check } from "./validate.ts";
import { clientIp, limitRequests } from "./services/limits.ts";

const MAX_BODY_BYTES = 64 * 1024;

export type RouteInput = { request: Request; params: Record<string, string>; requestId: string };

export function errorReply(code: ApiErrorCode, details: ErrorDetails, requestId: string): Response {
  const { retryAt, ...rest } = details;
  const headers = new Headers({ "cache-control": "no-store" });
  if (retryAt) headers.set("retry-after", String(Math.max(1, Math.ceil((retryAt.getTime() - Date.now()) / 1000))));
  return Response.json(
    { error: { code, ...rest, ...(retryAt && { retryAt: retryAt.toISOString() }), requestId } },
    { status: API_ERRORS[code], headers },
  );
}

const reply = (result: unknown): Response => {
  if (result instanceof Response) return result;
  const headers = { "cache-control": "no-store" };
  return result === undefined ? new Response(null, { status: 204, headers }) : Response.json(result, { headers });
};

/** SEC-06, SEC-09: with SameSite cookies, this covers cross-site request forgery. */
export function checkOrigin(request: Request): void {
  if (request.method === "GET" || request.method === "HEAD") return;
  if (request.headers.get("origin") !== env().APP_ORIGIN) throw new AppError("BAD_ORIGIN");
}

type Context = { params: Promise<object> };

/** The one wrapper around every route: errors, logging and nothing else. */
export function handle(run: (input: RouteInput) => Promise<unknown>) {
  return async (request: Request, context: Context): Promise<Response> => {
    const started = Date.now();
    const requestId = crypto.randomUUID().slice(0, 8);
    let response: Response;
    let code: string | undefined;
    try {
      response = reply(await run({ request, params: ((await context?.params) ?? {}) as Record<string, string>, requestId }));
    } catch (error) {
      if (error instanceof AppError) {
        code = error.code;
        response = errorReply(error.code, error.details, requestId);
      } else {
        code = "INTERNAL_ERROR";
        logError("request_failed", error, { requestId });
        response = errorReply("INTERNAL_ERROR", {}, requestId);
      }
    }
    log(response.status >= 500 ? "error" : "info", "request", {
      requestId,
      method: request.method,
      route: new URL(request.url).pathname,
      status: response.status,
      errorCode: code,
      ms: Date.now() - started,
    });
    return response;
  };
}

export function publicRoute(run: (input: RouteInput) => Promise<unknown>) {
  return handle(async (input) => {
    checkOrigin(input.request);
    await limitRequests(`ip:${clientIp(input.request.headers)}`);
    return run(input);
  });
}

function guarded(guard: (headers: Headers) => Promise<Viewer>) {
  return (run: (input: RouteInput & { viewer: Viewer }) => Promise<unknown>) =>
    handle(async (input) => {
      checkOrigin(input.request);
      const known = await readViewer(input.request.headers);
      await limitRequests(known ? `user:${known.user.id}` : `ip:${clientIp(input.request.headers)}`);
      const viewer = await guard(input.request.headers);
      return run({ ...input, viewer });
    });
}

export const userRoute = guarded(requireUser);
export const verifiedRoute = guarded(requireVerifiedUser);
export const adminRoute = guarded(requireAdmin);

export async function readText(request: Request, limit = MAX_BODY_BYTES): Promise<string> {
  if (Number(request.headers.get("content-length") ?? 0) > limit) throw new AppError("TOO_LARGE");
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > limit) throw new AppError("TOO_LARGE");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString();
}

export async function readBody<T extends z.ZodType>(request: Request, schema: T, limit?: number): Promise<z.infer<T>> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) throw new AppError("INVALID_REQUEST");
  const text = await readText(request, limit);
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new AppError("INVALID_REQUEST");
  }
  return check(schema, data);
}

export const readQuery = <T extends z.ZodType>(request: Request, schema: T): z.infer<T> =>
  check(schema, Object.fromEntries(new URL(request.url).searchParams));

/** A path ID in the wrong form gets the same answer as one that does not exist. */
export function uuidParam(value: string | undefined): string {
  if (!value || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) throw new AppError("NOT_FOUND");
  return value;
}
