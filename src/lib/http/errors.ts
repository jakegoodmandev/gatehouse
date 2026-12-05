import type { ContentfulStatusCode } from "hono/utils/http-status";

/**
 * Every error code the spec allows, by HTTP status, plus `internal_error` for unexpected
 * 500s (the spec lists no 500 code; see DECISIONS.md). Lib code never throws it.
 */
export const ERROR_STATUS = {
  validation_error: 400,
  invalid_local_time: 400,
  invalid_card: 400,
  max_per_order_exceeded: 400,
  unsupported_media_type: 400,
  team_too_deep: 400,
  team_cycle: 400,
  unauthenticated: 401,
  payment_declined: 402,
  forbidden: 403,
  not_found: 404,
  email_taken: 409,
  slug_taken: 409,
  already_member: 409,
  last_owner: 409,
  no_ticket_types: 409,
  event_cancelled: 409,
  quantity_below_sold: 409,
  sold_out: 409,
  sales_closed: 409,
  idempotency_conflict: 409,
  invalid_order_state: 409,
  already_refunded: 409,
  ticket_checked_in: 409,
  not_sold_out: 409,
  already_on_waitlist: 409,
  already_checked_in: 409,
  team_not_empty: 409,
  ticket_void: 409,
  payload_too_large: 413,
  rate_limited: 429,
  internal_error: 500,
} as const satisfies Record<string, ContentfulStatusCode>;

export type ErrorCode = keyof typeof ERROR_STATUS;

/** An expected API failure. Routes throw it; the app's error handler renders it. */
export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly status: ContentfulStatusCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = ERROR_STATUS[code];
  }
}

export type ErrorBody = { error: { code: ErrorCode; message: string } };

export function errorBody(code: ErrorCode, message: string): ErrorBody {
  return { error: { code, message } };
}
