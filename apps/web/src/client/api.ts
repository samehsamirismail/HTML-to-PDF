import type { ApiErrorCode, PageError } from "@app/shared";

export type FailureCode = ApiErrorCode | PageError | "OFFLINE";

/** An error answer from the API, or no answer at all. */
export class Failure extends Error {
  readonly code: FailureCode;
  readonly fields: Record<string, string>;
  readonly retryAt?: string;
  readonly attemptsLeft?: number;

  constructor(code: FailureCode, details: { fields?: Record<string, string>; retryAt?: string; attemptsLeft?: number } = {}) {
    super(code);
    this.code = code;
    this.fields = details.fields ?? {};
    this.retryAt = details.retryAt;
    this.attemptsLeft = details.attemptsLeft;
  }
}

type Options = { method?: string; body?: unknown; headers?: Record<string, string>; signal?: AbortSignal; stay?: boolean };

/** Every request to the app's own API. A lost session goes to the sign-in screen, unless `stay` is set. */
export async function call<T = void>(path: string, { method = "GET", body, headers, signal, stay }: Options = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: { ...(body !== undefined && { "content-type": "application/json" }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Failure("OFFLINE");
  }
  if (response.status === 204) return undefined as T;
  const data = (await response.json().catch(() => null)) as { error?: { code: ApiErrorCode; fields?: Record<string, string>; retryAt?: string; attemptsLeft?: number } } | null;
  if (response.ok) return data as T;
  const failure = new Failure(data?.error?.code ?? "INTERNAL_ERROR", data?.error);
  if (failure.code === "SIGN_IN_AGAIN" && !stay) {
    location.assign(`/sign-in?ended=1&next=${encodeURIComponent(location.pathname + location.search)}`);
  }
  throw failure;
}
