// Domain errors shared across routes. `code` maps to an HTTP status (index.ts's
// error handler) and is echoed in the response body as { error, code }.

export const ERROR_STATUS = {
  VALIDATION: 400,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  INSUFFICIENT_CREDITS: 402,
  PAYMENTS_DISABLED: 409,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

export class DomainError extends Error {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    /** Optional structured payload merged into the response body. */
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = code;
  }
  get status(): number {
    return ERROR_STATUS[this.code];
  }
}

export const notFound = (m = "not_found") => new DomainError("NOT_FOUND", m);
export const forbidden = (m = "forbidden") => new DomainError("FORBIDDEN", m);
export const invalid = (m: string) => new DomainError("VALIDATION", m);
export const conflict = (m: string) => new DomainError("CONFLICT", m);

export function isErrorCode(x: unknown): x is ErrorCode {
  return typeof x === "string" && x in ERROR_STATUS;
}
