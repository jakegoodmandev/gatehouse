import type { Context } from "hono";
import { Hono } from "hono";
import { z } from "zod";
import {
  cancelEvent,
  createEvent,
  findEventInScope,
  listOrgEvents,
  publishEvent,
  type ScheduleFailure,
  updateEvent,
} from "../lib/events/events.ts";
import { coversTeam, mayMoveEvent } from "../lib/events/scope.ts";
import { listTicketTypes } from "../lib/events/ticket-types.ts";
import { readJson, validateBody } from "../lib/http/body.ts";
import { ApiError } from "../lib/http/errors.ts";
import { assertOwner, type MemberEnv } from "../lib/http/require-member.ts";
import { parsePageQuery } from "../lib/pagination.ts";
import { getTeam } from "../lib/teams/teams.ts";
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

const looseBody = z.looseObject({});

const teamNotFound = () => new ApiError("not_found", "Team not found.");

/**
 * A `team_id` from a body: null, or the id of a team of this org. A string that names no
 * team of this org (a non-UUID included) is 404; any other value is 400.
 */
async function teamField(c: Context<MemberEnv>, value: unknown): Promise<string | null> {
  if (value === null) return null;
  if (typeof value !== "string") {
    throw new ApiError("validation_error", "team_id must be a team id or null.");
  }
  const teamId = parseId(value);
  if (!teamId || !(await getTeam(c.var.orgId, teamId))) throw teamNotFound();
  return teamId;
}

const createForbidden = () =>
  new ApiError("forbidden", "You can only create events for teams you cover.");

const createEventBody = z.object({
  title: titleSchema,
  description: descriptionSchema.default(""),
  timezone: timezoneSchema,
  starts_at_local: localTimeSchema,
  ends_at_local: localTimeSchema,
});

orgEventRoutes.post("/orgs/:orgId/events", async (c) => {
  const raw = await readJson(c.req.raw, looseBody);
  // team_id is judged first: an unknown team is 404 and one the caller doesn't Cover is
  // 403, both before the other fields' 400.
  const teamId = await teamField(c, raw.team_id ?? null);
  if (!coversTeam(c.var.eventScope, teamId)) throw createForbidden();
  const body = validateBody(createEventBody, raw);
  const result = await createEvent(c.var.orgId, c.var.user.id, { ...body, team_id: teamId });
  if (!result.ok) {
    if (result.code === "forbidden") throw createForbidden();
    throw eventError(result.code);
  }
  return c.json({ event: result.event }, 201);
});

orgEventRoutes.get("/orgs/:orgId/events", async (c) => {
  const cursorScope = `org-events:${c.var.orgId}`;
  const page = parsePageQuery(c.req.query(), cursorScope);
  return c.json(await listOrgEvents(c.var.eventScope, c.var.orgId, page, cursorScope));
});

/**
 * The `:eventId` Event of this org within the caller's Event Scope, or 404. Runs before
 * body validation: 404 → 400. Every org route that takes an event calls it, so scope
 * (ADR 0003) is applied through `findEventInScope` and nowhere else.
 */
export async function orgEvent(c: Context<MemberEnv>) {
  const eventId = parseId(c.req.param("eventId"));
  const event = eventId ? await findEventInScope(c.var.eventScope, c.var.orgId, eventId) : null;
  if (!event) throw new ApiError("not_found", "Event not found.");
  return event;
}

orgEventRoutes.get("/orgs/:orgId/events/:eventId", async (c) => {
  const event = await orgEvent(c);
  return c.json({ event, ticket_types: await listTicketTypes(event.id) });
});

const updateEventBody = createEventBody
  .partial()
  .extend({ description: descriptionSchema.optional() });

orgEventRoutes.patch("/orgs/:orgId/events/:eventId", async (c) => {
  const event = await orgEvent(c);
  const raw = await readJson(c.req.raw, looseBody);
  // team_id is judged first: an unknown team is 404 and a move the caller may not make is
  // 403, both before the other fields' 400. The lib checks the move again under its lock.
  const teamId = raw.team_id === undefined ? undefined : await teamField(c, raw.team_id);
  if (teamId !== undefined && !mayMoveEvent(c.var.eventScope, event.team_id, teamId)) {
    throw moveForbidden();
  }
  const body = validateBody(updateEventBody, raw);
  const result = await updateEvent(c.var.orgId, c.var.user.id, event.id, {
    ...body,
    team_id: teamId,
  });
  if (!result.ok) {
    if (result.code === "not_found") throw new ApiError("not_found", "Event not found.");
    if (result.code === "forbidden") throw moveForbidden();
    if (result.code === "event_cancelled") {
      throw new ApiError("event_cancelled", "This event is cancelled.");
    }
    throw eventError(result.code);
  }
  return c.json({ event: result.event });
});

const moveForbidden = () =>
  new ApiError("forbidden", "Only an owner, or a lead of both teams, can move this event.");

orgEventRoutes.post("/orgs/:orgId/events/:eventId/publish", async (c) => {
  const event = await orgEvent(c);
  const result = await publishEvent(c.var.orgId, c.var.user.id, event.id);
  if (!result.ok) {
    if (result.code === "not_found") throw new ApiError("not_found", "Event not found.");
    if (result.code === "event_cancelled") {
      throw new ApiError("event_cancelled", "This event is cancelled.");
    }
    throw new ApiError("no_ticket_types", "Add a ticket type before publishing.");
  }
  return c.json({ event: result.event });
});

orgEventRoutes.post("/orgs/:orgId/events/:eventId/cancel", async (c) => {
  const event = await orgEvent(c);
  assertOwner(c);
  const result = await cancelEvent(c.var.orgId, c.var.user.id, event.id);
  if (!result.ok) {
    if (result.code === "not_found") throw new ApiError("not_found", "Event not found.");
    throw new ApiError("event_cancelled", "This event is already cancelled.");
  }
  return c.json({ event: result.event });
});

/** The ApiError for a create or update failure. */
function eventError(code: ScheduleFailure | "team_not_found"): ApiError {
  return code === "team_not_found" ? teamNotFound() : scheduleError(code);
}

function scheduleError(code: ScheduleFailure): ApiError {
  return code === "invalid_local_time"
    ? new ApiError("invalid_local_time", "This local time doesn't exist in the event's time zone.")
    : new ApiError("validation_error", "ends_at_local must be after starts_at_local.");
}
