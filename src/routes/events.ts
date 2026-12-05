import { Hono } from "hono";
import { z } from "zod";
import type { MemberEnv } from "../lib/http/require-member.ts";
import {
  createEvent,
  getOrgEvent,
  listOrgEvents,
  type ScheduleFailure,
  updateEvent,
} from "../lib/events/events.ts";
import { readJson } from "../lib/http/body.ts";
import { ApiError } from "../lib/http/errors.ts";
import { parsePageQuery } from "../lib/pagination.ts";
import {
  descriptionSchema,
  localTimeSchema,
  parseId,
  timezoneSchema,
  titleSchema,
} from "../lib/validation.ts";

/**
 * Org-side event routes, under `/orgs/:orgId/events`. Owners and Staff both may write.
 * Auth and the Member check are mounted for all of /api/orgs in src/app.ts.
 */
export const orgEventRoutes = new Hono<MemberEnv>();

const createEventBody = z.object({
  title: titleSchema,
  description: descriptionSchema.default(""),
  timezone: timezoneSchema,
  starts_at_local: localTimeSchema,
  ends_at_local: localTimeSchema,
});

orgEventRoutes.post("/orgs/:orgId/events", async (c) => {
  const body = await readJson(c.req.raw, createEventBody);
  const result = await createEvent(c.var.orgId, body);
  if (!result.ok) throw scheduleError(result.code);
  return c.json({ event: result.event }, 201);
});

orgEventRoutes.get("/orgs/:orgId/events", async (c) => {
  const scope = `org-events:${c.var.orgId}`;
  const page = parsePageQuery(c.req.query(), scope);
  return c.json(await listOrgEvents(c.var.orgId, page, scope));
});

/** The `:eventId` Event of this org, or 404. Runs before body validation: 404 → 400. */
async function orgEvent(orgId: string, rawEventId: string) {
  const eventId = parseId(rawEventId);
  const event = eventId ? await getOrgEvent(orgId, eventId) : null;
  if (!event) throw new ApiError("not_found", "Event not found.");
  return event;
}

orgEventRoutes.get("/orgs/:orgId/events/:eventId", async (c) => {
  const event = await orgEvent(c.var.orgId, c.req.param("eventId"));
  // Ticket types arrive with their own ticket (#6).
  return c.json({ event, ticket_types: [] });
});

const updateEventBody = createEventBody
  .partial()
  .extend({ description: descriptionSchema.optional() });

orgEventRoutes.patch("/orgs/:orgId/events/:eventId", async (c) => {
  const event = await orgEvent(c.var.orgId, c.req.param("eventId"));
  const body = await readJson(c.req.raw, updateEventBody);
  const result = await updateEvent(c.var.orgId, event.id, body);
  if (!result.ok) {
    if (result.code === "not_found") throw new ApiError("not_found", "Event not found.");
    if (result.code === "event_cancelled") {
      throw new ApiError("event_cancelled", "This event is cancelled.");
    }
    throw scheduleError(result.code);
  }
  return c.json({ event: result.event });
});

function scheduleError(code: ScheduleFailure): ApiError {
  return code === "invalid_local_time"
    ? new ApiError("invalid_local_time", "This local time doesn't exist in the event's time zone.")
    : new ApiError("validation_error", "ends_at_local must be after starts_at_local.");
}
