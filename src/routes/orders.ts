import { Hono } from "hono";
import { z } from "zod";
import { getPublishedEvent } from "../lib/events/events.ts";
import { readJson } from "../lib/http/body.ts";
import { ApiError, type ErrorCode } from "../lib/http/errors.ts";
import { type AuthEnv, requireAuth } from "../lib/http/require-auth.ts";
import { createOrder, type CreateOrderFailure } from "../lib/orders/create-order.ts";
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

orderRoutes.post("/events/:eventId/orders", requireAuth, async (c) => {
  // 404 before 400: the event must be published before the key or body is read.
  const eventId = parseId(c.req.param("eventId"));
  const event = eventId ? await getPublishedEvent(eventId) : null;
  if (!event) throw new ApiError("not_found", "Event not found.");
  const key = c.req.header("idempotency-key");
  if (key === undefined || !IDEMPOTENCY_KEY.test(key)) {
    throw new ApiError(
      "validation_error",
      "Idempotency-Key header must be 1 to 255 printable ASCII characters.",
    );
  }
  const body = await readJson(c.req.raw, createOrderBody);
  const result = await createOrder({
    eventId: event.id,
    buyer: c.var.user,
    idempotencyKey: key,
    lines: body.items,
  });
  if (!result.ok) {
    const [code, message] = FAILURES[result.code];
    throw new ApiError(code, message);
  }
  // Only 201 responses are stored, so a replay is a 201 too.
  return c.json(result.body, 201);
});
