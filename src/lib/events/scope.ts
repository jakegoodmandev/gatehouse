import type { PendingQuery, Row, TransactionSql } from "postgres";
import { db, type Sql } from "../../db/client.ts";
import { lockTeamTree } from "../teams/teams.ts";

/**
 * The Event Scope seam (ADR 0003). Every org route that takes an event finds it through
 * `findEventInScope` (src/lib/events/events.ts), and every org list of events, orders or
 * attendees adds `coveredEventsCondition`. Scope is computed only by the SQL functions
 * `covered_team_ids` and `led_team_ids` (db/schema/functions/teams.sql), from the current
 * tree and memberships.
 */

/** Team ids, or every team in the org. */
export type TeamIds = "all" | readonly string[];

/**
 * What a Member sees (`covered`) and where they act as a Lead (`led`). The two are separate:
 * seeing everything never implies leading everything.
 */
export type EventScope = { covered: TeamIds; led: TeamIds };

/** Reads a user's Event Scope with `sql`, a connection or a transaction. */
async function readEventScope(
  sql: Sql | TransactionSql,
  orgId: string,
  userId: string,
): Promise<EventScope> {
  const [row] = await sql<{ covered: string[] | null; led: string[] | null }[]>`
    SELECT covered_team_ids(${orgId}, ${userId}) AS covered,
      led_team_ids(${orgId}, ${userId}) AS led`;
  if (!row) throw new Error("scope query returned no row");
  return { covered: row.covered ?? "all", led: row.led ?? "all" };
}

/**
 * A user's Event Scope in an org. Owners cover and lead every team; Unscoped Staff cover
 * every team and lead none; Scoped Staff cover the subtrees of their teams and lead the
 * subtrees of the teams where they are Lead. A non-member covers and leads nothing.
 * Resolved once per request by `requireMember`, and from an order's org outside `/orgs`.
 */
export async function resolveEventScope(orgId: string, userId: string): Promise<EventScope> {
  return readEventScope(db(), orgId, userId);
}

/**
 * The user's Event Scope, held still for the rest of `tx`: the team tree is locked shared
 * (tree changes wait) and the user's org membership row for share (role and Team
 * Membership changes for them wait). Call it before locking any event row, the same order
 * team changes take, so the two can't deadlock.
 */
export async function lockEventScope(
  tx: TransactionSql,
  orgId: string,
  userId: string,
): Promise<EventScope> {
  await lockTeamTree(tx, orgId, true);
  await tx`SELECT 1 FROM org_members WHERE org_id = ${orgId} AND user_id = ${userId} FOR SHARE`;
  return readEventScope(tx, orgId, userId);
}

/**
 * `AND <the event is covered>` for a list query over events, or nothing when the scope
 * covers everything. `eventsAlias` names the events table in the query, if aliased.
 */
export function coveredEventsCondition(
  sql: Sql | TransactionSql,
  scope: EventScope,
  eventsAlias?: string,
): PendingQuery<Row[]> {
  if (scope.covered === "all") return sql``;
  const teamId = sql(eventsAlias ? `${eventsAlias}.team_id` : "team_id");
  return sql`AND (${teamId} IS NULL OR ${teamId} = ANY(${[...scope.covered]}::uuid[]))`;
}

/** True when the scope Leads somewhere: it may refund and read the ledger at all. */
export const leadsAnywhere = (scope: EventScope): boolean =>
  scope.led === "all" || scope.led.length > 0;

/**
 * `AND <the event is Led>` for a query over events, or nothing when the scope leads
 * everything. Events with no team are Led only by a scope that leads everything (an Owner).
 */
export function ledEventsCondition(
  sql: Sql,
  scope: EventScope,
  eventsAlias?: string,
): PendingQuery<Row[]> {
  if (scope.led === "all") return sql``;
  if (scope.led.length === 0) return sql`AND FALSE`;
  const teamId = sql(eventsAlias ? `${eventsAlias}.team_id` : "team_id");
  // `team_id` arrives with Teams (#25), the only source of a non-empty `led` list.
  return sql`AND ${teamId} = ANY(${[...scope.led]}::uuid[])`;
}

/** True when the scope Covers events of this team (every scope Covers events with no team). */
export function coversTeam(scope: EventScope, teamId: string | null): boolean {
  return teamId === null || scope.covered === "all" || scope.covered.includes(teamId);
}

const leadsTeam = (scope: EventScope, teamId: string) =>
  scope.led === "all" || scope.led.includes(teamId);

/**
 * Whether the scope may change an event's team from `from` to `to`. Sending the current team
 * again isn't a move. Otherwise it needs every team (an Owner), or leading both teams, so a
 * Lead can't move an event to or out of no team, which nobody leads.
 */
export function mayMoveEvent(scope: EventScope, from: string | null, to: string | null): boolean {
  if (from === to || scope.led === "all") return true;
  return from !== null && to !== null && leadsTeam(scope, from) && leadsTeam(scope, to);
}
