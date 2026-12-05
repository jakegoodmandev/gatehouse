import { Hono } from "hono";
import { z } from "zod";
import { getPublishedEvent } from "../lib/events/events.ts";
import { parseJsonBody } from "../lib/http/body.ts";
import { ApiError, type ErrorCode } from "../lib/http/errors.ts";
import { type AuthEnv, requireAuth } from "../lib/http/require-auth.ts";
import {
  createOrder,
  type CreateOrderFailure,
  findStoredOrder,
} from "../lib/orders/create-order.ts";
import { idSchema, parseId } from "../lib/validation.ts";

/** Buyer-side order routes. Every route needs a token. */
export const orderRoutes = new Hono<AuthEnv>();

/** 1 to 255 printable ASCII characters. */
const IDEMPOTENCY_KEY = /^[\x20-\x7E]{1,255}$/;

const createOrderBody = z.object({
  items: z
    .array(
      z.object({
        ticket_type_id: idSchema.transform((id) => id.toLowerCase()),
        // Anything above max_per_order (at most 1000) is max_per_order_exceeded.
        quantity: z.number().int().min(1).max(1_000_000),
      }),
    )
    .min(1)
    .max(100),
});

const FAILURES: Record<CreateOrderFailure, [ErrorCode, string]> = {
  not_found: ["not_found", "Event not found."],
  validation_error: ["validation_error", "A ticket type doesn't belong to this event."],
  max_per_order_exceeded: [
    "max_per_order_exceeded",
    "A ticket type's quantity is over its max_per_order.",
  ],
  sales_closed: ["sales_closed", "Ticket sales are closed."],
  sold_out: ["sold_out", "Not enough tickets left."],
  idempotency_conflict: [
    "idempotency_conflict",
    "This Idempotency-Key was used with a different request.",
  ],
};

function failure(code: CreateOrderFailure): ApiError {
  const [errorCode, message] = FAILURES[code];
  return new ApiError(errorCode, message);
}

/** The stored response, sent verbatim so a replay is byte-identical to the original. */
const created = (json: string) =>
  new Response(json, { status: 201, headers: { "content-type": "application/json" } });

orderRoutes.post("/events/:eventId/orders", requireAuth, async (c) => {
  const eventId = parseId(c.req.param("eventId"));
  if (!eventId) throw new ApiError("not_found", "Event not found.");
  const key = c.req.header("idempotency-key");
  const validKey = key !== undefined && IDEMPOTENCY_KEY.test(key) ? key : null;
  const body = await parseJsonBody(c.req.raw, createOrderBody);

  // A used key answers first: the original response even if the event has since been
  // cancelled, or a conflict. Otherwise 404 → 400 as usual.
  if (validKey && body.ok) {
    const stored = await findStoredOrder(c.var.user.id, validKey, eventId, body.data.items);
    if (stored?.ok) return created(stored.json);
    if (stored) throw failure(stored.code);
  }
  const event = await getPublishedEvent(eventId);
  if (!event) throw failure("not_found");
  if (!validKey) {
    throw new ApiError(
      "validation_error",
      "Idempotency-Key header must be 1 to 255 printable ASCII characters.",
    );
  }
  if (!body.ok) throw body.error;

  const result = await createOrder({
    eventId: event.id,
    buyer: c.var.user,
    idempotencyKey: validKey,
    lines: body.data.items,
  });
  if (!result.ok) throw failure(result.code);
  return created(result.json);
});
