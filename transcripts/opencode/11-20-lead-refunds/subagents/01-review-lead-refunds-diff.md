# OpenCode subagent · Review lead refunds diff

- Model: `claude-sonnet-5-5`
- Directory: `/Users/main/Code/antler-hackathon-2026/gatehouse-wt/20-lead-refunds`

### 👤 User · 20:01:49Z

You are a subagent spawned by another session.
Review the diff `git diff 497c9a5..HEAD` in /Users/main/Code/antler-hackathon-2026/gatehouse-wt/20-lead-refunds (branch 20-lead-refunds; base for the PR is origin/10-refunds-ledger merged with origin/main at 497c9a5). It implements GitHub issue #26 (gh issue view 26 --repo jakegoodmandev/gatehouse): Team Leads may refund orders of events they Lead and read a ledger filtered to those events. Spec: SPEC-ADDENDUM-A.md ("Leads", rule 8), DECISIONS.md "Teams (Addendum A)", docs/adr/0003-event-scope.md. Project rules in AGENTS.md (race-prone work in one transaction with row locks; status precedence 401 → 404 → 403 → 400 → 409).

Focus on: correctness of the permission recheck inside `refundOrder` (src/lib/refunds/refund-order.ts) — lock ordering and deadlock risk versus other paths (lockEventScope in src/lib/events/scope.ts, event moves/publish/cancel in src/lib/events/events.ts, ticket types, pay-order, create-order, team membership changes in src/lib/teams), permission-before-idempotency-replay, and scope correctness of the ledger (src/lib/ledger/ledger.ts). Also check the tests in src/lead-refunds.integration.test.ts for flakiness (the psql-based lock tests). Don't run the integration suite (it's green). Report only concrete issues, ranked by severity, concisely.

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/20-lead-refunds && git diff 497c9a5..HEAD --stat && git diff 497c9a5..HEAD -- src ':!src/lead-refunds.integration.test.ts' db
```

<details><summary>Tool result</summary>

```
DECISIONS.md                         |   2 +
 src/lead-refunds.integration.test.ts | 310 +++++++++++++++++++++++++++++++++++
 src/lib/events/scope.ts              |   2 +-
 src/lib/refunds/refund-order.ts      |  50 +++++-
 src/routes/refunds.ts                |   9 +-
 5 files changed, 359 insertions(+), 14 deletions(-)
