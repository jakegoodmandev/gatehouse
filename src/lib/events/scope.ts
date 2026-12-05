import type { PendingQuery, Row } from "postgres";
import type { Sql } from "../../db/client.ts";
import type { Role } from "../orgs/orgs.ts";

/**
 * The Event Scope seam (ADR 0003). Every org route that takes an event finds it through
 * `findEventInScope` (src/lib/events/events.ts), and every org list of events, orders or
 * attendees adds `coveredEventsCondition`. Until Teams exist (#25) there is no team tree,
 * so the scope is fixed to "everything"; #25 swaps in the real resolver here.
 */

/** Team ids, or every team in the org. */
export type TeamIds = "all" | readonly string[];

/**
 * What a Member sees (`covered`) and where they act as a Lead (`led`). The two are separate:
 * seeing everything never implies leading everything.
 */
export type EventScope = { covered: TeamIds; led: TeamIds };

/**
 * Resolves a Member's Event Scope once per request. Without Teams everyone covers every
 * event; Owners lead everywhere and Staff nowhere.
 */
export function resolveEventScope(role: Role): EventScope {
  return { covered: "all", led: role === "owner" ? "all" : [] };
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
  // `team_id` arrives with Teams (#25), the only source of a scope that isn't "all".
  return sql`AND (${teamId} IS NULL OR ${teamId} = ANY(${[...scope.covered]}::uuid[]))`;
}

/** True when the scope Covers events of this team (every scope Covers events with no team). */
export function coversTeam(scope: EventScope, teamId: string | null): boolean {
  return teamId === null || scope.covered === "all" || scope.covered.includes(teamId);
}
