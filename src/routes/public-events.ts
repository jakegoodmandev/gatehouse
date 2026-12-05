import { Hono } from "hono";
import { getPublishedEvent, listPublishedEvents } from "../lib/events/events.ts";
import { listTicketTypes } from "../lib/events/ticket-types.ts";
import { ApiError } from "../lib/http/errors.ts";
import { parsePageQuery } from "../lib/pagination.ts";
import { parseId } from "../lib/validation.ts";

/** Public browsing of published Events, under `/events`. No auth; tokens are ignored. */
export const publicEventRoutes = new Hono();

publicEventRoutes.get("/events", async (c) => {
  const orgSlug = c.req.query("org") ?? null;
  const scope = `public-events:${orgSlug ?? "*"}`;
  const page = parsePageQuery(c.req.query(), scope);
  return c.json(await listPublishedEvents(orgSlug, page, scope));
});

publicEventRoutes.get("/events/:eventId", async (c) => {
  const eventId = parseId(c.req.param("eventId"));
  const event = eventId ? await getPublishedEvent(eventId) : null;
  if (!event) throw new ApiError("not_found", "Event not found.");
  return c.json({ event, ticket_types: await listTicketTypes(event.id) });
});
