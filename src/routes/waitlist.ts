import type { Context } from "hono";
import { Hono } from "hono";
import { ApiError, type ErrorCode } from "../lib/http/errors.ts";
import { type AuthEnv, requireAuth } from "../lib/http/require-auth.ts";
import { parseId } from "../lib/validation.ts";
import {
  joinWaitlist,
  type JoinWaitlistFailure,
  leaveWaitlist,
  waitlistPosition,
} from "../lib/waitlist/waitlist.ts";

/** A Ticket Type's Waitlist, for the caller. Every route needs a token. */
export const waitlistRoutes = new Hono<AuthEnv>();

const PATH = "/events/:eventId/ticket-types/:ticketTypeId/waitlist";

const JOIN_FAILURES: Record<JoinWaitlistFailure, [ErrorCode, string]> = {
  not_found: ["not_found", "Ticket type not found."],
  sales_closed: ["sales_closed", "The event has started."],
  already_on_waitlist: ["already_on_waitlist", "You are already on this waitlist."],
  not_sold_out: ["not_sold_out", "Tickets are still available."],
};

/** The `:eventId` and `:ticketTypeId` params; a malformed id is 404. */
function ids(c: Context<AuthEnv>): { eventId: string; ticketTypeId: string } {
  const eventId = parseId(c.req.param("eventId"));
  const ticketTypeId = parseId(c.req.param("ticketTypeId"));
  if (!eventId || !ticketTypeId) throw new ApiError("not_found", "Ticket type not found.");
  return { eventId, ticketTypeId };
}

const notOnList = () => new ApiError("not_found", "You are not on this waitlist.");

waitlistRoutes.post(PATH, requireAuth, async (c) => {
  const { eventId, ticketTypeId } = ids(c);
  const result = await joinWaitlist(eventId, ticketTypeId, c.var.user.id);
  if (!result.ok) {
    const [code, message] = JOIN_FAILURES[result.code];
    throw new ApiError(code, message);
  }
  return c.json({ position: result.position }, 201);
});

waitlistRoutes.delete(PATH, requireAuth, async (c) => {
  const { eventId, ticketTypeId } = ids(c);
  if (!(await leaveWaitlist(eventId, ticketTypeId, c.var.user.id))) throw notOnList();
  return c.body(null, 204);
});

waitlistRoutes.get(`${PATH}/me`, requireAuth, async (c) => {
  const { eventId, ticketTypeId } = ids(c);
  const position = await waitlistPosition(eventId, ticketTypeId, c.var.user.id);
  if (position === null) throw notOnList();
  return c.json({ position });
});
