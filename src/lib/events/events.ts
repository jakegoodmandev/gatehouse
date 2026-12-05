import { db } from "../../db/client.ts";
import { afterCursor, sortKey } from "../../db/pagination.ts";
import { coverUrl } from "../covers/covers.ts";
import { buildPage, type Page, type PageRequest } from "../pagination.ts";
import { toUtc } from "./local-time.ts";
import {
  coveredEventsCondition,
  coversTeam,
  type EventScope,
  lockEventScope,
  mayMoveEvent,
} from "./scope.ts";

export type EventStatus = "draft" | "published" | "cancelled";

/** An Event as returned by the API. Local times are in `timezone`; the others are UTC. */
export type Event = {
  id: string;
  org_id: string;
  title: string;
  description: string;
  timezone: string;
  starts_at_local: string;
  ends_at_local: string;
  starts_at: string;
  ends_at: string;
  status: EventStatus;
  team_id: string | null;
  cover_url: string | null;
  created_at: string;
};

type EventRow = {
  id: string;
  org_id: string;
  title: string;
  description: string;
  timezone: string;
  starts_at_local: string;
  ends_at_local: string;
  starts_at: Date;
  ends_at: Date;
  status: EventStatus;
  has_cover: boolean;
  team_id: string | null;
  created_at: Date;
};

const EVENT_COLUMNS = [
  "id",
  "org_id",
  "title",
  "description",
  "timezone",
  "starts_at_local",
  "ends_at_local",
  "starts_at",
  "ends_at",
  "status",
  "has_cover",
  "team_id",
  "created_at",
] as const;

function toEvent(row: EventRow): Event {
  return {
    id: row.id,
    org_id: row.org_id,
    title: row.title,
    description: row.description,
    timezone: row.timezone,
    starts_at_local: row.starts_at_local,
    ends_at_local: row.ends_at_local,
    starts_at: row.starts_at.toISOString(),
    ends_at: row.ends_at.toISOString(),
    status: row.status,
    team_id: row.team_id,
    cover_url: row.has_cover ? coverUrl(row.id) : null,
    created_at: row.created_at.toISOString(),
  };
}

/** The schedule fields, already parsed: a canonical zone name and normalized local times. */
export type Schedule = { timezone: string; starts_at_local: string; ends_at_local: string };

export type ScheduleFailure = "invalid_local_time" | "validation_error";

type ResolvedSchedule = Schedule & { starts_at: string; ends_at: string };

/** Converts a Schedule to UTC and checks that it ends after it starts. */
function resolveSchedule(
  schedule: Schedule,
): { ok: true; schedule: ResolvedSchedule } | { ok: false; code: ScheduleFailure } {
  const starts = toUtc(schedule.starts_at_local, schedule.timezone);
  if (!starts.ok) return starts;
  const ends = toUtc(schedule.ends_at_local, schedule.timezone);
  if (!ends.ok) return ends;
  if (Date.parse(ends.utc) <= Date.parse(starts.utc))
    return { ok: false, code: "validation_error" };
  return { ok: true, schedule: { ...schedule, starts_at: starts.utc, ends_at: ends.utc } };
}

export type CreateEventInput = Schedule & {
  title: string;
  description: string;
  team_id: string | null;
};

export type CreateEventResult =
  | { ok: true; event: Event }
  | { ok: false; code: ScheduleFailure | "forbidden" | "team_not_found" };

const FOREIGN_KEY_VIOLATION = "23503";

/** True for the events team foreign key failing: the team was deleted meanwhile. */
function isMissingTeam(error: unknown): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    error.code === FOREIGN_KEY_VIOLATION &&
    "constraint_name" in error &&
    error.constraint_name === "events_team_fkey"
  );
}

/**
 * Creates a draft Event in an Organization on behalf of `actorId`, who must Cover
 * `team_id`. Their Event Scope is read under `lockEventScope`, so it can't change before
 * the insert commits. A team deleted meanwhile is `team_not_found`, as if it had never
 * existed.
 */
export async function createEvent(
  orgId: string,
  actorId: string,
  input: CreateEventInput,
): Promise<CreateEventResult> {
  const resolved = resolveSchedule(input);
  if (!resolved.ok) return resolved;
  const s = resolved.schedule;
  try {
    return await db().begin(async (tx): Promise<CreateEventResult> => {
      const scope = await lockEventScope(tx, orgId, actorId);
      if (!coversTeam(scope, input.team_id)) return { ok: false, code: "forbidden" };
      const [row] = await tx<EventRow[]>`
        INSERT INTO events (org_id, title, description, timezone,
          starts_at_local, ends_at_local, starts_at, ends_at, team_id)
        VALUES (${orgId}, ${input.title}, ${input.description}, ${s.timezone},
          ${s.starts_at_local}, ${s.ends_at_local}, ${s.starts_at}, ${s.ends_at},
          ${input.team_id})
        RETURNING ${tx(EVENT_COLUMNS)}`;
      if (!row) throw new Error("event insert returned no row");
      return { ok: true, event: toEvent(row) };
    });
  } catch (error) {
    if (isMissingTeam(error)) return { ok: false, code: "team_not_found" };
    throw error;
  }
}

