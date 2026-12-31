/** Codes a page or conversion can fail with (PRD 12.2). */
export const PAGE_ERRORS = [
  "INVALID_ADDRESS",
  "ADDRESS_NOT_ALLOWED",
  "PAGE_NOT_FOUND",
  "SITE_UNREACHABLE",
  "SIGN_IN_REQUIRED",
  "ACCESS_BLOCKED",
  "ROBOTS_DISALLOWED",
  "NOT_A_WEB_PAGE",
  "NO_CONTENT",
  "TOO_SLOW",
  "FILE_TOO_LARGE",
  "INTERNAL_ERROR",
] as const;
export type PageError = (typeof PAGE_ERRORS)[number];

/** Failures caused by what the user typed. Only these use up a conversion (CNV-14). */
export const USER_INPUT_ERRORS: readonly PageError[] = [
  "INVALID_ADDRESS",
  "ADDRESS_NOT_ALLOWED",
  "PAGE_NOT_FOUND",
  "NOT_A_WEB_PAGE",
];

/** Every code the API can answer with, and its HTTP status (architecture section 14). */
export const API_ERRORS = {
  INVALID_REQUEST: 400,
  INVALID_ADDRESS: 400,
  ADDRESS_NOT_ALLOWED: 400,
  CODE_WRONG: 400,
  CODE_EXPIRED: 400,
  WRONG_DETAILS: 400,
  SIGN_IN_AGAIN: 401,
  VERIFICATION_REQUIRED: 403,
  BAD_ORIGIN: 403,
  NOT_FOUND: 404,
  TOO_MANY_ACTIVE: 409,
  STATE_CHANGED: 409,
  LAST_METHOD: 409,
  METHOD_TAKEN: 409,
  TOO_LARGE: 413,
  VALIDATION_FAILED: 422,
  RATE_LIMITED: 429,
  CODE_LOCKED: 429,
  LIMIT_REACHED: 429,
  INTERNAL_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
} as const;
export type ApiErrorCode = keyof typeof API_ERRORS;
