import type { OrderStatus } from "../orders/orders.ts";
import { db } from "../../db/client.ts";
import { afterCursor, sortKey } from "../../db/pagination.ts";
import { coverUrl } from "../covers/covers.ts";
import { buildPage, type Page, type PageRequest } from "../pagination.ts";
import { type RefundedTicket, writeRefund } from "../refunds/refund-order.ts";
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

type CancelledTicket = RefundedTicket & { order_id: string | null };

/**
 * Cancels a draft, published or started Event the actor Covers, permanently, with its
 * cascade, in one transaction. A second cancel is `event_cancelled`.
 *
 * Locks, in this order (every other path takes the same order, so none can deadlock):
 *
 * 1. The actor's scope (`lockEventScope`), then the event row FOR NO KEY UPDATE. Payments,
 *    refunds, order cancels, order creation, Waitlist joins and ticket type writes hold the
 *    event FOR SHARE for their whole transaction, so they finish before the cascade starts
 *    or see the event cancelled. NO KEY UPDATE rather than UPDATE so the foreign key checks
 *    of a Promotion's inserts (KEY SHARE) don't wait on it while holding ticket types.
 * 2. Every ticket type of the event in id order. The paths that don't take the event lock
 *    (the expiry sweep and its Promotions, Waitlist leaves) start with ticket types, so
 *    once they're held no order or Waitlist entry of the event can appear or change.
 * 3. The event's orders, then tickets, in id order, read only now, so orders that
 *    Promotions created while step 2 waited are included.
 *
 * Then: the Waitlist is emptied and the event marked cancelled, so nobody is promoted.
 * Overdue holds expire as usual and other pending orders become `cancelled`, releasing
 * their Holds. Each `paid` or `partially_refunded` order is refunded for every ticket it
 * has left, checked-in ones included (`writeRefund`: one `refund` ledger entry, 0 for a
 * free order, and one `order.refunded`). Complimentary Tickets become void with no ledger
 * entry. Last, `event.cancelled` is queued.
 */
export async function cancelEvent(
  orgId: string,
  actorId: string,
  eventId: string,
): Promise<CancelEventResult> {
  return db().begin(async (tx): Promise<CancelEventResult> => {
    const scope = await lockEventScope(tx, orgId, actorId);
    const [current] = await tx<{ status: EventStatus }[]>`
      SELECT status FROM events
      WHERE id = ${eventId} AND org_id = ${orgId} ${coveredEventsCondition(tx, scope)}
      FOR NO KEY UPDATE`;
    if (!current) return { ok: false, code: "not_found" };
    if (current.status === "cancelled") return { ok: false, code: "event_cancelled" };

    const ticketTypes = await tx<{ id: string }[]>`
      SELECT id FROM ticket_types WHERE event_id = ${eventId} ORDER BY id FOR UPDATE`;
    await tx`
      DELETE FROM waitlist_entries
      WHERE ticket_type_id = ANY(${ticketTypes.map((t) => t.id)}::uuid[])`;
    const [row] = await tx<EventRow[]>`
      UPDATE events SET status = 'cancelled', updated_at = now()
      WHERE id = ${eventId}
      RETURNING ${tx(EVENT_COLUMNS)}`;
    if (!row) throw new Error("locked event disappeared");

    // Promotes nobody now that the event is cancelled.
    await tx`SELECT expire_overdue_orders(${eventId})`;
    const orders = await tx<{ id: string; status: OrderStatus }[]>`
      SELECT id, status FROM orders
      WHERE event_id = ${eventId} AND status IN ('pending', 'paid', 'partially_refunded')
      ORDER BY id FOR UPDATE`;
    const tickets = await tx<CancelledTicket[]>`
      SELECT id, order_id, ticket_type_id, price_cents FROM tickets
      WHERE event_id = ${eventId} AND status <> 'void'
      ORDER BY id FOR UPDATE`;

    const pendingIds = orders.filter((o) => o.status === "pending").map((o) => o.id);
    if (pendingIds.length > 0) {
      await tx`
        UPDATE orders SET status = 'cancelled', updated_at = now()
        WHERE id = ANY(${pendingIds}::uuid[])`;
      const held = await tx<{ ticket_type_id: string; units: number }[]>`
        SELECT ticket_type_id, sum(quantity)::integer AS units FROM order_items
        WHERE order_id = ANY(${pendingIds}::uuid[])
        GROUP BY ticket_type_id ORDER BY ticket_type_id`;
      for (const { ticket_type_id, units } of held) {
        const released = await tx`
          UPDATE ticket_types SET held = held - ${units}, updated_at = now()
          WHERE id = ${ticket_type_id} AND held >= ${units}
          RETURNING id`;
        if (released.length !== 1) throw new Error("held units missing for a pending order");
      }
    }

    const byOrder = Map.groupBy(tickets, (t) => t.order_id);
    for (const order of orders) {
      if (order.status === "pending") continue;
      const refunded = byOrder.get(order.id) ?? [];
      await writeRefund(
        tx,
        order.id,
        refunded,
        refunded.map((t) => t.id),
      );
    }

    const comps = byOrder.get(null) ?? [];
    if (comps.length > 0) {
      await tx`
        UPDATE tickets SET status = 'void', updated_at = now()
        WHERE id = ANY(${comps.map((t) => t.id)}::uuid[])`;
      const units = new Map<string, number>();
      for (const t of comps) units.set(t.ticket_type_id, (units.get(t.ticket_type_id) ?? 0) + 1);
      for (const [ticketTypeId, count] of [...units].toSorted(([a], [b]) => (a < b ? -1 : 1))) {
        const updated = await tx`
          UPDATE ticket_types SET sold = sold - ${count}, updated_at = now()
          WHERE id = ${ticketTypeId} AND sold >= ${count}
          RETURNING id`;
        if (updated.length !== 1) throw new Error("sold units missing for voided tickets");
      }
    }

    const event = toEvent(row);
    // In this transaction, after every refund's, so Deliveries exist exactly when the
    // cancellation does (ADR 0002).
    await tx`SELECT enqueue_webhook_deliveries(${orgId}, ${eventId}, 'event.cancelled',
      ${tx.json({ event })})`;
    return { ok: true, event };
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
