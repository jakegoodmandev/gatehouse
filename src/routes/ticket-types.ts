import { Hono } from "hono";
import { z } from "zod";
import type { MemberEnv } from "../lib/http/require-member.ts";
import {
  createTicketType,
  type CreateTicketTypeResult,
  getTicketType,
  updateTicketType,
  type UpdateTicketTypeResult,
} from "../lib/events/ticket-types.ts";
import { readJson } from "../lib/http/body.ts";
import { ApiError } from "../lib/http/errors.ts";
import {
  maxPerOrderSchema,
  nameSchema,
  parseId,
  priceCentsSchema,
  quantitySchema,
  utcTimestampSchema,
} from "../lib/validation.ts";
import { orgEvent } from "./events.ts";

/**
 * Ticket Type routes, under `/orgs/:orgId/events/:eventId/ticket-types`. Owners and Staff
 * both may write. Auth and the Member check are mounted for all of /api/orgs in src/app.ts.
 */
export const ticketTypeRoutes = new Hono<MemberEnv>();

const createTicketTypeBody = z.object({
  name: nameSchema,
  price_cents: priceCentsSchema,
  quantity: quantitySchema,
  max_per_order: maxPerOrderSchema.default(10),
  sales_start: utcTimestampSchema.nullable().default(null),
  sales_end: utcTimestampSchema.nullable().default(null),
});

const updateTicketTypeBody = z.object({
  name: nameSchema.optional(),
  price_cents: priceCentsSchema.optional(),
  quantity: quantitySchema.optional(),
  max_per_order: maxPerOrderSchema.optional(),
  sales_start: utcTimestampSchema.nullable().optional(),
  sales_end: utcTimestampSchema.nullable().optional(),
});

type TicketTypeFailure = Exclude<
  UpdateTicketTypeResult | CreateTicketTypeResult,
  { ok: true }
>["code"];

const FAILURES: Record<TicketTypeFailure, [TicketTypeFailure, string]> = {
  not_found: ["not_found", "Ticket type not found."],
  validation_error: ["validation_error", "sales_end must be after sales_start."],
  event_cancelled: ["event_cancelled", "This event is cancelled."],
  quantity_below_sold: [
    "quantity_below_sold",
    "quantity can't be lower than the tickets sold plus held.",
  ],
};

function failure(code: TicketTypeFailure): ApiError {
  const [errorCode, message] = FAILURES[code];
  return new ApiError(errorCode, message);
}

ticketTypeRoutes.post("/orgs/:orgId/events/:eventId/ticket-types", async (c) => {
  const event = await orgEvent(c.var.orgId, c.req.param("eventId"));
  const body = await readJson(c.req.raw, createTicketTypeBody);
  const result = await createTicketType(c.var.orgId, event.id, body);
  if (!result.ok) throw failure(result.code);
  return c.json({ ticket_type: result.ticketType }, 201);
});

ticketTypeRoutes.patch("/orgs/:orgId/events/:eventId/ticket-types/:ticketTypeId", async (c) => {
  const event = await orgEvent(c.var.orgId, c.req.param("eventId"));
  const ticketTypeId = parseId(c.req.param("ticketTypeId"));
  // 404 before 400: the ticket type must exist in this event before the body is read.
  const ticketType = ticketTypeId ? await getTicketType(event.id, ticketTypeId) : null;
  if (!ticketType) throw failure("not_found");
  const body = await readJson(c.req.raw, updateTicketTypeBody);
  const result = await updateTicketType(c.var.orgId, event.id, ticketType.id, body);
  if (!result.ok) throw failure(result.code);
  return c.json({ ticket_type: result.ticketType });
});
