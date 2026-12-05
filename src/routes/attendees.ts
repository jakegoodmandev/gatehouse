import { Hono } from "hono";
import { z } from "zod";
import type { MemberEnv } from "../lib/http/require-member.ts";
import { listAttendees } from "../lib/checkin/attendees.ts";
import { checkInTicket } from "../lib/checkin/check-in.ts";
import { readJson } from "../lib/http/body.ts";
import { ApiError } from "../lib/http/errors.ts";
import { parsePageQuery } from "../lib/pagination.ts";
import { orgEvent } from "./events.ts";

/**
 * Door routes, under `/orgs/:orgId/events/:eventId`: check-in and the attendee list. Owners
 * and Staff both may use them. Auth and the Member check are mounted in src/app.ts.
 */
export const attendeeRoutes = new Hono<MemberEnv>();

const checkInBody = z.object({ code: z.string() });

attendeeRoutes.post("/orgs/:orgId/events/:eventId/check-in", async (c) => {
  const event = await orgEvent(c);
  const { code } = await readJson(c.req.raw, checkInBody);
  const result = await checkInTicket({ orgId: c.var.orgId, eventId: event.id, code });
  if (!result.ok) {
    if (result.code === "not_found") throw new ApiError("not_found", "Ticket not found.");
    if (result.code === "ticket_void") throw new ApiError("ticket_void", "This ticket is void.");
    throw new ApiError("already_checked_in", "This ticket is already checked in.");
  }
  return c.json({ ticket: result.ticket });
});

/** Every Ticket of the Event, any status, codes included; `?q=` searches holder name or email. */
attendeeRoutes.get("/orgs/:orgId/events/:eventId/attendees", async (c) => {
  const event = await orgEvent(c);
  const cursorScope = `attendees:${event.id}`;
  const page = parsePageQuery(c.req.query(), cursorScope);
  const search = c.req.query("q") || null;
  return c.json(await listAttendees(event.id, search, page, cursorScope));
});
