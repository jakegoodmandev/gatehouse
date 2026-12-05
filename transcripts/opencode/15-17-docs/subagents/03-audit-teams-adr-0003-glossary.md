# OpenCode subagent · Audit Teams, ADR 0003, GLOSSARY

- Model: `gpt-6.1-sol`
- Directory: `/Users/main/Code/antler-hackathon-2026/gatehouse-wt/17-docs`

### 👤 User · 20:29:41Z

You are a subagent spawned by another session.
Read-only audit. Repo: /Users/main/Code/antler-hackathon-2026/gatehouse-wt/17-docs (branch 17-docs, up to date with origin/main). Do NOT edit files, commit, or run docker.

Task 1: check each bullet of DECISIONS.md section "Teams (Addendum A)" and docs/adr/0003-event-scope.md against the actual code (src/, db/schema/, especially db/schema/functions/teams.sql, webhooks.sql, src/lib/events/scope.ts, src/lib/http/require-member.ts, src/lib/teams/, src/lib/refunds/, src/lib/webhooks/). Flag claims that are false or stale: wrong function names (e.g. is it still `findEventInScope`/`orgEvent`/`covered_team_ids`/`led_team_ids`? Lead Webhook reach now uses `team_subtree_ids` per PR #40?), wrong lock orders, behaviour that changed.

Task 2: check GLOSSARY.md (whole file) against the code and SPEC.md/SPEC-ADDENDUM-A.md: terms whose definitions no longer match behaviour (e.g. Order states, Ticket states, Waitlist/Promotion, Lead Webhook, Complimentary Ticket, Delivery Attempt count), and important domain concepts used in code/DECISIONS but missing from the glossary (e.g. Ledger / ledger entry?). Keep additions minimal.

Context: PR #44 (branch origin/13-event-cancel, not merged) adds the event cancellation cascade, its own DECISIONS bullets and docs/adr/0004-event-lock-first.md. Don't flag what #44 fixes, but DO flag text that will contradict #44 after it merges (`git diff origin/main...origin/13-event-cancel`).

Output (concise, no transcript): findings with file:line of the doc, the claim, what code actually does (file:line), and a proposed replacement in the same terse style. Then proposed glossary additions, if any. If something is fully accurate, say so in one line.

**Tool call: `read`**

```json
{
  "path": "DECISIONS.md"
}
```

<details><summary>Tool result</summary>

```
Read file DECISIONS.md, lines 1-188
1: # Decisions
2: 
3: Judgment calls where the spec is silent. Vocabulary follows `GLOSSARY.md`.
4: 
5: ## Stack
6: 
7: - Architecture decisions with real trade-offs are recorded as ADRs in `docs/adr/`.
8: - **HTTP on Hono, running on Bun.** It keeps handlers as plain `Request` → `Response` functions. Auth, the org-access check, body limits and error mapping each live in one middleware, which keeps the 401 → 404 → 403 → 400 → 409 order in one place. We considered plain `Bun.serve` routes; it's the same speed but needs more hand-written wiring.
9: 
10: - **No database credential in the repo.** A one-shot `secrets` service writes a random Postgres password into a volume on first boot; Postgres and the API read it from there. `down -v` discards it with the data.
11: - **The schema is declarative and runs on every boot.** Files in `db/schema/` (by name, then `functions/`) are applied in one transaction under an advisory lock, so each file must be idempotent (`IF NOT EXISTS`, `CREATE OR REPLACE`). There is no migration history table.
12: - **IDs are UUIDv4** from `gen_random_uuid()` (122 random bits).
13: - **Client errors raised by Hono itself keep their status** (401, 403, 404, 413, 429 map to the spec's code for that status); any other 4xx becomes 400 `validation_error`.
14: - **Unexpected errors return 500 with code `internal_error`.** The spec lists no 500 code; the body still uses the error format and never includes internals. The log line records only the error's name and SQLSTATE, never its message.
15: - **JSON bodies are capped at 1 MiB** (413 `payload_too_large`). Uploads have their own limits.
16: - **Malformed input that reaches SQL is a 400.** Postgres data exceptions (SQLSTATE class 22) map to `validation_error`. Path IDs that aren't UUIDs give 404, since they can't name anything. That check runs after authentication and before any SQL, so a bad ID without a token is still 401.
17: - **Path IDs are case-insensitive.** Every path ID goes through `parseId()`, which returns the lowercase UUID (or null, for a 404) before any lookup, comparison or cursor scope uses it.
18: 
19: ## Pagination
20: 
21: - **Lists are ordered by `(created_at, id)`.** The cursor is the last item's key plus the list it came from (endpoint and tenant), HMAC-SHA256-signed with a server key stored in the database (so cursors survive restarts), and a cursor that fails the signature check, or came from a different list, gives 400 `validation_error`.
22: - **`limit` must be a plain integer.** Values like `1.5`, `1e3` or `abc` give 400 `validation_error`, like `limit < 1`.
23: 
24: ## Inventory and orders
25: 
26: - **Prices are locked in when the order is created.** Each Order Item stores `unit_price_cents` at creation, and payment charges exactly the `total_cents` returned then, even if the Ticket Type's price changed during the Hold. Each Ticket copies its item's price, and refunds add up those Ticket prices.
27: - **Holds are enfor
… [37571 more characters truncated]
```

</details>

**Tool call: `read`**

```json
{
  "path": "docs/adr/0003-event-scope.md"
}
```

<details><summary>Tool result</summary>

```
Read file docs/adr/0003-event-scope.md, lines 1-29
1: # Event Scope is computed by two SQL functions and applied through one lookup
2: 
3: Addendum A narrows what **Scoped Staff** and **Leads** can see and do through nested **Teams**. Each missed check is a scope leak: rule 8 makes events you can't see 404 everywhere. So the caller's **Event Scope** has two separate parts, and only two SQL functions compute them, each with a recursive query over the org's teams (at most 5 levels):
4: 
5: - `covered_team_ids(org, user)` gives what they see. It is `all` for Owners and **Unscoped Staff**. For Scoped Staff it is the teams they **Cover**, and an event with no team is always covered.
6: - `led_team_ids(org, user)` gives where they act as a Lead (refunds, the ledger, Lead Webhooks). It is `all` for Owners, the teams they **Lead** for Leads, and **empty for Unscoped Staff**. "Sees everything" never implies "leads everything".
7: 
8: Every place that needs scope uses these two functions:
9: 
10: 1. The middleware after `requireMember` resolves both once per request. Org routes that take an event look it up through `findEventInScope(scope, orgId, eventId)`, which returns 404 outside the covered scope. `getOrgEvent` isn't exported, so a new route can't skip the check by mistake.
11: 2. Org lists (events, orders, attendees) add `team_id IS NULL OR team_id = ANY(covered)`. The ledger adds `team_id = ANY(led)`.
12: 3. Order routes outside `/orgs` (`GET /api/orders/{id}`, pay and cancel) resolve scope from the order's org when the caller isn't the buyer.
13: 4. Refunds take an order rather than an event. They check covered (404) and then led (403) for the order's event.
14: 5. Webhook selection calls `led_team_ids` for each Lead Webhook's creator when it inserts a Delivery, in the same transaction (ADR 0002).
15: 
16: Scope always comes from the current tree, never from a stored copy.
17: 
18: ## Considered Options
19: 
20: - **A single `all` scope for Owners and Unscoped Staff.** It's simpler, but a Lead check that skips `all` would hand Unscoped Staff refunds and the ledger. We dropped it after review.
21: - **A closure table (one row per ancestor and descendant pair).** Subtree lookups are faster, but every team move must rewrite it under the tree lock. With at most 5 levels, the recursive query is already cheap.
22: - **Postgres row-level security.** It's enforced below the app, but it needs per-request session settings on a pooled connection and touches every existing query. That's too large a change mid-event.
23: - **Checks written in each route.** This is simplest to start, but nothing stops a new route from forgetting one, and each forgotten check costs security points.
24: 
25: ## Consequences
26: 
27: - A new route that reaches inside an event must go through `findEventInScope`, or through the two functions if it isn't under `/orgs`.
28: - Moving an event to another team immediately moves its orders, refunds and ledger history between Leads.
29: - Th
… [214 more characters truncated]
```

</details>

**Tool call: `read`**

```json
{
  "path": "GLOSSARY.md"
}
```

<details><summary>Tool result</summary>

```
Read file GLOSSARY.md, lines 1-149
1: # Gatehouse
2: 
3: Multi-tenant event ticketing: **Organizations** run **Events** and sell **Tickets**, **Attendees** buy them, and **Staff** check people in at the door.
4: 
5: ## Tenancy
6: 
7: **Organization**:
8: The tenant that runs **Events**. Everything inside it is invisible to non-**Members**.
9: _Avoid_: Org account, company, tenant (in code and docs)
10: 
11: **Member**:
12: A user who belongs to an **Organization** with exactly one role: **Owner** or **Staff**.
13: _Avoid_: Admin, employee, member (when you mean a **Team Member**)
14: 
15: **Owner**:
16: A **Member** who can do everything in the **Organization**, including refunds, the ledger, members and webhooks.
17: _Avoid_: Admin, organizer
18: 
19: **Staff**:
20: A **Member** who runs **Events** day to day but can't cancel them or manage members. Staff refund, read the ledger and manage **Webhooks** only as a **Lead**.
21: _Avoid_: Employee, door staff, operator
22: 
23: **Scoped Staff**:
24: **Staff** who belong to at least one **Team**, and so see only the **Events** they **Cover**.
25: _Avoid_: Team staff, restricted staff
26: 
27: **Unscoped Staff**:
28: **Staff** who belong to no **Team**, and so see every **Event** in the **Organization**.
29: _Avoid_: Org-wide staff, global staff
30: 
31: ## Teams
32: 
33: **Team**:
34: A named group of **Members** inside an **Organization**, nested under at most one parent Team, up to five levels deep.
35: _Avoid_: Group, department, division
36: 
37: **Subtree**:
38: A **Team** together with all of its descendant Teams.
39: _Avoid_: Branch, children (when you mean every descendant)
40: 
41: **Team Membership**:
42: A **Member**'s place in one **Team**, with the role **Lead** or **Team Member**. A Member may hold several, one per Team.
43: _Avoid_: Team role, assignment
44: 
45: **Lead**:
46: A **Team Membership** role, and a Member holding it, who manages the Team's **Subtree** and can refund, read the ledger and own **Webhooks** for the **Events** they **Lead**.
47: _Avoid_: Manager, team admin, team owner
48: 
49: **Team Member**:
50: A **Team Membership** role, and a Member holding it, with **Staff** access limited to the **Events** they **Cover**.
51: _Avoid_: Member (unqualified)
52: 
53: **Cover**:
54: A Member covers an **Event** that has no **Team**, or whose Team is in the **Subtree** of any Team they belong to.
55: _Avoid_: Can see, owns, has access
56: 
57: **Event Scope**:
58: The **Events** a **Member** **Covers** and the Events they **Lead**, taken together. Owners Cover and Lead every Event. **Unscoped Staff** Cover every Event but Lead none.
59: _Avoid_: Permissions, visibility, access list
60: 
61: **Leads (an Event)**:
62: A Member leads an **Event** whose **Team** is in the **Subtree** of a Team where they are **Lead**. Nobody leads an Event that has no Team.
63: _Avoid_: Manages, is responsible for
64: 
65: **Attendee**:
66: Any user who isn't a **Member** of the **Organization** 
… [3784 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
git diff origin/main...origin/13-event-cancel --stat && git diff origin/main...origin/13-event-cancel -- DECISIONS.md docs/adr/0004-event-lock-first.md
```

<details><summary>Tool result</summary>

```
DECISIONS.md                          |  13 +-
 docs/adr/0004-event-lock-first.md     |  17 ++
 src/attendees-csv.integration.test.ts |  12 +-
 src/event-cancel.integration.test.ts  | 397 ++++++++++++++++++++++++++++++++++
 src/lib/checkin/import-attendees.ts   |   8 +-
 src/lib/events/events.ts              | 116 +++++++++-
 src/lib/orders/cancel-order.ts        |  14 +-
 src/lib/orders/pay-order.ts           |  16 +-
 src/lib/refunds/refund-order.ts       | 148 +++++++------
 src/test/attendees.ts                 |  17 ++
 src/test/row-lock.ts                  |   9 +-
 11 files changed, 660 insertions(+), 107 deletions(-)
diff --git a/DECISIONS.md b/DECISIONS.md
index fe45d86..3518c4b 100644
--- a/DECISIONS.md
+++ b/DECISIONS.md
@@ -43,13 +43,13 @@ Judgment calls where the spec is silent. Vocabulary follows `GLOSSARY.md`.
 - **Promotion ignores the buyer's other orders.** If the first person in line already has a pending order for that ticket type, they are still promoted and get a second order. Their place in line is what counts.
 - **Payment checks run 401 → 404 → 403 → 400 (`invalid_card`) → 409 (`invalid_order_state`) → 402 (`payment_declined`).** The spec doesn't place 402; the order's state is checked before the card is charged, so a declined card on a paid or overdue order is 409.
 - **`card_number` must be exactly one of the two spec cards.** Anything else is 400 `invalid_card`: spaces, a number instead of a string, `null`, a missing field, and any parseable body without one (no body, `[]`, a bare string). Only malformed JSON is 400 `validation_error`.
-- **Paying needs the event to be published.** An order of a cancelled event is 409 `invalid_order_state`, checked in the same conditional transition. Pay locks only the order row, so cancelling an event must lock its pending orders before collecting paid ones to refund.
+- **Paying needs the event to be published.** An order of a cancelled event is 409 `invalid_order_state`, checked in the same conditional transition. Pay holds the event row for share, so it finishes before an Event cancellation starts or sees the event cancelled.
 - **The database allows one `payment` ledger entry per order** (a partial unique index), as a guard beneath the order row lock.
-- **Paying locks the order row first, then its ticket types in id order**, moving each item's units from `held` to `sold`. Concurrent payments of one order wait on the row lock; all but the first get 409.
+- **Paying locks the event row for share, then the order row, then its ticket types in id order**, moving each item's units from `held` to `sold`. Concurrent payments of one order wait on the row lock; all but the first get 409.
 - **Ledger entries are append-only in the database.** A trigger rejects every `UPDATE` and `DELETE` on `ledger_entries`, and they reference orders without `ON DELETE CASCADE`.
 - **Order views show an overdue pending order as `expired` at once**, before the sweeper or the next claim marks it in the databa
… [8742 more characters truncated]
```

</details>

**Tool call: `read`**

```json
{
  "path": "src/lib/events/scope.ts"
}
```

<details><summary>Tool result</summary>

```
Read file src/lib/events/scope.ts, lines 1-110
1: import type { PendingQuery, Row, TransactionSql } from "postgres";
2: import { db, type Sql } from "../../db/client.ts";
3: import { lockTeamTree } from "../teams/teams.ts";
4: 
5: /**
6:  * The Event Scope seam (ADR 0003). Every org route that takes an event finds it through
7:  * `findEventInScope` (src/lib/events/events.ts), and every org list of events, orders or
8:  * attendees adds `coveredEventsCondition`. Scope is computed only by the SQL functions
9:  * `covered_team_ids` and `led_team_ids` (db/schema/functions/teams.sql), from the current
10:  * tree and memberships.
11:  */
12: 
13: /** Team ids, or every team in the org. */
14: export type TeamIds = "all" | readonly string[];
15: 
16: /**
17:  * What a Member sees (`covered`) and where they act as a Lead (`led`). The two are separate:
18:  * seeing everything never implies leading everything.
19:  */
20: export type EventScope = { covered: TeamIds; led: TeamIds };
21: 
22: /** Reads a user's Event Scope with `sql`, a connection or a transaction. */
23: async function readEventScope(
24:   sql: Sql | TransactionSql,
25:   orgId: string,
26:   userId: string,
27: ): Promise<EventScope> {
28:   const [row] = await sql<{ covered: string[] | null; led: string[] | null }[]>`
29:     SELECT covered_team_ids(${orgId}, ${userId}) AS covered,
30:       led_team_ids(${orgId}, ${userId}) AS led`;
31:   if (!row) throw new Error("scope query returned no row");
32:   return { covered: row.covered ?? "all", led: row.led ?? "all" };
33: }
34: 
35: /**
36:  * A user's Event Scope in an org. Owners cover and lead every team; Unscoped Staff cover
37:  * every team and lead none; Scoped Staff cover the subtrees of their teams and lead the
38:  * subtrees of the teams where they are Lead. A non-member covers and leads nothing.
39:  * Resolved once per request by `requireMember`, and from an order's org outside `/orgs`.
40:  */
41: export async function resolveEventScope(orgId: string, userId: string): Promise<EventScope> {
42:   return readEventScope(db(), orgId, userId);
43: }
44: 
45: /**
46:  * The user's Event Scope, held still for the rest of `tx`: the team tree is locked shared
47:  * (tree changes wait) and the user's org membership row for share (role and Team
48:  * Membership changes for them wait). Call it before locking any event row, the same order
49:  * team changes take, so the two can't deadlock.
50:  */
51: export async function lockEventScope(
52:   tx: TransactionSql,
53:   orgId: string,
54:   userId: string,
55: ): Promise<EventScope> {
56:   await lockTeamTree(tx, orgId, true);
57:   await tx`SELECT 1 FROM org_members WHERE org_id = ${orgId} AND user_id = ${userId} FOR SHARE`;
58:   return readEventScope(tx, orgId, userId);
59: }
60: 
61: /**
62:  * `AND <the event is covered>` for a list query over events, or nothing when the scope
63:  * covers everything. `eventsAlias` names the events table in the query, if aliased.
64:  */
65: e
… [2175 more characters truncated]
```

</details>

**Tool call: `read`**

```json
{
  "path": "db/schema/functions/teams.sql"
}
```

<details><summary>Tool result</summary>

```
Read file db/schema/functions/teams.sql, lines 1-45
1: -- Event Scope (ADR 0003). Both functions return the team ids whose events the user Covers
2: -- or Leads in one org, with every descendant of their teams included, or NULL for "every
3: -- team". Events with no team are Covered by everyone and Led by nobody; callers add that.
4: 
5: -- The subtrees of the user's teams in the org, optionally only where they are `lead`.
6: -- Teams nest at most 5 levels, so the walk stops at 5.
7: CREATE OR REPLACE FUNCTION team_subtree_ids(p_org uuid, p_user uuid, p_leads_only boolean)
8: RETURNS uuid[] LANGUAGE sql STABLE AS $$
9:   WITH RECURSIVE down AS (
10:     SELECT tm.team_id AS id, 1 AS level FROM team_members tm
11:     WHERE tm.org_id = p_org AND tm.user_id = p_user AND (NOT p_leads_only OR tm.role = 'lead')
12:     UNION
13:     SELECT t.id, down.level + 1 FROM teams t JOIN down ON t.parent_team_id = down.id
14:     WHERE down.level < 5
15:   )
16:   SELECT coalesce(array_agg(DISTINCT id), '{}') FROM down
17: $$;
18: 
19: -- What the user sees: NULL (every team) for Owners and for Staff in no team (Unscoped
20: -- Staff), otherwise the subtrees of every team they belong to. Non-members get '{}'.
21: CREATE OR REPLACE FUNCTION covered_team_ids(p_org uuid, p_user uuid)
22: RETURNS uuid[] LANGUAGE sql STABLE AS $$
23:   SELECT CASE
24:     WHEN m.role IS NULL THEN '{}'::uuid[]
25:     WHEN m.role = 'owner' THEN NULL
26:     WHEN NOT EXISTS (
27:       SELECT 1 FROM team_members WHERE org_id = p_org AND user_id = p_user
28:     ) THEN NULL
29:     ELSE team_subtree_ids(p_org, p_user, false)
30:   END
31:   FROM (SELECT (SELECT role FROM org_members WHERE org_id = p_org AND user_id = p_user) AS role) m
32: $$;
33: 
34: -- Where the user acts as a Lead: NULL (every team) for Owners, otherwise the subtrees of
35: -- the teams they lead. Unscoped Staff lead nothing: seeing everything never implies
36: -- leading everything.
37: CREATE OR REPLACE FUNCTION led_team_ids(p_org uuid, p_user uuid)
38: RETURNS uuid[] LANGUAGE sql STABLE AS $$
39:   SELECT CASE
40:     WHEN m.role IS NULL THEN '{}'::uuid[]
41:     WHEN m.role = 'owner' THEN NULL
42:     ELSE team_subtree_ids(p_org, p_user, true)
43:   END
44:   FROM (SELECT (SELECT role FROM org_members WHERE org_id = p_org AND user_id = p_user) AS role) m
45: $$;
```

</details>

**Tool call: `read`**

```json
{
  "path": "src/lib/teams/teams.ts"
}
```

<details><summary>Tool result</summary>

```
Read file src/lib/teams/teams.ts, lines 1-270
1: import type { TransactionSql } from "postgres";
2: import { db } from "../../db/client.ts";
3: import { afterCursor, sortKey } from "../../db/pagination.ts";
4: import { buildPage, type Page, type PageRequest } from "../pagination.ts";
5: 
6: /** Teams nest at most this many levels; a root team is level 1. */
7: export const MAX_TEAM_DEPTH = 5;
8: 
9: /** A Team as returned by the API. */
10: export type Team = { id: string; name: string; parent_team_id: string | null; created_at: string };
11: 
12: type TeamRow = { id: string; name: string; parent_team_id: string | null; created_at: Date };
13: 
14: const toTeam = (row: TeamRow): Team => ({
15:   id: row.id,
16:   name: row.name,
17:   parent_team_id: row.parent_team_id,
18:   created_at: row.created_at.toISOString(),
19: });
20: 
21: /**
22:  * Serializes changes to one org's team tree. Tree changes (create, move, delete) take it
23:  * exclusively; Team Membership changes take it shared, so the tree can't move under a
24:  * Lead's permission check. Transaction-scoped: released at commit or rollback.
25:  */
26: export async function lockTeamTree(tx: TransactionSql, orgId: string, shared = false) {
27:   const key = `teams:${orgId}`;
28:   if (shared) await tx`SELECT pg_advisory_xact_lock_shared(hashtextextended(${key}, 0))`;
29:   else await tx`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
30: }
31: 
32: /** The team and its ancestors' ids, the team first. Empty if it isn't a team of this org. */
33: export async function ancestorsOrSelf(
34:   tx: TransactionSql,
35:   orgId: string,
36:   teamId: string,
37: ): Promise<string[]> {
38:   const rows = await tx<{ id: string }[]>`
39:     WITH RECURSIVE up AS (
40:       SELECT id, parent_team_id, 1 AS level FROM teams WHERE id = ${teamId} AND org_id = ${orgId}
41:       UNION ALL
42:       SELECT t.id, t.parent_team_id, up.level + 1 FROM teams t JOIN up ON t.id = up.parent_team_id
43:       WHERE up.level < ${MAX_TEAM_DEPTH + 1}
44:     )
45:     SELECT id FROM up ORDER BY level`;
46:   return rows.map((row) => row.id);
47: }
48: 
49: /** True when the user is Lead of any of these teams. */
50: export async function leadsAnyOf(
51:   tx: TransactionSql,
52:   userId: string,
53:   teamIds: readonly string[],
54: ): Promise<boolean> {
55:   if (teamIds.length === 0) return false;
56:   const [row] = await tx`
57:     SELECT 1 FROM team_members
58:     WHERE user_id = ${userId} AND role = 'lead' AND team_id = ANY(${teamIds}::uuid[])
59:     LIMIT 1`;
60:   return row !== undefined;
61: }
62: 
63: /**
64:  * The caller's current org role (null if no longer a Member), locked so a concurrent
65:  * demotion or removal waits until this tree change commits.
66:  */
67: async function currentRole(tx: TransactionSql, orgId: string, userId: string) {
68:   const [row] = await tx<{ role: "owner" | "staff" }[]>`
69:     SELECT role FROM org_members WHERE org_id = ${orgId} AND user_id = ${userI
… [9186 more characters truncated]
```

</details>

**Tool call: `read`**

```json
{
  "path": "src/lib/teams/members.ts"
}
```

<details><summary>Tool result</summary>

```
Read file src/lib/teams/members.ts, lines 1-168
1: import type { TransactionSql } from "postgres";
2: import { db } from "../../db/client.ts";
3: import { afterCursor, sortKey } from "../../db/pagination.ts";
4: import { toUser, type User, type UserRow } from "../auth/users.ts";
5: import { buildPage, type Page, type PageRequest } from "../pagination.ts";
6: import { ancestorsOrSelf, leadsAnyOf, lockTeamTree } from "./teams.ts";
7: 
8: export type TeamRole = "lead" | "member";
9: 
10: /** A Team Membership as listed under a team. */
11: export type TeamMember = { user: User; role: TeamRole };
12: 
13: type TeamMemberRow = UserRow & { role: TeamRole };
14: 
15: const toTeamMember = (row: TeamMemberRow): TeamMember => ({
16:   user: toUser(row),
17:   role: row.role,
18: });
19: 
20: /** A page of a team's members, in the order they joined it. */
21: export async function listTeamMembers(
22:   teamId: string,
23:   page: PageRequest,
24:   scope: string,
25: ): Promise<Page<TeamMember>> {
26:   const sql = db();
27:   const rows = await sql<(TeamMemberRow & { sort_us: number })[]>`
28:     SELECT u.id, u.email, u.name, u.created_at, m.role, ${sortKey(sql, "m.created_at")}
29:     FROM team_members m JOIN users u ON u.id = m.user_id
30:     WHERE m.team_id = ${teamId} ${afterCursor(sql, page.after, "m", "user_id")}
31:     ORDER BY m.created_at, m.user_id
32:     LIMIT ${page.limit + 1}`;
33:   const built = buildPage(rows, page.limit, scope);
34:   return { next_cursor: built.next_cursor, items: built.items.map(toTeamMember) };
35: }
36: 
37: /**
38:  * Starts a Team Membership change: takes the team tree lock shared (so no team moves while
39:  * we judge the Subtree), then locks the caller's and the target's `org_members` rows in
40:  * user id order. The target's lock serializes every change to their memberships, so two
41:  * Leads can't each remove them from one of their last two teams. Returns the current org
42:  * roles (null when not a Member) and whether the team still exists in this org.
43:  */
44: async function lockMembershipChange(
45:   tx: TransactionSql,
46:   orgId: string,
47:   teamId: string,
48:   actorId: string,
49:   userId: string,
50: ) {
51:   await lockTeamTree(tx, orgId, true);
52:   const rows = await tx<{ user_id: string; role: "owner" | "staff" }[]>`
53:     SELECT user_id, role FROM org_members
54:     WHERE org_id = ${orgId} AND user_id IN (${actorId}, ${userId})
55:     ORDER BY user_id
56:     FOR UPDATE`;
57:   const roleOf = (id: string) => rows.find((row) => row.user_id === id)?.role ?? null;
58:   const [team] = await tx`SELECT 1 FROM teams WHERE id = ${teamId} AND org_id = ${orgId}`;
59:   return { actor: roleOf(actorId), target: roleOf(userId), teamExists: team !== undefined };
60: }
61: 
62: /** How many teams of this org the user belongs to. */
63: async function teamCount(tx: TransactionSql, orgId: string, userId: string): Promise<number> {
64:   const [row] = await tx<{ teams: number }[]>`
65:     SE
… [4635 more characters truncated]
```

</details>

**Tool call: `read`**

```json
{
  "path": "db/schema/functions/webhooks.sql"
}
```

<details><summary>Tool result</summary>

```
Read file db/schema/functions/webhooks.sql, lines 1-56
1: -- Whether a Webhook receives an occurrence of `p_type` for Event `p_event_id` (null for
2: -- an occurrence with no Event). This is the one place that chooses webhooks for a
3: -- Delivery (ADR 0002, ADR 0003):
4: --
5: -- - An Org Webhook receives every occurrence it subscribes to.
6: -- - A Lead Webhook receives only occurrences for an Event its creator leads right now: the
7: --   Event's team is in the Subtree of a team where the creator holds a `lead` Team
8: --   Membership. That reach comes from Team Memberships alone, not `led_team_ids`, which
9: --   is every team for Owners, so a Lead Webhook doesn't widen if its creator becomes an
10: --   Owner. A creator who leaves the org loses their Team Memberships, and so the reach.
11: --   An Event with no team, or a null Event, matches none.
12: --
13: -- It runs as each Delivery is inserted, in the action's transaction (ADR 0002, ADR 0003).
14: CREATE OR REPLACE FUNCTION webhook_receives(w webhooks, p_type text, p_event_id uuid)
15: RETURNS boolean
16: LANGUAGE sql STABLE AS $$
17:   SELECT p_type = ANY(w.events)
18:     AND (w.kind = 'org' OR (w.kind = 'lead' AND EXISTS (
19:       SELECT 1 FROM events e
20:       WHERE e.id = p_event_id AND e.org_id = w.org_id
21:         AND e.team_id = ANY(team_subtree_ids(w.org_id, w.created_by, true)))));
22: $$;
23: 
24: -- Queues one Delivery per subscribed Webhook of the org for one occurrence. Call it inside
25: -- the transaction of the action that caused it (payment, refund, check-in, promotion,
26: -- cancellation), so the Delivery exists if and only if the action commits. `p_data` is the
27: -- body's `data` (never ticket codes). Every Delivery of the occurrence carries one `id`
28: -- and one `created_at`. Returns how many Deliveries were queued.
29: CREATE OR REPLACE FUNCTION enqueue_webhook_deliveries(
30:   p_org_id uuid, p_event_id uuid, p_type text, p_data jsonb)
31: RETURNS integer
32: LANGUAGE plpgsql AS $$
33: DECLARE
34:   occurrence uuid := gen_random_uuid();
35:   body text;
36:   queued integer;
37: BEGIN
38:   body := json_build_object(
39:     'id', occurrence,
40:     'type', p_type,
41:     'created_at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
42:     'data', p_data)::text;
43: 
44:   INSERT INTO webhook_deliveries (webhook_id, occurrence_id, type, body)
45:   SELECT w.id, occurrence, p_type, body
46:   FROM webhooks w
47:   WHERE w.org_id = p_org_id AND webhook_receives(w, p_type, p_event_id);
48:   GET DIAGNOSTICS queued = ROW_COUNT;
49: 
50:   -- Wakes the worker straight away; it also polls, so a lost notification only delays.
51:   IF queued > 0 THEN
52:     PERFORM pg_notify('webhook_deliveries', '');
53:   END IF;
54:   RETURN queued;
55: END;
56: $$;
```

</details>

**Tool call: `read`**

```json
{
  "path": "src/lib/refunds/refund-order.ts"
}
```

<details><summary>Tool result</summary>

```
Read file src/lib/refunds/refund-order.ts, lines 1-231
1: import type { TransactionSql } from "postgres";
2: import { createHash } from "node:crypto";
3: import { db, type Sql } from "../../db/client.ts";
4: import {
5:   coveredEventsCondition,
6:   type EventScope,
7:   ledEventsCondition,
8:   lockEventScope,
9: } from "../events/scope.ts";
10: import {
11:   type Order,
12:   ORDER_COLUMNS,
13:   type OrderItem,
14:   type OrderRow,
15:   type OrderStatus,
16:   toOrder,
17: } from "../orders/orders.ts";
18: import { idSchema } from "../validation.ts";
19: 
20: /** The idempotency keyspace of this endpoint (keys are scoped per user and endpoint). */
21: const ENDPOINT = "refund_order";
22: 
23: /** A Refund as returned by the API. Its id is the id of its `refund` ledger entry. */
24: export type Refund = {
25:   id: string;
26:   order_id: string;
27:   amount_cents: number;
28:   ticket_ids: string[];
29:   created_at: string;
30: };
31: 
32: /** The `{refund, order}` body of a refund, also the `data` of `order.refunded`. */
33: export type RefundResponse = { refund: Refund; order: Order };
34: 
35: /** `not_found` unless the Event Scope covers the order's event, `forbidden` unless it Leads it. */
36: type RefundAccess = "ok" | "not_found" | "forbidden";
37: 
38: /**
39:  * Reads `RefundAccess` with `sql`. With `lock`, the order's event row is locked for share,
40:  * so a move of the event waits for the refund (lock order: tree, org_members, event).
41:  */
42: async function readRefundAccess(
43:   sql: Sql | TransactionSql,
44:   scope: EventScope,
45:   orgId: string,
46:   orderId: string,
47:   lock: boolean,
48: ): Promise<RefundAccess> {
49:   const [row] = await sql<{ led: boolean }[]>`
50:     SELECT (TRUE ${ledEventsCondition(sql, scope, "e")}) AS led
51:     FROM orders o JOIN events e ON e.id = o.event_id
52:     WHERE o.id = ${orderId} AND e.org_id = ${orgId} ${coveredEventsCondition(sql, scope, "e")}
53:     ${lock ? sql`FOR SHARE OF e` : sql``}`;
54:   if (!row) return "not_found";
55:   return row.led ? "ok" : "forbidden";
56: }
57: 
58: /**
59:  * Whether the caller may refund the `orderId` Order of `orgId`, with the request's Event
60:  * Scope. Routes call it before the body or Idempotency-Key is read, for 404 → 403 → 400;
61:  * `refundOrder` checks again under a locked scope.
62:  */
63: export async function refundAccess(
64:   scope: EventScope,
65:   orgId: string,
66:   orderId: string,
67: ): Promise<RefundAccess> {
68:   return readRefundAccess(db(), scope, orgId, orderId, false);
69: }
70: 
71: export type RefundOrderInput = {
72:   orgId: string;
73:   orderId: string;
74:   userId: string;
75:   idempotencyKey: string;
76:   /** The requested ticket ids as sent; repeats count once. */
77:   ticketIds: readonly string[];
78: };
79: 
80: export type RefundOrderFailure =
81:   | "not_found"
82:   | "forbidden"
83:   | "validation_error"
84:   | "invalid_order_state"
85:   | "already_refunded"
86:   | "ticket_check
… [8201 more characters truncated]
```

</details>

**Tool call: `read`**

```json
{
  "path": "src/lib/http/require-member.ts"
}
```

<details><summary>Tool result</summary>

```
Read file src/lib/http/require-member.ts, lines 1-37
1: import type { Context } from "hono";
2: import { createMiddleware } from "hono/factory";
3: import type { AuthEnv } from "./require-auth.ts";
4: import { type EventScope, resolveEventScope } from "../events/scope.ts";
5: import { findRole, type Role } from "../orgs/orgs.ts";
6: import { parseId } from "../validation.ts";
7: import { ApiError } from "./errors.ts";
8: 
9: export type MemberEnv = AuthEnv & {
10:   Variables: { orgId: string; role: Role; eventScope: EventScope };
11: };
12: 
13: /**
14:  * The shared tenant access check for every route under `/api/orgs/:orgId`, mounted once in
15:  * `src/app.ts` after `requireAuth`. A missing org and a non-Member get the same 404, so nobody learns that
16:  * another tenant's org exists. Handlers read `c.var.orgId`, `c.var.role` and `c.var.eventScope`.
17:  */
18: export const requireMember = createMiddleware<MemberEnv>(async (c, next) => {
19:   const orgId = parseId(c.req.param("orgId"));
20:   const role = orgId ? await findRole(orgId, c.var.user.id) : null;
21:   if (!orgId || !role) throw new ApiError("not_found", "Organization not found.");
22:   c.set("orgId", orgId);
23:   c.set("role", role);
24:   // Resolved once per request (ADR 0003); event lookups and lists apply it.
25:   c.set("eventScope", await resolveEventScope(orgId, c.var.user.id));
26:   await next();
27: });
28: 
29: /**
30:  * 403 `forbidden` unless the caller is an Owner. Call it inside the handler after any 404
31:  * for path resources and before reading the body, to keep 404 → 403 → 400.
32:  */
33: export function assertOwner(c: Context<MemberEnv>): void {
34:   if (c.var.role !== "owner") {
35:     throw new ApiError("forbidden", "Only owners can do this.");
36:   }
37: }
```

</details>

**Tool call: `grep`**

```json
{
  "pattern": "findEventInScope|orgEvent|lockEventScope",
  "path": "src"
}
```

<details><summary>Tool result</summary>

```
Found 48 matches
/Users/main/Code/antler-hackathon-2026/gatehouse-wt/17-docs/src/app.ts:
  Line 12: import { orgEventRoutes } from "./routes/events.ts";

  Line 79:   app.route("/api", orgEventRoutes);


/Users/main/Code/antler-hackathon-2026/gatehouse-wt/17-docs/src/lib/covers/covers.ts:
  Line 3: import { coveredEventsCondition, lockEventScope } from "../events/scope.ts";

  Line 19:  * cancelled Event's cover is frozen. `lockEventScope` keeps it in step with moves.

  Line 29:     const scope = await lockEventScope(tx, orgId, actorId);


/Users/main/Code/antler-hackathon-2026/gatehouse-wt/17-docs/src/lib/events/events.ts:
  Line 10:   lockEventScope,

  Line 128:  * `team_id`. Their Event Scope is read under `lockEventScope`, so it can't change before

  Line 142:       const scope = await lockEventScope(tx, orgId, actorId);

  Line 182:  * the event up again under `lockEventScope` in their own transaction.

  Line 184: export async function findEventInScope(

  Line 210:  * times (and can hit a DST gap). The actor's Event Scope is read under `lockEventScope` and

  Line 224:       const scope = await lockEventScope(tx, orgId, actorId);

  Line 270:  * step with cancellation and ticket type changes, and `lockEventScope` with moves.

  Line 278:     const scope = await lockEventScope(tx, orgId, actorId);

  Line 314:     const scope = await lockEventScope(tx, orgId, actorId);


/Users/main/Code/antler-hackathon-2026/gatehouse-wt/17-docs/src/routes/events.ts:
  Line 7:   findEventInScope,

  Line 32: export const orgEventRoutes = new Hono<MemberEnv>();

  Line 63: orgEventRoutes.post("/orgs/:orgId/events", async (c) => {

  Line 78: orgEventRoutes.get("/orgs/:orgId/events", async (c) => {

  Line 87:  * (ADR 0003) is applied through `findEventInScope` and nowhere else.

  Line 89: export async function orgEvent(c: Context<MemberEnv>) {

  Line 91:   const event = eventId ? await findEventInScope(c.var.eventScope, c.var.orgId, eventId) : null;

  Line 96: orgEventRoutes.get("/orgs/:orgId/events/:eventId", async (c) => {

  Line 97:   const event = await orgEvent(c);

  Line 105: orgEventRoutes.patch("/orgs/:orgId/events/:eventId", async (c) => {

  Line 106:   const event = await orgEvent(c);

  Line 133: orgEventRoutes.post("/orgs/:orgId/events/:eventId/publish", async (c) => {

  Line 134:   const event = await orgEvent(c);

  Line 146: orgEventRoutes.post("/orgs/:orgId/events/:eventId/cancel", async (c) => {

  Line 147:   const event = await orgEvent(c);


/Users/main/Code/antler-hackathon-2026/gatehouse-wt/17-docs/src/lib/events/scope.ts:
  Line 7:  * `findEventInScope` (src/lib/events/events.ts), and every org list of events, orders or

  Line 51: export async function lockEventScope(


/Users/main/Code/antler-hackathon-2026/gatehouse-wt/17-docs/src/lib/events/ticket-types.ts:
  Line 3: import { coveredEventsCondition, lockEventScope } from "./scope.ts";

  Line 94:  * org or the actor doesn't Cover it. The actor's scope is held by `lockEve
… [1140 more characters truncated]
```

</details>

**Tool call: `read`**

```json
{
  "path": "SPEC-ADDENDUM-A.md"
}
```

<details><summary>Tool result</summary>

```
Read file SPEC-ADDENDUM-A.md, lines 1-75
1: # Addendum A: Teams
2: 
3: Dec 5, 2026 · @Pierre
4: 
5: Organizations can now be split into nested teams, and permissions inherit down the tree. This addendum is part of the scored spec, and everything in the original spec still applies unless this addendum changes it.
6: 
7: ## New endpoints
8: 
9: | Method and path | Who | Body | Success |
10: | --- | --- | --- | --- |
11: | `POST /api/orgs/{orgId}/teams` | See "Managing teams" | `name`, `parent_team_id` (optional) | `201 {team}` |
12: | `GET /api/orgs/{orgId}/teams` | Any org member | (none) | `200` paginated list of teams, each with `id`, `name` and `parent_team_id` |
13: | `PATCH /api/orgs/{orgId}/teams/{teamId}` | Org owner | `name`, `parent_team_id` (either, or both) | `200 {team}` |
14: | `DELETE /api/orgs/{orgId}/teams/{teamId}` | Org owner | (none) | `204` |
15: | `GET /api/orgs/{orgId}/teams/{teamId}/members` | Any org member | (none) | `200` paginated list of `{user, role}` |
16: | `POST /api/orgs/{orgId}/teams/{teamId}/members` | See "Managing teams" | `user_id`, `role` (`lead` or `member`) | `201 {team_id, user, role}` |
17: | `DELETE /api/orgs/{orgId}/teams/{teamId}/members/{userId}` | See "Managing teams" | (none) | `204` |
18: 
19: Events gain an optional `team_id`, settable on create and update, and returned on every event object. A null `team_id` means the event belongs to no team.
20: 
21: ## Words used below
22: 
23: - A team's **subtree** is the team itself plus all of its descendants.
24: - A user **covers** an event if the event has no team, or if its team is in the subtree of any team the user belongs to.
25: - A user **leads** an event if its team is in the subtree of a team where they are `lead`. Nobody leads an event that has no team.
26: 
27: ## Permission rules
28: 
29: 1. A user must already be an org member to join a team. Otherwise 404.
30: 2. Org owners keep full access to everything, as before. Owners can also belong to teams, which changes nothing for them.
31: 3. Org staff who belong to **no** team keep their current access to every event in the org.
32: 4. Org staff who belong to **at least one** team can only see and manage events they cover.
33: 5. A team `lead` can additionally issue refunds, view the ledger and manage webhooks, but only for events they lead (see "Leads" below).
34: 6. A team `member` has the same event access as org staff, limited by rule 4.
35: 7. Access never flows up or sideways. A member of `Toronto > Music` cannot see events owned by `Toronto` or `Toronto > Sports`.
36: 8. Events a staff member can't see are 404 for them, not 403, on every route that takes an event or something inside it (orders, tickets, check-in, attendees, CSV, covers). Event lists, attendee lists, order lists, the ledger and CSV exports are all filtered by the same rule.
37: 9. Public routes, and buyers' access to their own orders and tickets, are not affected by teams.
38: 
39: ## Managing teams
40: 
41: - Only org own
… [2862 more characters truncated]
```

</details>

**Tool call: `read`**

```json
{
  "path": "src/lib/webhooks/webhooks.ts"
}
```

<details><summary>Tool result</summary>

```
Read file src/lib/webhooks/webhooks.ts, lines 1-157
1: import { randomBytes } from "node:crypto";
2: import { db, type Sql } from "../../db/client.ts";
3: import { afterCursor, sortKey } from "../../db/pagination.ts";
4: import { buildPage, type Page, type PageRequest } from "../pagination.ts";
5: 
6: /** The occurrence types a Webhook can subscribe to (SPEC "Event types"). */
7: export const WEBHOOK_EVENT_TYPES = [
8:   "order.paid",
9:   "order.refunded",
10:   "ticket.checked_in",
11:   "waitlist.promoted",
12:   "event.cancelled",
13: ] as const;
14: 
15: export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];
16: 
17: /** `org` for a Webhook an Owner created, `lead` for one a non-owner Lead created. */
18: export type WebhookKind = "org" | "lead";
19: 
20: /** A Webhook as returned by the API: never with its secret. */
21: export type Webhook = {
22:   id: string;
23:   org_id: string;
24:   url: string;
25:   events: string[];
26:   kind: WebhookKind;
27:   created_by: string;
28:   created_at: string;
29: };
30: 
31: type WebhookRow = Omit<Webhook, "created_at"> & { created_at: Date };
32: 
33: const WEBHOOK_COLUMNS = ["id", "org_id", "url", "events", "kind", "created_by", "created_at"];
34: 
35: const toWebhook = (row: WebhookRow): Webhook => ({
36:   ...row,
37:   created_at: row.created_at.toISOString(),
38: });
39: 
40: /** A Webhook secret: 256 random bits, hex, prefixed so it is easy to spot if leaked. */
41: const newSecret = () => `whsec_${randomBytes(32).toString("hex")}`;
42: 
43: export type CreateWebhookInput = {
44:   orgId: string;
45:   createdBy: string;
46:   kind: WebhookKind;
47:   url: string;
48:   events: readonly WebhookEventType[];
49: };
50: 
51: /** Registers a Webhook and returns it with its secret, which is shown only this once. */
52: export async function createWebhook(
53:   input: CreateWebhookInput,
54: ): Promise<{ webhook: Webhook; secret: string }> {
55:   const secret = [redacted]
56:   const sql = db();
57:   const [row] = await sql<WebhookRow[]>`
58:     INSERT INTO webhooks (org_id, created_by, kind, url, events, secret)
59:     VALUES (${input.orgId}, ${input.createdBy}, ${input.kind}, ${input.url},
60:       ${[...input.events]}::text[], ${secret})
61:     RETURNING ${sql(WEBHOOK_COLUMNS)}`;
62:   if (!row) throw new Error("webhook insert returned no row");
63:   return { webhook: toWebhook(row), secret };
64: }
65: 
66: /**
67:  * Whose Webhooks a caller may see and delete: an Owner sees every Webhook of the org, a
68:  * Lead only the Lead Webhooks they created, not an Org Webhook they made before being
69:  * demoted.
70:  */
71: export type WebhookViewer = { owner: true } | { owner: false; leadId: string };
72: 
73: const visibleTo = (sql: Sql, viewer: WebhookViewer) =>
74:   viewer.owner ? sql`` : sql`AND created_by = ${viewer.leadId} AND kind = 'lead'`;
75: 
76: /** A page of the Webhooks of an Organization that `viewer` sees, oldest first. */
77: export async function listWebh
… [3069 more characters truncated]
```

</details>

**Tool call: `read`**

```json
{
  "path": "src/routes/webhooks.ts"
}
```

<details><summary>Tool result</summary>

```
Read file src/routes/webhooks.ts, lines 1-104
1: import { type Context, Hono } from "hono";
2: import { z } from "zod";
3: import type { MemberEnv } from "../lib/http/require-member.ts";
4: import { readJson } from "../lib/http/body.ts";
5: import { ApiError } from "../lib/http/errors.ts";
6: import { parsePageQuery } from "../lib/pagination.ts";
7: import { parseId } from "../lib/validation.ts";
8: import { isRegistrableUrl, MAX_URL_LENGTH, parseWebhookUrl } from "../lib/webhooks/destination.ts";
9: import {
10:   createWebhook,
11:   deleteWebhook,
12:   listDeliveryAttempts,
13:   listWebhooks,
14:   WEBHOOK_EVENT_TYPES,
15:   webhookExists,
16:   type WebhookViewer,
17: } from "../lib/webhooks/webhooks.ts";
18: 
19: /**
20:  * Webhook routes, under `/orgs/:orgId/webhooks`, for Owners and Leads (DECISIONS "Teams").
21:  * Auth and the Member check are mounted in src/app.ts.
22:  */
23: export const webhookRoutes = new Hono<MemberEnv>();
24: 
25: /**
26:  * The caller as a WebhookViewer, or 403: Owners see every Webhook, Leads (a `lead` Team
27:  * Membership, whether or not their teams have Events) their own Lead Webhooks. Other
28:  * Staff, Unscoped Staff included, lead nothing.
29:  */
30: function webhookViewer(c: Context<MemberEnv>): WebhookViewer {
31:   if (c.var.role === "owner") return { owner: true };
32:   const { led } = c.var.eventScope;
33:   // A non-owner's led Subtrees include each team they lead, so non-empty means a Lead.
34:   if (led !== "all" && led.length > 0) return { owner: false, leadId: c.var.user.id };
35:   throw new ApiError("forbidden", "Only owners and team leads can manage webhooks.");
36: }
37: 
38: const createWebhookBody = z.object({
39:   url: z
40:     .string()
41:     .max(MAX_URL_LENGTH)
42:     .refine((url) => parseWebhookUrl(url) !== null, "url must be an http or https URL."),
43:   events: z
44:     .array(z.enum(WEBHOOK_EVENT_TYPES))
45:     .min(1)
46:     .max(WEBHOOK_EVENT_TYPES.length * 4)
47:     .transform((events) => [...new Set(events)]),
48: });
49: 
50: webhookRoutes.post("/orgs/:orgId/webhooks", async (c) => {
51:   const viewer = webhookViewer(c);
52:   const body = await readJson(c.req.raw, createWebhookBody);
53:   const url = parseWebhookUrl(body.url);
54:   if (!url || !(await isRegistrableUrl(url))) {
55:     throw new ApiError("validation_error", "url must not point at a private address.");
56:   }
57:   const created = await createWebhook({
58:     orgId: c.var.orgId,
59:     createdBy: c.var.user.id,
60:     kind: viewer.owner ? "org" : "lead",
61:     url: body.url,
62:     events: body.events,
63:   });
64:   return c.json(created, 201);
65: });
66: 
67: webhookRoutes.get("/orgs/:orgId/webhooks", async (c) => {
68:   const viewer = webhookViewer(c);
69:   const scope = `webhooks:${c.var.orgId}${viewer.owner ? "" : `:lead:${viewer.leadId}`}`;
70:   const page = parsePageQuery(c.req.query(), scope);
71:   return c.json(await listWebhooks(c.var.orgId, viewer, page, scope));
72: }
… [1445 more characters truncated]
```

</details>

**Tool call: `read`**

```json
{
  "path": "db/schema/functions/waitlist.sql"
}
```

<details><summary>Tool result</summary>

```
Read file db/schema/functions/waitlist.sql, lines 1-99
1: -- An ISO-8601 UTC timestamp with milliseconds, as JavaScript's toISOString writes it.
2: CREATE OR REPLACE FUNCTION iso_utc(p_at timestamptz) RETURNS text
3: LANGUAGE sql IMMUTABLE AS $$
4:   SELECT to_char(p_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
5: $$;
6: 
7: -- Promotion (ADR 0001): fills a Ticket Type's remaining units from its Waitlist, first
8: -- come first served. Each person promoted is removed from the line and gets an Order for
9: -- one Ticket at today's price, held for ORDER_HOLD_SECONDS (the `gatehouse.order_hold_seconds`
10: -- setting every app connection carries). A free one is paid at once with its Ticket issued,
11: -- like any free order. Each fires `waitlist.promoted`, and a free one `order.paid` too.
12: -- Returns how many people were promoted.
13: --
14: -- Call it in the transaction of every Release, after the units are released, so a released
15: -- unit goes straight from one Hold to the next and is never on public sale while anyone is
16: -- waiting. Filling `remaining` rather than counting released units makes every caller the
17: -- same: one person per free unit, and units go on sale only when the line is empty.
18: --
19: -- It ignores the sales window and the person's other orders (DECISIONS.md), and promotes
20: -- nobody unless the event is published and hasn't started.
21: --
22: -- Locks: the ticket type row (callers already hold it: types before Waitlist rows), then
23: -- the line. Joins and leaves lock the ticket type row too, so the line can't change under it.
24: CREATE OR REPLACE FUNCTION promote_from_waitlist(p_ticket_type_id uuid) RETURNS integer
25: LANGUAGE plpgsql AS $$
26: DECLARE
27:   -- 600 is config.ts's default, for connections that aren't the app's (psql, say).
28:   hold_seconds integer :=
29:     coalesce(nullif(current_setting('gatehouse.order_hold_seconds', true), ''), '600')::integer;
30:   tt record;
31:   entry record;
32:   free boolean;
33:   new_order orders;
34:   order_json jsonb;
35:   promoted integer := 0;
36: BEGIN
37:   SELECT t.id, t.event_id, t.price_cents, t.quantity - t.sold - t.held AS remaining,
38:     e.org_id, e.status = 'published' AND e.starts_at > now() AS open
39:   INTO tt
40:   FROM ticket_types t JOIN events e ON e.id = t.event_id
41:   WHERE t.id = p_ticket_type_id
42:   FOR UPDATE OF t;
43:   IF NOT FOUND OR NOT tt.open OR tt.remaining <= 0 THEN
44:     RETURN 0;
45:   END IF;
46:   free := tt.price_cents = 0;
47: 
48:   FOR entry IN
49:     SELECT w.id, w.user_id, u.email, u.name
50:     FROM waitlist_entries w JOIN users u ON u.id = w.user_id
51:     WHERE w.ticket_type_id = p_ticket_type_id
52:     ORDER BY w.seq
53:     LIMIT tt.remaining
54:     FOR UPDATE OF w
55:   LOOP
56:     DELETE FROM waitlist_entries WHERE id = entry.id;
57: 
58:     IF free THEN
59:       UPDATE ticket_types SET sold = sold + 1, updated_at = now() WHERE id = tt.id;
60:     ELSE
61:       UPDATE ticket_
… [1903 more characters truncated]
```

</details>

**Tool call: `read`**

```json
{
  "path": "src/lib/events/events.ts",
  "offset": 125,
  "limit": 225
}
```

<details><summary>Tool result</summary>

```
Read file src/lib/events/events.ts, lines 125-349
125: 
126: /**
127:  * Creates a draft Event in an Organization on behalf of `actorId`, who must Cover
128:  * `team_id`. Their Event Scope is read under `lockEventScope`, so it can't change before
129:  * the insert commits. A team deleted meanwhile is `team_not_found`, as if it had never
130:  * existed.
131:  */
132: export async function createEvent(
133:   orgId: string,
134:   actorId: string,
135:   input: CreateEventInput,
136: ): Promise<CreateEventResult> {
137:   const resolved = resolveSchedule(input);
138:   if (!resolved.ok) return resolved;
139:   const s = resolved.schedule;
140:   try {
141:     return await db().begin(async (tx): Promise<CreateEventResult> => {
142:       const scope = await lockEventScope(tx, orgId, actorId);
143:       if (!coversTeam(scope, input.team_id)) return { ok: false, code: "forbidden" };
144:       const [row] = await tx<EventRow[]>`
145:         INSERT INTO events (org_id, title, description, timezone,
146:           starts_at_local, ends_at_local, starts_at, ends_at, team_id)
147:         VALUES (${orgId}, ${input.title}, ${input.description}, ${s.timezone},
148:           ${s.starts_at_local}, ${s.ends_at_local}, ${s.starts_at}, ${s.ends_at},
149:           ${input.team_id})
150:         RETURNING ${tx(EVENT_COLUMNS)}`;
151:       if (!row) throw new Error("event insert returned no row");
152:       return { ok: true, event: toEvent(row) };
153:     });
154:   } catch (error) {
155:     if (isMissingTeam(error)) return { ok: false, code: "team_not_found" };
156:     throw error;
157:   }
158: }
159: 
160: /** A page of an Organization's Events in every status within the scope, oldest first. */
161: export async function listOrgEvents(
162:   scope: EventScope,
163:   orgId: string,
164:   page: PageRequest,
165:   cursorScope: string,
166: ): Promise<Page<Event>> {
167:   const sql = db();
168:   const rows = await sql<(EventRow & { sort_us: number })[]>`
169:     SELECT ${sql(EVENT_COLUMNS)}, ${sortKey(sql)}
170:     FROM events
171:     WHERE org_id = ${orgId} ${coveredEventsCondition(sql, scope)}
172:       ${afterCursor(sql, page.after)}
173:     ORDER BY created_at, id
174:     LIMIT ${page.limit + 1}`;
175:   const built = buildPage(rows, page.limit, cursorScope);
176:   return { next_cursor: built.next_cursor, items: built.items.map(toEvent) };
177: }
178: 
179: /**
180:  * An Organization's Event in any status, or null if it isn't in that org or isn't covered
181:  * by the caller's scope. Routes find events only through it (ADR 0003); writes then look
182:  * the event up again under `lockEventScope` in their own transaction.
183:  */
184: export async function findEventInScope(
185:   scope: EventScope,
186:   orgId: string,
187:   eventId: string,
188: ): Promise<Event | null> {
189:   const sql = db();
190:   const [row] = await sql<EventRow[]>`
191:     SELECT ${sql(EVENT_COLUMNS)} FROM events
192:     WHERE id = ${eventId} AND org_id 
… [7493 more characters truncated]
```

</details>

**Tool call: `grep`**

```json
{
  "pattern": "attempt|lease",
  "path": "src/lib/webhooks/worker.ts"
}
```

<details><summary>Tool result</summary>

```
Found 24 matches
/Users/main/Code/antler-hackathon-2026/gatehouse-wt/17-docs/src/lib/webhooks/worker.ts:
  Line 8: /** How long a claimed Delivery stays claimed: longer than one attempt plus recording it. */

  Line 15: type ClaimedDelivery = { id: string; attempts: number; body: string; url: string; secret: string };

  Line 19:  * `FOR UPDATE SKIP LOCKED` and a lease, sends each outside any transaction, then records

  Line 24:  *   the next attempt is due `WEBHOOK_RETRY_BASE_SECONDS × 2^(n − 1)` after attempt n, and

  Line 25:  *   after attempt 5 the Delivery has failed for good.

  Line 27:  * A crash between sending and recording leaves the lease to expire, and the same attempt

  Line 28:  * is sent again with the same body and `id`. At boot the leases of the previous process

  Line 41:       SET leased_until = now() + make_interval(secs => ${LEASE_SECONDS})

  Line 45:         WHERE status = 'pending' AND next_attempt_at <= now()

  Line 46:           AND (leased_until IS NULL OR leased_until <= now())

  Line 47:         ORDER BY next_attempt_at

  Line 50:       RETURNING d.id, d.attempts, d.body, w.url, w.secret`;

  Line 58:     // Guarded on the attempt count it was claimed at: recording happens once per attempt.

  Line 62:           attempts = attempts + 1,

  Line 64:             WHEN attempts + 1 >= ${MAX_ATTEMPTS} THEN 'failed' ELSE 'pending' END,

  Line 65:           next_attempt_at = now() + make_interval(secs => ${base} * power(2, attempts)),

  Line 66:           leased_until = NULL

  Line 67:         WHERE id = ${delivery.id} AND status = 'pending' AND attempts = ${delivery.attempts}

  Line 68:         RETURNING id, webhook_id, attempts

  Line 70:       INSERT INTO webhook_delivery_attempts (delivery_id, webhook_id, attempt, status_code, created_at)

  Line 71:       SELECT id, webhook_id, attempts, ${status}, ${startedAt} FROM recorded`;

  Line 110:   // Polling starts only once the old leases are cleared, so no claim made now is undone.

  Line 112:     await sql`UPDATE webhook_deliveries SET leased_until = NULL

  Line 113:       WHERE status = 'pending' AND leased_until IS NOT NULL`;
```

</details>

**Tool call: `grep`**

```json
{
  "pattern": "ledger|waitlist|partially_refunded|complimentary|five|attempt",
  "path": "SPEC.md",
  "caseSensitive": false
}
```

<details><summary>Tool result</summary>

```
Found 32 matches
/Users/main/Code/antler-hackathon-2026/gatehouse-wt/17-docs/SPEC.md:
  Line 80: | 409 | `email_taken`, `slug_taken`, `already_member`, `last_owner`, `no_ticket_types`, `event_cancelled`, `quantity_below_sold`, `sold_out`, `sales_closed`, `idempotency_conflict`, `invalid_order_state`, `already_refunded`, `ticket_checked_in`, `not_sold_out`, `already_on_waitlist`, `already_checked_in`, `ticket_void` |

  Line 101: | Waitlist entry | ticket type, user, created\_at |

  Line 102: | Ledger entry | org, order, type (`payment` or `refund`), amount\_cents, created\_at |

  Line 107: > Addendum A (`SPEC-ADDENDUM-A.md`) adds nested Teams that narrow Staff access and let team Leads refund, view the ledger and manage their own webhooks. It overrides this section where they differ.

  Line 115: | Issue refunds, view the ledger | Yes | No | No |

  Line 117: | View published events, buy tickets, join waitlists | Yes | Yes | Yes |

  Line 189: - **Cancelling an event** voids every ticket that isn't already void (checked-in tickets included), refunds every one of them that was paid for (with ledger entries and `order.refunded` webhooks), cancels pending orders and clears the waitlist. It then fires `event.cancelled`. Drafts and events that have already started can be cancelled. Cancelling is permanent.

  Line 205: **Order statuses:** `pending`, `paid`, `cancelled`, `expired`, `partially_refunded`, `refunded`.

  Line 215: - If the order total is 0, it is created directly as `paid`, tickets are issued immediately, and no ledger entry is written.

  Line 230: - A successful payment writes one `payment` ledger entry for the order total and issues one ticket per unit bought.

  Line 236: - Released inventory goes to the waitlist first (see Waitlist).

  Line 243: ## API: refunds, ledger and waitlist

  Line 248: | `GET /api/orgs/{orgId}/ledger` | Owner | (none) | `200 {items, next_cursor, summary}` |

  Line 249: | `POST /api/events/{eventId}/ticket-types/{ttId}/waitlist` | Authenticated | (none) | `201 {position}` |

  Line 250: | `DELETE /api/events/{eventId}/ticket-types/{ttId}/waitlist` | Authenticated | (none) | `204` |

  Line 251: | `GET /api/events/{eventId}/ticket-types/{ttId}/waitlist/me` | Authenticated | (none) | `200 {position}`, or 404 if not on the list |

  Line 255: - Only orders that are `paid` or `partially_refunded` can be refunded. Others return 409 `invalid_order_state`.  

  Line 258: - The order becomes `refunded` when all its tickets are void, otherwise `partially_refunded`.  

  Line 261: - Each refund writes one `refund` ledger entry and fires `order.refunded`.

  Line 263: **Ledger**

  Line 265: - The ledger is a paginated list of entries, plus a `summary` that always covers the whole org, whatever page is returned.  

  Line 266: - Ledger entries are append-only. Nothing ever updates or deletes one.  

  Line 270: **Waitlist**

  Line 272: - Joining needs a published event that hasn't started (otherwise 404 or 409 `sal
… [1765 more characters truncated]
```

</details>

**Tool call: `read`**

```json
{
  "path": "src/routes/teams.ts"
}
```

<details><summary>Tool result</summary>

```
Read file src/routes/teams.ts, lines 1-193
1: import { Hono } from "hono";
2: import { z } from "zod";
3: import { readJson } from "../lib/http/body.ts";
4: import { ApiError } from "../lib/http/errors.ts";
5: import { assertOwner, type MemberEnv } from "../lib/http/require-member.ts";
6: import { parsePageQuery } from "../lib/pagination.ts";
7: import {
8:   addTeamMember,
9:   listTeamMembers,
10:   removeTeamMember,
11:   type TeamRole,
12: } from "../lib/teams/members.ts";
13: import {
14:   createTeam,
15:   deleteTeam,
16:   getTeam,
17:   listTeams,
18:   mightManageTeams,
19:   type TeamChangeFailure,
20:   updateTeam,
21: } from "../lib/teams/teams.ts";
22: import { nameSchema, parseId } from "../lib/validation.ts";
23: 
24: /**
25:  * Team routes, under `/orgs/:orgId/teams`. Auth and the Member check are mounted for all
26:  * of /api/orgs in src/app.ts. Bodies are read loosely and each field is judged in the
27:  * lib's 404 → 403 → 400 order, since who may act depends on the body's parent team.
28:  */
29: export const teamRoutes = new Hono<MemberEnv>();
30: 
31: const looseBody = z.looseObject({});
32: 
33: const TEAM_ERRORS: Record<TeamChangeFailure, () => ApiError> = {
34:   not_found: () => new ApiError("not_found", "Team not found."),
35:   parent_not_found: () => new ApiError("not_found", "Parent team not found."),
36:   forbidden: () => new ApiError("forbidden", "You can't manage this team."),
37:   validation_error: () =>
38:     new ApiError("validation_error", "name: Name must be 1 to 200 characters."),
39:   team_cycle: () =>
40:     new ApiError("team_cycle", "A team can't be moved under itself or one of its descendants."),
41:   team_too_deep: () => new ApiError("team_too_deep", "Teams nest at most 5 levels deep."),
42: };
43: 
44: /** A parent team id from the body: a UUID or null (root). A non-UUID string names no team: 404. */
45: function parentField(value: unknown): string | null {
46:   if (value === null) return null;
47:   if (typeof value === "string") {
48:     const id = parseId(value);
49:     if (!id) throw TEAM_ERRORS.parent_not_found();
50:     return id;
51:   }
52:   throw new ApiError("validation_error", "parent_team_id must be a team id or null.");
53: }
54: 
55: /** The name, or null when invalid (the lib reports it after the 403 check). */
56: const nameField = (value: unknown): string | null => {
57:   const parsed = nameSchema.safeParse(value);
58:   return parsed.success ? parsed.data : null;
59: };
60: 
61: /**
62:  * Runs `parse`, but when it fails with 400 or 413 and the caller couldn't manage any team here
63:  * anyway, answers 403 instead, keeping 403 before 400 for bodies too broken to judge.
64:  */
65: async function forbiddenBeforeInvalid<T>(
66:   c: { var: { orgId: string; user: { id: string } } },
67:   teamId: string | null,
68:   parse: () => Promise<T>,
69: ): Promise<T> {
70:   try {
71:     return await parse();
72:   } catch (error) {
73:     if (
74:       error instanceof ApiEr
… [5415 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

**Clarifying budget and ownership**

I see I have about 8,000 tokens remaining, which should be enough time to tackle this! I need to clarify the owner exception flags and definitions. Teams seem a bit off — it looks like no one is leading Team 181, and that’s inaccurate. I'll need to define who the owner is and address any mismatches in leadership. I also need to ensure that each bullet is audited for accuracy, except where noted. I should get PR line citations through a command like `git show nl`.

</details>

**Tool call: `shell`**

```sh
git show origin/13-event-cancel:src/lib/refunds/refund-order.ts | nl -ba | sed -n '35,90p;175,260p'; git show origin/13-event-cancel:src/lib/events/events.ts | nl -ba | sed -n '305,445p'
```

<details><summary>Tool result</summary>

```
35	/** `not_found` unless the Event Scope covers the order's event, `forbidden` unless it Leads it. */
    36	type RefundAccess = "ok" | "not_found" | "forbidden";
    37	
    38	/**
    39	 * Reads `RefundAccess` with `sql`. With `lock`, the order's event row is locked for share,
    40	 * so a move of the event waits for the refund (lock order: tree, org_members, event).
    41	 */
    42	async function readRefundAccess(
    43	  sql: Sql | TransactionSql,
    44	  scope: EventScope,
    45	  orgId: string,
    46	  orderId: string,
    47	  lock: boolean,
    48	): Promise<RefundAccess> {
    49	  const [row] = await sql<{ led: boolean }[]>`
    50	    SELECT (TRUE ${ledEventsCondition(sql, scope, "e")}) AS led
    51	    FROM orders o JOIN events e ON e.id = o.event_id
    52	    WHERE o.id = ${orderId} AND e.org_id = ${orgId} ${coveredEventsCondition(sql, scope, "e")}
    53	    ${lock ? sql`FOR SHARE OF e` : sql``}`;
    54	  if (!row) return "not_found";
    55	  return row.led ? "ok" : "forbidden";
    56	}
    57	
    58	/**
    59	 * Whether the caller may refund the `orderId` Order of `orgId`, with the request's Event
    60	 * Scope. Routes call it before the body or Idempotency-Key is read, for 404 → 403 → 400;
    61	 * `refundOrder` checks again under a locked scope.
    62	 */
    63	export async function refundAccess(
    64	  scope: EventScope,
    65	  orgId: string,
    66	  orderId: string,
    67	): Promise<RefundAccess> {
    68	  return readRefundAccess(db(), scope, orgId, orderId, false);
    69	}
    70	
    71	export type RefundOrderInput = {
    72	  orgId: string;
    73	  orderId: string;
    74	  userId: string;
    75	  idempotencyKey: string;
    76	  /** The requested ticket ids as sent; repeats count once. */
    77	  ticketIds: readonly string[];
    78	};
    79	
    80	export type RefundOrderFailure =
    81	  | "not_found"
    82	  | "forbidden"
    83	  | "validation_error"
    84	  | "invalid_order_state"
    85	  | "already_refunded"
    86	  | "ticket_checked_in"
    87	  | "idempotency_conflict";
    88	
    89	/** A refund or its replay: `json` is the stored `{refund, order}` body, byte-identical. */
    90	export type RefundOrderResult =
   175	}
   176	
   177	/**
   178	 * Refunds tickets of an Order, all or nothing, in one transaction:
   179	 *
   180	 * 0. The caller's Event Scope is held by `lockEventScope` and the order's event locked for
   181	 *    share, then they must cover the event (`not_found`) and Lead it (`forbidden`). So a
   182	 *    Lead removed, an Owner demoted or an event moved meanwhile can't refund, nor replay
   183	 *    a stored response, and those changes wait for a refund already past this point. The
   184	 *    event lock also makes an Event cancellation wait for the refund (or the refund for it);
   185	 *    it's taken in its own statement, before the order (ADR 0004).
   186	 * 1. A per-(user, endpoint, key) advisory lock serializes requests with the same key; a
   
… [11622 more characters truncated]
```

</details>

**Tool call: `read`**

```json
{
  "path": "src/lib/webhooks/worker.ts",
  "offset": 1,
  "limit": 100
}
```

<details><summary>Tool result</summary>

```
Read file src/lib/webhooks/worker.ts, lines 1-100
1: import { config } from "../../config.ts";
2: import { db } from "../../db/client.ts";
3: import { sendAttempt } from "./send.ts";
4: 
5: /** A Delivery has at most this many Delivery Attempts. */
6: export const MAX_ATTEMPTS = 5;
7: 
8: /** How long a claimed Delivery stays claimed: longer than one attempt plus recording it. */
9: const LEASE_SECONDS = 30;
10: /** Most Deliveries in flight at once, so one slow receiver can't hold up the rest. */
11: const MAX_IN_FLIGHT = 32;
12: /** Polling interval; `pg_notify` from `enqueue_webhook_deliveries` wakes it sooner. */
13: const POLL_MS = 250;
14: 
15: type ClaimedDelivery = { id: string; attempts: number; body: string; url: string; secret: string };
16: 
17: /**
18:  * The background sender of the Delivery queue (ADR 0002). It claims due Deliveries with
19:  * `FOR UPDATE SKIP LOCKED` and a lease, sends each outside any transaction, then records
20:  * the Delivery Attempt and the next due time in one statement:
21:  *
22:  * - 2xx: the Delivery succeeded.
23:  * - Anything else (non-2xx, a redirect, no response within 5s, a blocked host): failed;
24:  *   the next attempt is due `WEBHOOK_RETRY_BASE_SECONDS × 2^(n − 1)` after attempt n, and
25:  *   after attempt 5 the Delivery has failed for good.
26:  *
27:  * A crash between sending and recording leaves the lease to expire, and the same attempt
28:  * is sent again with the same body and `id`. At boot the leases of the previous process
29:  * are cleared, since only one app process runs (docker-compose.yml).
30:  */
31: export function startDeliveryWorker(): { stop: () => Promise<void> } {
32:   const sql = db();
33:   const inFlight = new Set<Promise<void>>();
34:   let stopped = false;
35:   let ticking = false;
36:   let again = false;
37: 
38:   async function claim(limit: number): Promise<ClaimedDelivery[]> {
39:     return sql<ClaimedDelivery[]>`
40:       UPDATE webhook_deliveries d
41:       SET leased_until = now() + make_interval(secs => ${LEASE_SECONDS})
42:       FROM webhooks w
43:       WHERE w.id = d.webhook_id AND d.id IN (
44:         SELECT id FROM webhook_deliveries
45:         WHERE status = 'pending' AND next_attempt_at <= now()
46:           AND (leased_until IS NULL OR leased_until <= now())
47:         ORDER BY next_attempt_at
48:         LIMIT ${limit}
49:         FOR UPDATE SKIP LOCKED)
50:       RETURNING d.id, d.attempts, d.body, w.url, w.secret`;
51:   }
52: 
53:   async function deliver(delivery: ClaimedDelivery): Promise<void> {
54:     const startedAt = new Date();
55:     const status = await sendAttempt(delivery.url, delivery.secret, delivery.body);
56:     const succeeded = status !== null && status >= 200 && status < 300;
57:     const base = config().WEBHOOK_RETRY_BASE_SECONDS;
58:     // Guarded on the attempt count it was claimed at: recording happens once per attempt.
59:     await sql`
60:       WITH recorded AS (
61:         UPDATE webhook_deliveries SE
… [1666 more characters truncated]
```

</details>

**Tool call: `read`**

```json
{
  "path": "src/lib/refunds/ledger.ts"
}
```

<details><summary>Tool error</summary>

```
{"type": "tool.execution", "message": "File not found: src/lib/refunds/ledger.ts"}
```

</details>

**Tool call: `read`**

```json
{
  "path": "src/lib/orders/access.ts"
}
```

<details><summary>Tool error</summary>

```
{"type": "tool.execution", "message": "File not found: src/lib/orders/access.ts\n\nDid you mean one of these?\nsrc/lib/orders/order-access.ts"}
```

</details>

**Tool call: `read`**

```json
{
  "path": "src/lib/checkin/import-attendees.ts",
  "offset": 35,
  "limit": 120
}
```

<details><summary>Tool result</summary>

```
Read file src/lib/checkin/import-attendees.ts, lines 35-154
35:  */
36: export function parseAttendeeCsv(bytes: Uint8Array): ParseAttendeeCsvResult {
37:   let text: string;
38:   try {
39:     text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
40:   } catch {
41:     return invalid("The file must be UTF-8.");
42:   }
43:   const records = parseCsv(text);
44:   if (!records) return invalid("The file has a quoted field that never closes.");
45:   const [header, ...rest] = records;
46:   if (!header) return invalid("The file needs an email,name,ticket_type header row.");
47:   const columns = header.map((cell) => cell.trim().toLowerCase());
48:   const emailAt = columns.indexOf("email");
49:   const nameAt = columns.indexOf("name");
50:   const ticketTypeAt = columns.indexOf("ticket_type");
51:   if (emailAt === -1 || nameAt === -1 || ticketTypeAt === -1) {
52:     return invalid("The header row must have email, name and ticket_type columns.");
53:   }
54: 
55:   const dataRows = rest.filter((record) => !(record.length === 1 && record[0]?.trim() === ""));
56:   if (dataRows.length > MAX_IMPORT_ROWS) {
57:     return {
58:       ok: false,
59:       code: "payload_too_large",
60:       message: `An import may have at most ${MAX_IMPORT_ROWS} rows.`,
61:     };
62:   }
63: 
64:   const columnsNeeded = Math.max(emailAt, nameAt, ticketTypeAt) + 1;
65:   const csv: ParsedAttendeeCsv = { rows: [], errors: [] };
66:   dataRows.forEach((record, index) => {
67:     const row = index + 1;
68:     if (record.length < columnsNeeded) {
69:       csv.errors.push({ row, reason: `Expected at least ${columnsNeeded} columns.` });
70:       return;
71:     }
72:     const email = emailSchema.safeParse(record[emailAt]);
73:     if (!email.success) {
74:       csv.errors.push({ row, reason: "Invalid email." });
75:       return;
76:     }
77:     const name = nameSchema.safeParse(record[nameAt]);
78:     if (!name.success) {
79:       csv.errors.push({ row, reason: name.error.issues[0]?.message ?? "Invalid name." });
80:       return;
81:     }
82:     if (name.data.includes("\u0000")) {
83:       csv.errors.push({ row, reason: "Invalid name." });
84:       return;
85:     }
86:     csv.rows.push({
87:       row,
88:       email: email.data,
89:       name: name.data,
90:       ticketType: (record[ticketTypeAt] ?? "").trim(),
91:     });
92:   });
93:   return { ok: true, csv };
94: }
95: 
96: export type ImportFailure = "event_cancelled" | "sold_out";
97: 
98: export type ImportResult =
99:   { ok: true; imported: number; errors: RowError[] } | { ok: false; code: ImportFailure };
100: 
101: type TicketTypeRow = { id: string; name: string; remaining: number };
102: 
103: /**
104:  * Issues one Complimentary Ticket (no order, price 0, no ledger entry) per row whose
105:  * ticket type names one of the Event's, all or nothing, in one transaction (ADR 0001):
106:  *
107:  * 1. The Event is locked FOR SHARE, so it can't be cancelled meanwhile; a cancelled Event
… [2318 more characters truncated]
```

</details>

**Tool call: `read`**

```json
{
  "path": "src/lib/orders/transitions.ts"
}
```

<details><summary>Tool error</summary>

```
{"type": "tool.execution", "message": "File not found: src/lib/orders/transitions.ts"}
```

</details>

**Tool call: `read`**

```json
{
  "path": "src/routes/events.ts",
  "offset": 34,
  "limit": 100
}
```

<details><summary>Tool result</summary>

```
Read file src/routes/events.ts, lines 34-133
34: const looseBody = z.looseObject({});
35: 
36: const teamNotFound = () => new ApiError("not_found", "Team not found.");
37: 
38: /**
39:  * A `team_id` from a body: null, or the id of a team of this org. A string that names no
40:  * team of this org (a non-UUID included) is 404; any other value is 400.
41:  */
42: async function teamField(c: Context<MemberEnv>, value: unknown): Promise<string | null> {
43:   if (value === null) return null;
44:   if (typeof value !== "string") {
45:     throw new ApiError("validation_error", "team_id must be a team id or null.");
46:   }
47:   const teamId = parseId(value);
48:   if (!teamId || !(await getTeam(c.var.orgId, teamId))) throw teamNotFound();
49:   return teamId;
50: }
51: 
52: const createForbidden = () =>
53:   new ApiError("forbidden", "You can only create events for teams you cover.");
54: 
55: const createEventBody = z.object({
56:   title: titleSchema,
57:   description: descriptionSchema.default(""),
58:   timezone: timezoneSchema,
59:   starts_at_local: localTimeSchema,
60:   ends_at_local: localTimeSchema,
61: });
62: 
63: orgEventRoutes.post("/orgs/:orgId/events", async (c) => {
64:   const raw = await readJson(c.req.raw, looseBody);
65:   // team_id is judged first: an unknown team is 404 and one the caller doesn't Cover is
66:   // 403, both before the other fields' 400.
67:   const teamId = await teamField(c, raw.team_id ?? null);
68:   if (!coversTeam(c.var.eventScope, teamId)) throw createForbidden();
69:   const body = validateBody(createEventBody, raw);
70:   const result = await createEvent(c.var.orgId, c.var.user.id, { ...body, team_id: teamId });
71:   if (!result.ok) {
72:     if (result.code === "forbidden") throw createForbidden();
73:     throw eventError(result.code);
74:   }
75:   return c.json({ event: result.event }, 201);
76: });
77: 
78: orgEventRoutes.get("/orgs/:orgId/events", async (c) => {
79:   const cursorScope = `org-events:${c.var.orgId}`;
80:   const page = parsePageQuery(c.req.query(), cursorScope);
81:   return c.json(await listOrgEvents(c.var.eventScope, c.var.orgId, page, cursorScope));
82: });
83: 
84: /**
85:  * The `:eventId` Event of this org within the caller's Event Scope, or 404. Runs before
86:  * body validation: 404 → 400. Every org route that takes an event calls it, so scope
87:  * (ADR 0003) is applied through `findEventInScope` and nowhere else.
88:  */
89: export async function orgEvent(c: Context<MemberEnv>) {
90:   const eventId = parseId(c.req.param("eventId"));
91:   const event = eventId ? await findEventInScope(c.var.eventScope, c.var.orgId, eventId) : null;
92:   if (!event) throw new ApiError("not_found", "Event not found.");
93:   return event;
94: }
95: 
96: orgEventRoutes.get("/orgs/:orgId/events/:eventId", async (c) => {
97:   const event = await orgEvent(c);
98:   return c.json({ event, ticket_types: await listTicketTypes(event.id) });
99: });
100: 
101: const updateEventBody = creat
… [1585 more characters truncated]
```

</details>

**Tool call: `read`**

```json
{
  "path": "src/lib/orders/order-access.ts"
}
```

<details><summary>Tool result</summary>

```
Read file src/lib/orders/order-access.ts, lines 1-30
1: import { db } from "../../db/client.ts";
2: import { coversTeam, resolveEventScope } from "../events/scope.ts";
3: 
4: /**
5:  * How the caller relates to an Order, for the order routes outside `/orgs` (ADR 0003):
6:  * - `buyer`: their own order, always visible whatever teams say.
7:  * - `member`: a Member of the event's org whose Event Scope covers the event. They can
8:  *   view it, but paying or cancelling it is 403.
9:  * - `null`: anyone else, or no such order. Always 404.
10:  */
11: export type OrderAccess = "buyer" | "member" | null;
12: 
13: export async function orderAccess(userId: string, orderId: string): Promise<OrderAccess> {
14:   const sql = db();
15:   const [row] = await sql<
16:     { user_id: string; org_id: string; team_id: string | null; is_member: boolean }[]
17:   >`
18:     SELECT o.user_id, e.org_id, e.team_id,
19:       EXISTS (SELECT 1 FROM org_members m
20:         WHERE m.org_id = e.org_id AND m.user_id = ${userId}) AS is_member
21:     FROM orders o
22:     JOIN events e ON e.id = o.event_id
23:     WHERE o.id = ${orderId}`;
24:   if (!row) return null;
25:   if (row.user_id === userId) return "buyer";
26:   if (!row.is_member) return null;
27:   // Scope is resolved from the order's org, the only org these routes know.
28:   const scope = await resolveEventScope(row.org_id, userId);
29:   return coversTeam(scope, row.team_id) ? "member" : null;
30: }
```

</details>

**Tool call: `glob`**

```json
{
  "pattern": "src/lib/**/ledger*"
}
```

<details><summary>Tool result</summary>

```
/Users/main/Code/antler-hackathon-2026/gatehouse-wt/17-docs/src/lib/ledger/ledger.ts
```

</details>

**Tool call: `read`**

```json
{
  "path": "src/lib/orders/orders.ts",
  "offset": 1,
  "limit": 100
}
```

<details><summary>Tool result</summary>

```
Read file src/lib/orders/orders.ts, lines 1-100
1: import type { TransactionSql } from "postgres";
2: import { randomBytes } from "node:crypto";
3: 
4: /** Order statuses, as the spec names them. */
5: export type OrderStatus =
6:   "pending" | "paid" | "cancelled" | "expired" | "partially_refunded" | "refunded";
7: 
8: /** An Order Item: a Ticket Type, a quantity and the unit price locked in at creation. */
9: export type OrderItem = { ticket_type_id: string; quantity: number; unit_price_cents: number };
10: 
11: /** An Order as returned by the API. */
12: export type Order = {
13:   id: string;
14:   user_id: string;
15:   event_id: string;
16:   status: OrderStatus;
17:   total_cents: number;
18:   expires_at: string;
19:   card_last4: string | null;
20:   items: OrderItem[];
21:   created_at: string;
22: };
23: 
24: export type TicketStatus = "valid" | "checked_in" | "void";
25: 
26: /** A Ticket as returned to an authorized caller (the code included; see DECISIONS.md). */
27: export type Ticket = {
28:   id: string;
29:   order_id: string | null;
30:   event_id: string;
31:   ticket_type_id: string;
32:   holder_email: string;
33:   holder_name: string;
34:   code: string;
35:   status: TicketStatus;
36:   checked_in_at: string | null;
37:   price_cents: number;
38:   created_at: string;
39: };
40: 
41: export type OrderRow = {
42:   id: string;
43:   user_id: string;
44:   event_id: string;
45:   status: OrderStatus;
46:   total_cents: number;
47:   expires_at: Date;
48:   card_last4: string | null;
49:   created_at: Date;
50: };
51: 
52: export const ORDER_COLUMNS = [
53:   "id",
54:   "user_id",
55:   "event_id",
56:   "status",
57:   "total_cents",
58:   "expires_at",
59:   "card_last4",
60:   "created_at",
61: ] as const;
62: 
63: /**
64:  * A pending order past `expires_at` is `expired` (spec: "Paying or cancelling after
65:  * expires_at returns 409 … even if the order still shows pending"), whether or not
66:  * `expire_overdue_orders` has released it yet. Views show it as expired straight away.
67:  */
68: const effectiveStatus = (row: OrderRow): OrderStatus =>
69:   row.status === "pending" && row.expires_at.getTime() <= Date.now() ? "expired" : row.status;
70: 
71: export function toOrder(row: OrderRow, items: OrderItem[]): Order {
72:   return {
73:     id: row.id,
74:     user_id: row.user_id,
75:     event_id: row.event_id,
76:     status: effectiveStatus(row),
77:     total_cents: row.total_cents,
78:     expires_at: row.expires_at.toISOString(),
79:     card_last4: row.card_last4,
80:     items,
81:     created_at: row.created_at.toISOString(),
82:   };
83: }
84: 
85: export type TicketRow = Omit<Ticket, "checked_in_at" | "created_at"> & {
86:   checked_in_at: Date | null;
87:   created_at: Date;
88: };
89: 
90: export const TICKET_COLUMNS = [
91:   "id",
92:   "order_id",
93:   "event_id",
94:   "ticket_type_id",
95:   "holder_email",
96:   "holder_name",
97:   "code",
98:   "status",
99:   "checked_in_at",
100:   "price_cen
… [58 more characters truncated]
```

</details>

**Tool call: `read`**

```json
{
  "path": "src/lib/tickets/tickets.ts",
  "offset": 1,
  "limit": 85
}
```

<details><summary>Tool error</summary>

```
{"type": "tool.execution", "message": "File not found: src/lib/tickets/tickets.ts\n\nThe folder /Users/main/Code/antler-hackathon-2026/gatehouse-wt/17-docs/src/lib/tickets does not exist. The nearest folder that does is /Users/main/Code/antler-hackathon-2026/gatehouse-wt/17-docs/src/lib."}
```

</details>

**Tool call: `read`**

```json
{
  "path": "src/lib/webhooks/send.ts",
  "offset": 1,
  "limit": 90
}
```

<details><summary>Tool result</summary>

```
Read file src/lib/webhooks/send.ts, lines 1-90
1: import type { LookupFunction } from "node:net";
2: import { createHmac } from "node:crypto";
3: import http from "node:http";
4: import https from "node:https";
5: import { hostOf, parseWebhookUrl, type Resolution, resolveHost } from "./destination.ts";
6: 
7: /** No response within this long is a failed Delivery Attempt (SPEC "Delivery"). */
8: export const ATTEMPT_TIMEOUT_MS = 5000;
9: 
10: /** `sha256=<hex>`: HMAC-SHA256 of `timestamp + "." + body`, keyed with the Webhook secret. */
11: export function signature(secret: string, timestamp: number, body: string): string {
12:   return `sha256=${createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")}`;
13: }
14: 
15: /**
16:  * Resolves the host at connect time and refuses blocked addresses, so the address checked
17:  * is the address connected to: a DNS answer that changes after registration (rebinding)
18:  * can't reach a private address. Hosts in `WEBHOOK_ALLOWED_HOSTS` are resolved unchecked.
19:  */
20: const guardedLookup: LookupFunction = (hostname, options, callback) => {
21:   const fail = (message: string, code: string) =>
22:     callback(Object.assign(new Error(message), { code }), "", 0);
23:   void (async () => {
24:     let resolution: Resolution;
25:     try {
26:       resolution = await resolveHost(hostname.replace(/\.$/, "").toLowerCase());
27:     } catch {
28:       fail("webhook host lookup failed", "ENOTFOUND");
29:       return;
30:     }
31:     if (!resolution.ok) {
32:       fail(`webhook host ${resolution.reason}`, "EBLOCKED");
33:       return;
34:     }
35:     if (options.all) {
36:       callback(null, resolution.addresses);
37:       return;
38:     }
39:     const wanted = options.family === 6 || options.family === 4 ? options.family : 0;
40:     const first = resolution.addresses.find((entry) => wanted === 0 || entry.family === wanted);
41:     if (!first) {
42:       fail("webhook host unresolved", "ENOTFOUND");
43:       return;
44:     }
45:     callback(null, first.address, first.family);
46:   })();
47: };
48: 
49: /**
50:  * Makes one Delivery Attempt: a signed `POST` of `body` to `url`. Returns the response
51:  * status, or null when there was no response: a blocked or unresolvable host, a
52:  * connection error, or no response headers within 5 seconds. Redirects are not followed.
53:  * Never throws.
54:  */
55: export async function sendAttempt(
56:   url: string,
57:   secret: string,
58:   body: string,
59: ): Promise<number | null> {
60:   const parsed = parseWebhookUrl(url);
61:   if (!parsed) return null;
62:   // IP literals never reach the lookup, so they are checked here.
63:   const resolution = await resolveHost(hostOf(parsed));
64:   if (!resolution.ok) return null;
65: 
66:   const timestamp = Math.floor(Date.now() / 1000);
67:   const client = parsed.protocol === "https:" ? https : http;
68:   return new Promise<number | null>((resolve) => {
69:     let settled = false
… [763 more characters truncated]
```

</details>

**Tool call: `grep`**

```json
{
  "pattern": "FOR UPDATE|FOR NO KEY|ORDER BY user_id",
  "path": "src/lib/orgs/members.ts"
}
```

<details><summary>Tool result</summary>

```
Found 2 matches
/Users/main/Code/antler-hackathon-2026/gatehouse-wt/17-docs/src/lib/orgs/members.ts:
  Line 62:  * FOR NO KEY UPDATE doesn't block rows elsewhere that reference the org.

  Line 65:   await tx`SELECT 1 FROM orgs WHERE id = ${orgId} FOR NO KEY UPDATE`;
```

</details>

**Tool call: `read`**

```json
{
  "path": "src/lib/ledger/ledger.ts"
}
```

<details><summary>Tool result</summary>

```
Read file src/lib/ledger/ledger.ts, lines 1-79
1: import { db } from "../../db/client.ts";
2: import { afterCursor, sortKey } from "../../db/pagination.ts";
3: import { type EventScope, leadsAnywhere, ledEventsCondition } from "../events/scope.ts";
4: import { buildPage, type Page, type PageRequest } from "../pagination.ts";
5: 
6: export type LedgerEntry = {
7:   id: string;
8:   org_id: string;
9:   order_id: string;
10:   type: "payment" | "refund";
11:   amount_cents: number;
12:   created_at: string;
13: };
14: 
15: export type LedgerSummary = { gross_cents: number; refunded_cents: number; net_cents: number };
16: 
17: export type LedgerPage = Page<LedgerEntry> & { summary: LedgerSummary };
18: 
19: type EntryRow = Omit<LedgerEntry, "created_at"> & { created_at: Date; sort_us: number };
20: 
21: /**
22:  * Whether the caller may read the ledger at all: only if they Lead somewhere (an Owner
23:  * Leads everything). The one ledger permission check; which entries they read is
24:  * `readLedger`'s scope filter.
25:  */
26: export const mayReadLedger = (scope: EventScope): boolean => leadsAnywhere(scope);
27: 
28: /**
29:  * A page of an Organization's ledger, oldest first, plus a `summary` of every entry the
30:  * scope may read, whatever the page: the entries of the events the caller Leads (every
31:  * event for an Owner). Call `mayReadLedger` first.
32:  */
33: export async function readLedger(
34:   scope: EventScope,
35:   orgId: string,
36:   page: PageRequest,
37:   cursorScope: string,
38: ): Promise<LedgerPage> {
39:   const sql = db();
40:   // Leading everything needs no join to the events, so the org index serves the page.
41:   const inScope = () =>
42:     scope.led === "all"
43:       ? sql`FROM ledger_entries l WHERE l.org_id = ${orgId}`
44:       : sql`
45:           FROM ledger_entries l
46:           JOIN orders o ON o.id = l.order_id
47:           JOIN events e ON e.id = o.event_id
48:           WHERE l.org_id = ${orgId} ${ledEventsCondition(sql, scope, "e")}`;
49: 
50:   // One statement, so the summary and the page read the same snapshot.
51:   const rows = await sql<(EntryRow & { gross: number; refunded: number })[]>`
52:     WITH totals AS (
53:       SELECT coalesce(sum(l.amount_cents) FILTER (WHERE l.type = 'payment'), 0)::bigint AS gross,
54:         coalesce(sum(l.amount_cents) FILTER (WHERE l.type = 'refund'), 0)::bigint AS refunded
55:       ${inScope()}
56:     ), entries AS (
57:       SELECT l.id, l.org_id, l.order_id, l.type, l.amount_cents, l.created_at,
58:         ${sortKey(sql, "l.created_at")}
59:       ${inScope()} ${afterCursor(sql, page.after, "l")}
60:       ORDER BY l.created_at, l.id
61:       LIMIT ${page.limit + 1}
62:     )
63:     SELECT entries.*, totals.gross, totals.refunded
64:     FROM totals LEFT JOIN entries ON TRUE
65:     ORDER BY entries.created_at, entries.id`;
66:   const [first] = rows;
67:   const gross = first?.gross ?? 0;
68:   const refunded = first?.refunded ?? 0;
69:   const 
… [443 more characters truncated]
```

</details>

**Tool call: `grep`**

```json
{
  "pattern": "promote|quantity|lockEventScope",
  "path": "src/lib/events/ticket-types.ts"
}
```

<details><summary>Tool result</summary>

```
Found 24 matches
/Users/main/Code/antler-hackathon-2026/gatehouse-wt/17-docs/src/lib/events/ticket-types.ts:
  Line 3: import { coveredEventsCondition, lockEventScope } from "./scope.ts";

  Line 5: /** A Ticket Type as returned by the API. `remaining` is quantity − sold − held. */

  Line 11:   quantity: number;

  Line 24:   quantity: number;

  Line 38:   "quantity",

  Line 53:     quantity: row.quantity,

  Line 57:     remaining: row.quantity - row.sold - row.held,

  Line 94:  * org or the actor doesn't Cover it. The actor's scope is held by `lockEventScope` first.

  Line 102:   const scope = await lockEventScope(tx, orgId, actorId);

  Line 122:   quantity: number;

  Line 148:       INSERT INTO ticket_types (event_id, name, price_cents, quantity, max_per_order,

  Line 150:       VALUES (${eventId}, ${input.name}, ${input.price_cents}, ${input.quantity},

  Line 165:       code: "not_found" | "validation_error" | "event_cancelled" | "quantity_below_sold";

  Line 170:  * and the new quantity is applied only if it still covers `sold + held` (the table's

  Line 195:     const quantity = input.quantity ?? current.quantity;

  Line 200:         quantity = ${quantity},

  Line 205:       WHERE id = ${ticketTypeId} AND sold + held <= ${quantity}

  Line 207:     if (!row) return { ok: false, code: "quantity_below_sold" };

  Line 208:     if (quantity <= current.quantity) return { ok: true, ticketType: toTicketType(row) };

  Line 209:     // Raising quantity is a Release: the new units go to the Waitlist first.

  Line 210:     await tx`SELECT promote_from_waitlist(${ticketTypeId})`;

  Line 211:     const [promoted] = await tx<TicketTypeRow[]>`

  Line 213:     if (!promoted) throw new Error("ticket type disappeared under lock");

  Line 214:     return { ok: true, ticketType: toTicketType(promoted) };
```

</details>

**Tool call: `read`**

```json
{
  "path": "db/schema/09-teams.sql"
}
```

<details><summary>Tool error</summary>

```
{"type": "tool.execution", "message": "File not found: db/schema/09-teams.sql\n\nDid you mean one of these?\ndb/schema/05-teams.sql"}
```

</details>

**Tool call: `read`**

```json
{
  "path": "src/lib/orgs/members.ts",
  "offset": 55,
  "limit": 125
}
```

<details><summary>Tool result</summary>

```
Read file src/lib/orgs/members.ts, lines 55-165
55:       AND role_changed_by = ${byUserId} AND role_changed_at >= ${since}`;
56:   return row !== undefined;
57: }
58: 
59: /**
60:  * Locks the Organization so changes that could drop its last Owner run one at a time,
61:  * then returns the target's and the actor's current roles (null if not a Member).
62:  * FOR NO KEY UPDATE doesn't block rows elsewhere that reference the org.
63:  */
64: async function lockOrgRoles(tx: TransactionSql, orgId: string, targetId: string, actorId: string) {
65:   await tx`SELECT 1 FROM orgs WHERE id = ${orgId} FOR NO KEY UPDATE`;
66:   const rows = await tx<{ user_id: string; role: Role }[]>`
67:     SELECT user_id, role FROM org_members
68:     WHERE org_id = ${orgId} AND user_id IN (${targetId}, ${actorId})`;
69:   const roleOf = (id: string) => rows.find((row) => row.user_id === id)?.role ?? null;
70:   return { target: roleOf(targetId), actor: roleOf(actorId) };
71: }
72: 
73: async function isLastOwner(tx: TransactionSql, orgId: string): Promise<boolean> {
74:   const [row] = await tx<{ owners: number }[]>`
75:     SELECT count(*)::int AS owners FROM org_members WHERE org_id = ${orgId} AND role = 'owner'`;
76:   return (row?.owners ?? 0) <= 1;
77: }
78: 
79: /**
80:  * Codes for a change that could drop an Owner. The actor's Owner role was checked before
81:  * the lock; it is checked again under it, after `last_owner`, so when two Owners demote or
82:  * remove each other at once the loser gets 409 `last_owner` (as the spec says) rather than
83:  * 403, or 404 for a caller who was removed.
84:  */
85: export type MemberChangeFailure = "not_found" | "last_owner" | "forbidden";
86: 
87: export type ChangeRoleResult =
88:   { ok: true; member: Member } | { ok: false; code: MemberChangeFailure };
89: 
90: /** Changes a Member's role on behalf of an Owner. Demoting the last Owner fails with `last_owner`. */
91: export async function changeMemberRole(
92:   orgId: string,
93:   actorId: string,
94:   userId: string,
95:   role: Role,
96: ): Promise<ChangeRoleResult> {
97:   return db().begin(async (tx): Promise<ChangeRoleResult> => {
98:     const current = await lockOrgRoles(tx, orgId, userId, actorId);
99:     if (!current.target) return { ok: false, code: "not_found" };
100:     if (current.target === "owner" && role !== "owner" && (await isLastOwner(tx, orgId))) {
101:       return { ok: false, code: "last_owner" };
102:     }
103:     if (!current.actor) return { ok: false, code: "not_found" };
104:     if (current.actor !== "owner") return { ok: false, code: "forbidden" };
105:     const [row] = await tx<MemberRow[]>`
106:       WITH updated AS (
107:         UPDATE org_members
108:         SET role = ${role}, role_changed_by = ${actorId}, role_changed_at = ${new Date()}
109:         WHERE org_id = ${orgId} AND user_id = ${userId}
110:         RETURNING user_id, role
111:       )
112:       SELECT u.id, u.email, u.name, u.created_at, updated.role
113:       F
… [2525 more characters truncated]
```

</details>

### 🤖 Assistant · 20:30:09Z

## Stale or misleading claims

- **DECISIONS.md:180; docs/adr/0003-event-scope.md:3–8,14,27 — all scope consumers use two SQL functions; webhook selection uses `led_team_ids`.** Webhooks instead use `team_subtree_ids(org, creator, true)` directly, preventing Owner promotion from widening an existing Lead Webhook (`db/schema/functions/webhooks.sql:6–21`). The other function names, including `findEventInScope` and `orgEvent`, remain current.
  **Replacement:** “`covered_team_ids` and `led_team_ids` compute request scope through `team_subtree_ids`. Lead Webhooks use `team_subtree_ids` directly, so becoming an Owner never widens their reach.”

- **docs/adr/0003-event-scope.md:29 — a Member removed mid-request can finish the write; accepted limitation.** This is no longer generally true. Event writes and refunds re-read scope under locks (`src/lib/events/scope.ts:45–58`, `src/lib/events/events.ts:224–231,278–283`, `src/lib/refunds/refund-order.ts:132–145`).
  **Replacement:** “Reads use request scope. Event create/PATCH, publish/cancel, ticket type writes, covers and refunds re-read scope under the shared tree lock and the caller's membership lock before locking the Event.”

- **DECISIONS.md:175 — membership locking is “the same as the merged member code.”** Team changes lock both membership rows ordered by user ID (`src/lib/teams/members.ts:51–56`); org member changes serialize on the org row, then read roles without locking those membership rows (`src/lib/orgs/members.ts:64–70`).
  **Replacement:** Delete “This is the same as the merged member code.” The preceding description of Team Membership locking is accurate.

- **DECISIONS.md:181; GLOSSARY.md:62 — nobody Leads an Event without a team.** Owners' scope leads everything, including teamless events (`src/lib/events/scope.ts:97–109`; `db/schema/functions/teams.sql:37–42`).
  **Replacement:** “Everyone Covers teamless Events; only Owners Lead them.”

- **GLOSSARY.md:54 — Cover definition omits Owner and Unscoped Staff overrides.** Both cover every event regardless of memberships (`db/schema/functions/teams.sql:21–31`).
  **Replacement:** “Owners and Unscoped Staff Cover every Event. Other Members Cover teamless Events and Events in their Teams' Subtrees.”

- **GLOSSARY.md:50 — holding the Team Member role limits access to Covered Events.** Owners can hold that role without losing access (Addendum A:30; `db/schema/functions/teams.sql:25`).
  **Replacement:** “A Team Membership role with ordinary event access, limited to Covered Events for Staff. Owners retain full access.”

- **GLOSSARY.md:140 — Lead Webhooks receive Events their creator Leads.** After the creator becomes an Owner, the glossary's Event Scope definition implies every Event; the actual webhook remains restricted to their lead Team Memberships (`db/schema/functions/webhooks.sql:6–21`).
  **Replacement:** “A Webhook registered by a non-owner Lead. Its reach follows the current Subtrees of its creator's lead Team Memberships, even if they become an Owner.”

- **GLOSSARY.md:100 — Release omits quantity increases and implies unconditional promotion.** Increasing quantity promotes first (`src/lib/events/ticket-types.ts:208–210`); promotion requires a published, not-started event (`db/schema/functions/waitlist.sql:37–44`). #44 additionally clears the waitlist before cancellation releases inventory (`origin/13-event-cancel:src/lib/events/events.ts:343–355`).
  **Replacement:** “Units made available by order cancellation or expiry, refunds, or raising quantity. They go to the Waitlist first while the Event is published and hasn't started; Event cancellation promotes nobody.”

- **GLOSSARY.md:108 — Promotion always creates a pending Order.** Free promotions create paid Orders and issue tickets immediately (`db/schema/functions/waitlist.sql:58–75`; SPEC.md:274).
  **Replacement:** “Giving the next person on the Waitlist an Order for one Ticket at the current price, removing them from the line. It is pending with a fresh Hold, or paid immediately when free.”

- **GLOSSARY.md:94 — Refund necessarily returns money.** Zero-cent refunds are valid and still create a ledger entry (`src/lib/refunds/refund-order.ts:201–215`).
  **Replacement:** “Voiding specific paid Tickets of one Order and recording their locked-in price as a refund ledger entry, including zero-cent refunds.”

- **GLOSSARY.md:148 — an Attempt is one HTTP request; at most five requests.** Blocked destinations can consume an attempt without making a request (`src/lib/webhooks/send.ts:60–64`). A crash can resend the same numbered attempt (`src/lib/webhooks/worker.ts:27–29,58–71`).
  **Replacement:** “One recorded delivery try, with a response status or null. A Delivery has at most five numbered Attempts; a crash may resend one.”

## Adjacent stale text worth fixing

- **DECISIONS.md:134 — “before Teams do” / “Until #25”.** Teams are implemented. The seam names remain correct (`src/routes/events.ts:89–93`; `src/lib/http/require-member.ts:18–25`).
  **Replacement:** “Event Scope is resolved by `requireMember`; org event routes use `orgEvent()` → `findEventInScope`, and lists use `coveredEventsCondition`. Owners Lead everywhere; Unscoped Staff Cover everywhere but Lead nowhere.”

- **DECISIONS.md:63 — refunds lock the order first.** Already omits the scope and Event locks; #44 retains those preceding locks (`src/lib/refunds/refund-order.ts:132–160`; branch equivalent:205–230).
  **Replacement:** “Refunds lock scope, then the Event for share, then the order, tickets in id order and ticket types in id order.”

## Minimal glossary additions

After **Refund**:

**Ledger**:  
The Organization's append-only payment and refund history, with totals over all entries the caller may read, independent of pagination.

**Ledger Entry**:  
One `payment` or `refund` record for an Order, with an amount in cents. Free Order creation writes none; zero-cent refunds still write one.

Evidence: `src/lib/ledger/ledger.ts:6–17,28–77`, SPEC.md:215,261–268.

## Accurate / no change needed

- Remaining Teams bullets match the inspected code; `findEventInScope`, `orgEvent`, `covered_team_ids` and `led_team_ids` are still current names.
- Order states, Ticket states, Waitlist definition and Complimentary Ticket definition are accurate. Cancellation-related definitions align with #44.
- ADR 0003's remaining scope/filtering descriptions and considered options remain accurate.
- Excluded cancellation implementation gaps and lock-order text that #44 itself updates. No files changed or Docker run.