diff --git a/src/lib/events/scope.ts b/src/lib/events/scope.ts
index a24e24f..521ef6d 100644
--- a/src/lib/events/scope.ts
+++ b/src/lib/events/scope.ts
@@ -81,7 +81,7 @@ export const leadsAnywhere = (scope: EventScope): boolean =>
  * everything. Events with no team are Led only by a scope that leads everything (an Owner).
  */
 export function ledEventsCondition(
-  sql: Sql,
+  sql: Sql | TransactionSql,
   scope: EventScope,
   eventsAlias?: string,
 ): PendingQuery<Row[]> {
diff --git a/src/lib/refunds/refund-order.ts b/src/lib/refunds/refund-order.ts
index 222af4f..ac9ddbb 100644
--- a/src/lib/refunds/refund-order.ts
+++ b/src/lib/refunds/refund-order.ts
@@ -1,6 +1,12 @@
+import type { TransactionSql } from "postgres";
 import { createHash } from "node:crypto";
-import { db } from "../../db/client.ts";
-import { coveredEventsCondition, type EventScope, ledEventsCondition } from "../events/scope.ts";
+import { db, type Sql } from "../../db/client.ts";
+import {
+  coveredEventsCondition,
+  type EventScope,
+  ledEventsCondition,
+  lockEventScope,
+} from "../events/scope.ts";
 import {
   type Order,
   ORDER_COLUMNS,
@@ -26,25 +32,42 @@ export type Refund = {
 /** The `{refund, order}` body of a refund, also the `data` of `order.refunded`. */
 export type RefundResponse = { refund: Refund; order: Order };
 
+/** `not_found` unless the Event Scope covers the order's event, `forbidden` unless it Leads it. */
+type RefundAccess = "ok" | "not_found" | "forbidden";
+
 /**
- * Whether the caller may refund the `orderId` Order of `orgId`: `not_found` unless their
- * Event Scope covers its event, `forbidden` unless it also Leads it. The one refund
- * permission check; routes call it before the body or Idempotency-Key is read.
+ * Reads `RefundAccess` with `sql`. With `lock`, the order's event row is locked for share,
+ * so a move of the event waits for the refund (lock order: tree, org_members, event).
  */
-export async function refundAccess(
+async function readRefundAccess(
+  sql: Sql | TransactionSql,
   scope: EventScope,
   orgId: string,
   orderId: string,
-): Promise<"ok" | "not_found" | "forbidden"> {
-  const sql = db();
+  lock: boolean,
+): Promise<RefundAccess> {
   const [row] = await sql<{ led: boolean }[]>`
     SELECT (TRUE ${ledEventsCondition(sql, scope, "e")}) AS led
     FROM orders o JOIN events e ON e.id = o.event_id
-    WHERE o.id = ${orderId} AND e.org_id = ${orgId} ${coveredEventsCondition(sql, scope, "e")}`;
+    WHERE o.id = ${orderId} AND e.org_id = ${orgId} ${coveredEventsCondition(sql, scope, "e")}
+    ${lock ? sql`FOR SHARE OF e` : sql``}`;
   if (!row) return "not_found";
   return row.led 
… [4437 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/20-lead-refunds && cat src/lib/events/scope.ts && cat src/lib/ledger/ledger.ts && sed -n 100,260p src/lib/refunds/refund-order.ts && git diff 497c9a5..HEAD -- DECISIONS.md
```

<details><summary>Tool result</summary>

```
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
  return sql`AND (${teamId} IS NULL OR ${
… [15020 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/20-lead-refunds && grep -rn "lockEventScope\|lockTeamTree\|FOR SHARE\|FOR UPDATE\|advisory" src/lib --include=*.ts | grep -v "^src/lib/refunds" ; grep -n "lockTeamTree" -A25 src/lib/teams/teams.ts | head -60
```

<details><summary>Tool result</summary>

```
src/lib/auth/login.ts:24: * One short transaction under a per-email advisory lock. Confirmed failures at the cap
src/lib/auth/login.ts:31:    await tx`SELECT pg_advisory_xact_lock(hashtextextended('login:' || ${email}, 0))`;
src/lib/teams/teams.ts:26:export async function lockTeamTree(tx: TransactionSql, orgId: string, shared = false) {
src/lib/teams/teams.ts:28:  if (shared) await tx`SELECT pg_advisory_xact_lock_shared(hashtextextended(${key}, 0))`;
src/lib/teams/teams.ts:29:  else await tx`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
src/lib/teams/teams.ts:69:    SELECT role FROM org_members WHERE org_id = ${orgId} AND user_id = ${userId} FOR SHARE`;
src/lib/teams/teams.ts:138:    await lockTeamTree(tx, orgId);
src/lib/teams/teams.ts:201:    await lockTeamTree(tx, orgId);
src/lib/teams/teams.ts:251:      await lockTeamTree(tx, orgId);
src/lib/teams/members.ts:6:import { ancestorsOrSelf, leadsAnyOf, lockTeamTree } from "./teams.ts";
src/lib/teams/members.ts:51:  await lockTeamTree(tx, orgId, true);
src/lib/teams/members.ts:56:    FOR UPDATE`;
src/lib/orders/pay-order.ts:46:    // Locks only the order row (`FOR UPDATE OF o`): the event is read, not locked.
src/lib/orders/pay-order.ts:51:      FOR UPDATE OF o`;
src/lib/orders/create-order.ts:113: * 1. A per-(user, endpoint, key) advisory lock serializes requests with the same key; a
src/lib/orders/create-order.ts:116: * 2. The event must be published (FOR SHARE, so it can't be cancelled meanwhile).
src/lib/orders/create-order.ts:131:    await tx`SELECT pg_advisory_xact_lock(hashtextextended(
src/lib/orders/create-order.ts:138:      WHERE id = ${input.eventId} FOR SHARE`;
src/lib/events/ticket-types.ts:3:import { coveredEventsCondition, lockEventScope } from "./scope.ts";
src/lib/events/ticket-types.ts:92: * Locks the org's Event against cancellation, publishing and moves (FOR SHARE, so ticket
src/lib/events/ticket-types.ts:94: * org or the actor doesn't Cover it. The actor's scope is held by `lockEventScope` first.
src/lib/events/ticket-types.ts:102:  const scope = await lockEventScope(tx, orgId, actorId);
src/lib/events/ticket-types.ts:106:    FOR SHARE`;
src/lib/events/ticket-types.ts:189:      FOR UPDATE`;
src/lib/events/scope.ts:3:import { lockTeamTree } from "../teams/teams.ts";
src/lib/events/scope.ts:51:export async function lockEventScope(
src/lib/events/scope.ts:56:  await lockTeamTree(tx, orgId, true);
src/lib/events/scope.ts:57:  await tx`SELECT 1 FROM org_members WHERE org_id = ${orgId} AND user_id = ${userId} FOR SHARE`;
src/lib/events/events.ts:9:  lockEventScope,
src/lib/events/events.ts:125: * `team_id`. Their Event Scope is read under `lockEventScope`, so it can't change before
src/lib/events/events.ts:139:      const scope = await lockEventScope(tx, orgId, actorId);
src/lib/events/events.ts:179: * the event up again under `lockEventScope` in their own transaction.
src/lib/events/events.ts:207: * times (and can hit a DST gap). The actor's Event Scope is read under `
… [3382 more characters truncated]
```

</details>

**Tool call: `bash`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/20-lead-refunds && sed -n 200,340p src/lib/events/events.ts; sed -n 30,110p src/lib/orders/pay-order.ts
```

<details><summary>Tool result</summary>

```
<tool-repair>
There is no "bash" tool, so this ran as "shell". Call "shell" next time.
</tool-repair>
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
 * Publishes a draft Event th
… [7175 more characters truncated]
```

</details>

**Tool call: `bash`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/20-lead-refunds && sed -n 40,80p src/lib/teams/members.ts; grep -rn "FOR UPDATE\|FOR SHARE\|UPDATE orders\|UPDATE tickets" db src/lib | grep -v "^src/lib/refunds" | head -30
```

<details><summary>Tool result</summary>

```
<tool-repair>
There is no "bash" tool, so this ran as "shell". Call "shell" next time.
</tool-repair>
 * user id order. The target's lock serializes every change to their memberships, so two
 * Leads can't each remove them from one of their last two teams. Returns the current org
 * roles (null when not a Member) and whether the team still exists in this org.
 */
async function lockMembershipChange(
  tx: TransactionSql,
  orgId: string,
  teamId: string,
  actorId: string,
  userId: string,
) {
  await lockTeamTree(tx, orgId, true);
  const rows = await tx<{ user_id: string; role: "owner" | "staff" }[]>`
    SELECT user_id, role FROM org_members
    WHERE org_id = ${orgId} AND user_id IN (${actorId}, ${userId})
    ORDER BY user_id
    FOR UPDATE`;
  const roleOf = (id: string) => rows.find((row) => row.user_id === id)?.role ?? null;
  const [team] = await tx`SELECT 1 FROM teams WHERE id = ${teamId} AND org_id = ${orgId}`;
  return { actor: roleOf(actorId), target: roleOf(userId), teamExists: team !== undefined };
}

/** How many teams of this org the user belongs to. */
async function teamCount(tx: TransactionSql, orgId: string, userId: string): Promise<number> {
  const [row] = await tx<{ teams: number }[]>`
    SELECT count(*)::int AS teams FROM team_members WHERE org_id = ${orgId} AND user_id = ${userId}`;
  return row?.teams ?? 0;
}

/**
 * True when the actor leads some ancestor-or-self A of the team and the user already
 * belongs to a team in A's Subtree. Only that Subtree authorises adding them.
 */
async function canLeadAdd(
  tx: TransactionSql,
  orgId: string,
  teamId: string,
  actorId: string,
  userId: string,
): Promise<boolean> {
  const ancestors = await ancestorsOrSelf(tx, orgId, teamId);
db/schema/functions/orders.sql:16:  PERFORM 1 FROM ticket_types WHERE event_id = p_event_id ORDER BY id FOR UPDATE;
db/schema/functions/orders.sql:19:    UPDATE orders SET status = 'expired', updated_at = now()
db/schema/functions/orders.sql:23:      FOR UPDATE SKIP LOCKED)
src/lib/teams/teams.ts:69:    SELECT role FROM org_members WHERE org_id = ${orgId} AND user_id = ${userId} FOR SHARE`;
src/lib/teams/members.ts:56:    FOR UPDATE`;
src/lib/orders/pay-order.ts:46:    // Locks only the order row (`FOR UPDATE OF o`): the event is read, not locked.
src/lib/orders/pay-order.ts:51:      FOR UPDATE OF o`;
src/lib/orders/pay-order.ts:59:      UPDATE orders o SET status = 'paid', card_last4 = ${input.card.last4}, updated_at = now()
src/lib/orders/create-order.ts:116: * 2. The event must be published (FOR SHARE, so it can't be cancelled meanwhile).
src/lib/orders/create-order.ts:138:      WHERE id = ${input.eventId} FOR SHARE`;
src/lib/events/ticket-types.ts:92: * Locks the org's Event against cancellation, publishing and moves (FOR SHARE, so ticket
src/lib/events/ticket-types.ts:106:    FOR SHARE`;
src/lib/events/ticket-types.ts:189:      FOR UPDATE`;
src/lib/events/scope.ts:57:  await tx`SELECT 1 FROM org_members WHERE org_id = ${orgId} AND user
… [307 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/20-lead-refunds && sed -n 30,72p src/routes/refunds.ts; sed -n 1,60p src/lead-refunds.integration.test.ts; grep -n "psql\|pg_sleep\|setTimeout\|sleep\|waitFor\|pg_locks\|wait_event" src/lead-refunds.integration.test.ts
```

<details><summary>Tool result</summary>

```
],
  already_refunded: ["already_refunded", "A ticket is already refunded."],
  ticket_checked_in: ["ticket_checked_in", "A ticket is already checked in."],
  idempotency_conflict: [
    "idempotency_conflict",
    "This Idempotency-Key was used with a different request.",
  ],
};

refundRoutes.post("/orgs/:orgId/orders/:orderId/refunds", async (c) => {
  const orderId = parseId(c.req.param("orderId"));
  const access = orderId ? await refundAccess(c.var.eventScope, c.var.orgId, orderId) : null;
  if (!orderId || !access || access === "not_found") {
    throw new ApiError("not_found", "Order not found.");
  }
  if (access === "forbidden") throw new ApiError(...FAILURES.forbidden);
  const key = c.req.header("idempotency-key");
  if (key === undefined || !IDEMPOTENCY_KEY.test(key)) {
    throw new ApiError(
      "validation_error",
      "Idempotency-Key must be 1 to 255 printable ASCII characters.",
    );
  }
  const body = await readJson(c.req.raw, refundBody);

  const result = await refundOrder({
    orgId: c.var.orgId,
    orderId,
    userId: c.var.user.id,
    idempotencyKey: key,
    ticketIds: body.ticket_ids,
  });
  if (!result.ok) {
    const [code, message] = FAILURES[result.code];
    throw new ApiError(code, message);
  }
  return new Response(result.json, {
    status: 201,
    headers: { "content-type": "application/json" },
  });
});

refundRoutes.get("/orgs/:orgId/ledger", async (c) => {
import { describe, expect, it } from "vitest";
import { registeredUser } from "./test/auth.ts";
import { psql } from "./test/db.ts";
import { createdEventId, createdTicketTypeId, eventAction, updateEvent } from "./test/events.ts";
import { newKey, oneLine } from "./test/orders.ts";
import { addMember, orgWithOwner } from "./test/orgs.ts";
import { idsOf, ledger, ledgerBody, paidOrder, refund } from "./test/refunds.ts";
import { createdTeamId, joinTeam, removeTeamMember } from "./test/teams.ts";

/**
 * An org with the tree Toronto > (Music, Sports) and a root team Empty with no events, a
 * paid order of two tickets on an event of each team and on one with no team, and Staff:
 * `musicLead` (lead of Music), `torontoLead` (lead of Toronto), `musicMember` (member of
 * Music), `emptyLead` (lead of Empty) and `unscoped` (in no team).
 */
async function torontoSales() {
  const { owner, orgId } = await orgWithOwner();
  const toronto = await createdTeamId(orgId, owner.token, null, "Toronto");
  const music = await createdTeamId(orgId, owner.token, toronto, "Music");
  const sports = await createdTeamId(orgId, owner.token, toronto, "Sports");
  const empty = await createdTeamId(orgId, owner.token, null, "Empty");
  const buyer = await registeredUser("Buyer");

  const sale = async (teamId: string | null, priceCents: number) => {
    const eventId = await createdEventId(orgId, owner.token, { team_id: teamId });
    const ticketTypeId = await createdTicketTypeId(orgId, eventId, owner.token, {
      price_cents: priceCents,
    });
    const published
… [1619 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/20-lead-refunds && sed -n 60,310p src/lead-refunds.integration.test.ts; cat src/test/db.ts
```

<details><summary>Tool result</summary>

```
},
  };
}

type Sale = { orderId: string; ticketIds: string[] };

const refundOne = (orgId: string, sale: Sale, token: string, key = newKey()) =>
  refund(orgId, sale.orderId, token, { ticket_ids: sale.ticketIds.slice(0, 1) }, key);

async function ledgerOf(orgId: string, token: string, query = "?limit=100") {
  const response = await ledger(orgId, token, query);
  expect(response.status).toBe(200);
  return ledgerBody.parse(response.body);
}

const orderIdsOf = (body: { items: { order_id: string }[] }) =>
  [...new Set(body.items.map((entry) => entry.order_id))].toSorted();

describe("refunds by a Lead", () => {
  it("refunds orders of events they Lead, the whole Subtree included", async () => {
    const { orgId, sales, people } = await torontoSales();

    expect((await refundOne(orgId, sales.music, people.musicLead.token)).status).toBe(201);
    expect((await refundOne(orgId, sales.toronto, people.torontoLead.token)).status).toBe(201);
    const subtree = await refund(orgId, sales.sports.orderId, people.torontoLead.token, {
      ticket_ids: sales.sports.ticketIds,
    });
    expect(subtree.status).toBe(201);
  });

  it("is 404 for an order they can't see, before the body or key is checked", async () => {
    const { orgId, sales, people } = await torontoSales();
    const token = [redacted]

    for (const sale of [sales.sports, sales.toronto]) {
      for (const response of [
        await refundOne(orgId, sale, token),
        await refund(orgId, sale.orderId, token, { nope: 1 }, null),
      ]) {
        expect(response.status).toBe(404);
        expect(response.body).toMatchObject({ error: { code: "not_found" } });
      }
    }
  });

  it("is 403 for an order they see but don't Lead, before the body or key is checked", async () => {
    const { owner, orgId, teams, sales, people } = await torontoSales();
    const token = [redacted]
    await joinTeam(orgId, teams.sports, owner.token, people.musicLead.id, "member");

    for (const sale of [sales.none, sales.sports]) {
      for (const response of [
        await refundOne(orgId, sale, token),
        await refund(orgId, sale.orderId, token, { nope: 1 }, null),
      ]) {
        expect(response.status).toBe(403);
        expect(response.body).toMatchObject({ error: { code: "forbidden" } });
      }
    }
    const owners = await ledgerOf(orgId, owner.token);
    expect(owners.summary.refunded_cents).toBe(0);
  });

  it("is 403 on refunds and the ledger for Unscoped Staff and team members", async () => {
    const { orgId, sales, people } = await torontoSales();

    for (const [person, sale] of [
      [people.unscoped, sales.music],
      [people.unscoped, sales.none],
      [people.musicMember, sales.music],
    ] as const) {
      const refunded = await refundOne(orgId, sale, person.token);
      expect(refunded.status).toBe(403);
      expect(refunded.body).toMatchObject({ error: { code: "forbidden" } });
    }
    for (const person of [people.unscoped
… [8080 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/20-lead-refunds && cat vitest.config.* 2>/dev/null; grep -rn "slowly\|pg_sleep" src --include=*.ts -l; grep -n "requireMember" -B3 -A30 src/middleware/*.ts | head -80
```

<details><summary>Tool result</summary>

```
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Bun's external-module interop loses Zod's named namespace export.
    server: { deps: { inline: ["zod"] } },
    environment: "node",
    include: ["src/**/*.test.ts"],
    exclude: ["**/*.integration.test.ts", "node_modules/**"],
  },
});
src/teams.integration.test.ts
src/lead-refunds.integration.test.ts
grep: src/middleware/*.ts: No such file or directory
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/20-lead-refunds && ls vitest*; cat vitest.integration.config.ts 2>/dev/null; grep -n "slowly\|pg_sleep\|HOLD\|untilSleep" src/teams.integration.test.ts | head -20; grep -rn "eventScope" src/routes/*.ts src/app.ts | head
```

<details><summary>Tool result</summary>

```
vitest.config.ts
vitest.integration.config.ts
import { defineConfig } from "vitest/config";

// Runs against the stack started by `docker compose up`, at GATEHOUSE_URL.
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.integration.test.ts"],
    testTimeout: 30_000,
  },
});
227:        PERFORM pg_sleep(0.05);
src/routes/events.ts:68:  if (!coversTeam(c.var.eventScope, teamId)) throw createForbidden();
src/routes/events.ts:81:  return c.json(await listOrgEvents(c.var.eventScope, c.var.orgId, page, cursorScope));
src/routes/events.ts:91:  const event = eventId ? await findEventInScope(c.var.eventScope, c.var.orgId, eventId) : null;
src/routes/events.ts:111:  if (teamId !== undefined && !mayMoveEvent(c.var.eventScope, event.team_id, teamId)) {
src/routes/org-orders.ts:15:  return c.json(await listOrgOrders(c.var.eventScope, c.var.orgId, page, cursorScope));
src/routes/refunds.ts:41:  const access = orderId ? await refundAccess(c.var.eventScope, c.var.orgId, orderId) : null;
src/routes/refunds.ts:75:  if (!mayReadLedger(c.var.eventScope)) {
src/routes/refunds.ts:79:  return c.json(await readLedger(c.var.eventScope, c.var.orgId, page, cursorScope));
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse-wt/20-lead-refunds && awk 'length>100{print FILENAME":"FNR": "length}' src/routes/refunds.ts src/lib/refunds/refund-order.ts src/lead-refunds.integration.test.ts; sed -n 8,16p src/routes/refunds.ts; grep -n "import" src/lib/refunds/refund-order.ts | head -20; git log --oneline 497c9a5..HEAD
```

<details><summary>Tool result</summary>

```
src/routes/refunds.ts:13: 127
import { refundAccess, refundOrder, type RefundOrderFailure } from "../lib/refunds/refund-order.ts";
import { parseId } from "../lib/validation.ts";

/**
 * Refund and ledger routes, under `/orgs/:orgId`. Owners and Leads only: a Lead refunds
 * orders of events they Lead and reads only those events' ledger entries. Auth and the Member check are mounted in src/app.ts.
 */
export const refundRoutes = new Hono<MemberEnv>();

1:import type { TransactionSql } from "postgres";
2:import { createHash } from "node:crypto";
3:import { db, type Sql } from "../../db/client.ts";
4:import {
10:import {
18:import { idSchema } from "../validation.ts";
0088782 Let Leads refund and read the ledger for events they Lead
```

</details>

### 🤖 Assistant · 20:02:52Z

No blockers. I found nothing that deadlocks or leaks scope, and one suggestion could change test results. I didn't run anything, and I traced lock order by reading the code.

**Suggestions**

1. **The lock tests can pass without testing anything** (`src/lead-refunds.integration.test.ts:~208-233`). `untilSleeping` only proves the psql transaction reached `pg_sleep`. It doesn't prove the refund request ended up waiting on a lock.
   - If the docker, API and psql round-trips take longer than the 3 s `HOLD_SECONDS`, the lock has already been released. The refund then sees the committed state, and the test passes even if the recheck were removed.
   - The assertions can't flake, because both outcomes (403/404) are the correct final state. The risk is that a regression goes undetected under load.
   - Fix: after sending the refund, poll `pg_locks` or `pg_stat_activity` for `wait_event_type = 'Lock'` before the hold ends. Alternatively, hold the lock for much longer and release it with `pg_advisory_lock` or a second psql call.
   - Also, `slowly()` returns a promise that nobody awaits until later. If an earlier `expect` or `await` throws, a rejected psql call becomes an unhandled rejection. Attach a `.catch`, or `await` it in a `finally`.

2. **Over-long comment** (`src/routes/refunds.ts:13`). The line is 127 characters, against about 100 elsewhere. Wrap it.

**Checked, no issue**

- **Lock order.**
  - `refundOrder` takes the team tree (shared), then the caller's `org_members` row (share), then the event (share), then the order, the tickets in id order, and the ticket types in id order.
  - The `lockEventScope` callers (`updateEvent`, `publishEvent`, `cancelEvent`, ticket types) and the team-membership changes (`lockMembershipChange`) take the same prefix.
  - `createOrder` also takes the event for share. `payOrder` doesn't lock the event, and its `UPDATE ... FROM events` doesn't either.
  - Nothing takes an order or ticket lock and then asks for an event lock. A future cancel cascade (#14) would follow event → order, which fits.
  - `expire_overdue_orders` takes ticket types then orders, but with `SKIP LOCKED` on the orders, so it never waits and can't deadlock.
- **Idempotency lock.** The refund's advisory idempotency lock is taken after the event lock. `createOrder` takes its own advisory lock first and then the event. The keys include the endpoint, so the two never share a lock and can't deadlock.
- **Permission before replay.** The check runs before the stored-key lookup, so a stored 201 can't be replayed by a Lead who has lost the role or by an event that has moved. A caller who is no longer a member gets 404, because their scope is empty.
- **Race on the event row.** `FOR SHARE OF e` re-evaluates the `led` expression against the new row version after a concurrent move commits. The move test depends on this behaviour and exercises it.
- **Ledger scope.** `readLedger` filters by `ledEventsCondition` through the orders and events joins. The org filter is on `l.org_id`, and the summary and page come from the same filter in one statement. Events with no team are visible only when the scope Leads everything. `leadsAnywhere` returns false for a Lead whose `led` list is empty, giving 403.
- **Ledger cursor.** The cursor scope is `org-ledger:<org>`, not per caller. A cursor is just a position, and every query re-applies the caller's filter, so sharing it across callers leaks nothing.

**For the parent**

- `FOR SHARE` on the event is held for the whole refund. It briefly blocks `UPDATE events` such as title edits and publish. That is the intended trade-off for stopping moves mid-refund, and it's documented in `DECISIONS.md`. It's worth knowing if the refund transaction ever gets slower.