/** A page of an Organization's Events in every status within the scope, oldest first. */
export async function listOrgEvents(
  scope: EventScope,
  orgId: string,
  page: PageRequest,
  cursorScope: string,
): Promise<Page<Event>> {
  const sql = db();
  const rows = await sql<(EventRow & { sort_us: number })[]>`
    SELECT ${sql(EVENT_COLUMNS)}, ${sortKey(sql)}
    FROM events
    WHERE org_id = ${orgId} ${coveredEventsCondition(sql, scope)}
      ${afterCursor(sql, page.after)}
    ORDER BY created_at, id
    LIMIT ${page.limit + 1}`;
  const built = buildPage(rows, page.limit, cursorScope);
  return { next_cursor: built.next_cursor, items: built.items.map(toEvent) };
}

/**
 * An Organization's Event in any status, or null if it isn't in that org or isn't covered
 * by the caller's scope. Routes find events only through it (ADR 0003); writes then look
 * the event up again under `lockEventScope` in their own transaction.
 */
export async function findEventInScope(
  scope: EventScope,
  orgId: string,
  eventId: string,
): Promise<Event | null> {
  const sql = db();
  const [row] = await sql<EventRow[]>`
    SELECT ${sql(EVENT_COLUMNS)} FROM events
    WHERE id = ${eventId} AND org_id = ${orgId} ${coveredEventsCondition(sql, scope)}`;
  return row ? toEvent(row) : null;
}

export type UpdateEventInput = Partial<Omit<CreateEventInput, "team_id">> & {
  team_id?: string | null;
};

export type UpdateEventResult =
  | { ok: true; event: Event }
  | {
      ok: false;
      code: ScheduleFailure | "not_found" | "forbidden" | "team_not_found" | "event_cancelled";
    };

/**
 * Changes only the fields given, on behalf of `actorId`. The schedule is re-resolved from
 * the merged local times and zone, so changing only `timezone` re-reads the stored local
 * times (and can hit a DST gap). The actor's Event Scope is read under `lockEventScope` and
 * the row is locked, so concurrent edits of each end can't leave ends before starts, and
 * scope and the right to move the event to `team_id` are judged against the tree, the
 * actor's memberships and the event's team as they are now. A team deleted while the event
 * moves onto it trips the foreign key and is `team_not_found`.
 */
export async function updateEvent(
  orgId: string,
  actorId: string,
  eventId: string,
  input: UpdateEventInput,
): Promise<UpdateEventResult> {
  try {
    return await db().begin(async (tx): Promise<UpdateEventResult> => {
      const scope = await lockEventScope(tx, orgId, actorId);
      const [current] = await tx<EventRow[]>`
        SELECT ${tx(EVENT_COLUMNS)} FROM events
        WHERE id = ${eventId} AND org_id = ${orgId}
        FOR UPDATE`;
      if (!current || !coversTeam(scope, current.team_id)) return { ok: false, code: "not_found" };
      const teamId = input.team_id === undefined ? current.team_id : input.team_id;
      if (!mayMoveEvent(scope, current.team_id, teamId)) return { ok: false, code: "forbidden" };
      const resolved = resolveSchedule({
        timezone: input.timezone ?? current.timezone,
        starts_at_local: input.starts_at_local ?? current.starts_at_local,
        ends_at_local: input.ends_at_local ?? current.ends_at_local,
      });
      // 400 before 409: the input is checked before the event's state.
      if (!resolved.ok) return resolved;
      if (current.status === "cancelled") return { ok: false, code: "event_cancelled" };
      const s = resolved.schedule;
      const [row] = await tx<EventRow[]>`
        UPDATE events SET
          title = ${input.title ?? current.title},
          description = ${input.description ?? current.description},
          timezone = ${s.timezone},
          starts_at_local = ${s.starts_at_local},
          ends_at_local = ${s.ends_at_local},
          starts_at = ${s.starts_at},
          ends_at = ${s.ends_at},
          team_id = ${teamId},
          updated_at = now()
        WHERE id = ${eventId}
        RETURNING ${tx(EVENT_COLUMNS)}`;
      if (!row) throw new Error("locked event disappeared");
      return { ok: true, event: toEvent(row) };
    });
  } catch (error) {
    if (isMissingTeam(error)) return { ok: false, code: "team_not_found" };
    throw error;
  }
}

