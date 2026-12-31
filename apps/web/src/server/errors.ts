import type { ApiErrorCode } from "@app/shared";

export type ErrorDetails = {
  retryAt?: Date;
  fields?: Record<string, string>;
  attemptsLeft?: number;
};

/** An expected failure. Anything else that is thrown becomes INTERNAL_ERROR. */
export class AppError extends Error {
  readonly code: ApiErrorCode;
  readonly details: ErrorDetails;

  constructor(code: ApiErrorCode, details: ErrorDetails = {}) {
    super(code);
    this.code = code;
    this.details = details;
  }
}
