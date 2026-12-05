import type { PendingQuery, Row } from "postgres";
import { db, type Sql } from "../../db/client.ts";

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

/**
 * A user's Event Scope in an org. Owners cover and lead every team; Unscoped Staff cover
 * every team and lead none; Scoped Staff cover the subtrees of their teams and lead the
 * subtrees of the teams where they are Lead. A non-member covers and leads nothing.
 * Resolved once per request by `requireMember`, and from an order's org outside `/orgs`.
 */
export async function resolveEventScope(orgId: string, userId: string): Promise<EventScope> {
  const [row] = await db()<{ covered: string[] | null; led: string[] | null }[]>`
    SELECT covered_team_ids(${orgId}, ${userId}) AS covered,
      led_team_ids(${orgId}, ${userId}) AS led`;
  if (!row) throw new Error("scope query returned no row");
  return { covered: row.covered ?? "all", led: row.led ?? "all" };
}

/**
 * `AND <the event is covered>` for a list query over events, or nothing when the scope
 * covers everything. `eventsAlias` names the events table in the query, if aliased.
 */
export function coveredEventsCondition(
  sql: Sql,
  scope: EventScope,
  eventsAlias?: string,
): PendingQuery<Row[]> {
  if (scope.covered === "all") return sql``;
  const teamId = sql(eventsAlias ? `${eventsAlias}.team_id` : "team_id");
  return sql`AND (${teamId} IS NULL OR ${teamId} = ANY(${[...scope.covered]}::uuid[]))`;
}

/** True when the scope Covers events of this team (every scope Covers events with no team). */
export function coversTeam(scope: EventScope, teamId: string | null): boolean {
  return teamId === null || scope.covered === "all" || scope.covered.includes(teamId);
}