export type PublishEventResult =
  | { ok: true; event: Event }
  | { ok: false; code: "not_found" | "event_cancelled" | "no_ticket_types" };

/**
 * Publishes a draft Event that has at least one Ticket Type, on behalf of `actorId`, who
 * must Cover it. Publishing a published Event changes nothing. The row lock keeps it in
 * step with cancellation and ticket type changes, and `lockEventScope` with moves.
 */
export async function publishEvent(
  orgId: string,
  actorId: string,
  eventId: string,
): Promise<PublishEventResult> {
  return db().begin(async (tx): Promise<PublishEventResult> => {
    const scope = await lockEventScope(tx, orgId, actorId);
    const [current] = await tx<EventRow[]>`
      SELECT ${tx(EVENT_COLUMNS)} FROM events
      WHERE id = ${eventId} AND org_id = ${orgId} ${coveredEventsCondition(tx, scope)}
      FOR UPDATE`;
    if (!current) return { ok: false, code: "not_found" };
    if (current.status === "cancelled") return { ok: false, code: "event_cancelled" };
    if (current.status === "published") return { ok: true, event: toEvent(current) };
    const [hasTicketTypes] =
      await tx`SELECT 1 FROM ticket_types WHERE event_id = ${eventId} LIMIT 1`;
    if (!hasTicketTypes) return { ok: false, code: "no_ticket_types" };
    const [row] = await tx<EventRow[]>`
      UPDATE events SET status = 'published', updated_at = now()
      WHERE id = ${eventId}
      RETURNING ${tx(EVENT_COLUMNS)}`;
    if (!row) throw new Error("locked event disappeared");
    return { ok: true, event: toEvent(row) };
  });
}

export type CancelEventResult =
  { ok: true; event: Event } | { ok: false; code: "not_found" | "event_cancelled" };

/**
 * Cancels a draft or published Event the actor Covers, permanently. A second cancel is
 * `event_cancelled`.
 * The conditional update makes concurrent cancels race safely: exactly one wins.
 * TODO(#14): the cascade (void tickets, refunds, cancel pending orders, clear the waitlist,
 * `event.cancelled`) joins this transaction once orders, tickets and webhooks exist.
 */
export async function cancelEvent(
  orgId: string,
  actorId: string,
  eventId: string,
): Promise<CancelEventResult> {
  return db().begin(async (tx): Promise<CancelEventResult> => {
    const scope = await lockEventScope(tx, orgId, actorId);
    const [row] = await tx<EventRow[]>`
      UPDATE events SET status = 'cancelled', updated_at = now()
      WHERE id = ${eventId} AND org_id = ${orgId} AND status <> 'cancelled'
        ${coveredEventsCondition(tx, scope)}
      RETURNING ${tx(EVENT_COLUMNS)}`;
    if (row) return { ok: true, event: toEvent(row) };
    const [exists] = await tx`
      SELECT 1 FROM events
      WHERE id = ${eventId} AND org_id = ${orgId} ${coveredEventsCondition(tx, scope)}`;
    return { ok: false, code: exists ? "event_cancelled" : "not_found" };
  });
}

/**
 * A page of published Events across every Organization, oldest first, or only those of
 * the Organization with `orgSlug` (none if no org has it).
 */
export async function listPublishedEvents(
  orgSlug: string | null,
  page: PageRequest,
  scope: string,
): Promise<Page<Event>> {
  const sql = db();
  const bySlug =
    orgSlug === null ? sql`` : sql`AND org_id = (SELECT id FROM orgs WHERE slug = ${orgSlug})`;
  const rows = await sql<(EventRow & { sort_us: number })[]>`
    SELECT ${sql(EVENT_COLUMNS)}, ${sortKey(sql)}
    FROM events
    WHERE status = 'published' ${bySlug} ${afterCursor(sql, page.after)}
    ORDER BY created_at, id
    LIMIT ${page.limit + 1}`;
  const built = buildPage(rows, page.limit, scope);
  return { next_cursor: built.next_cursor, items: built.items.map(toEvent) };
}

/** A published Event, or null for drafts, cancelled and unknown Events. */
export async function getPublishedEvent(eventId: string): Promise<Event | null> {
  const sql = db();
  const [row] = await sql<EventRow[]>`
    SELECT ${sql(EVENT_COLUMNS)} FROM events WHERE id = ${eventId} AND status = 'published'`;
  return row ? toEvent(row) : null;
}
