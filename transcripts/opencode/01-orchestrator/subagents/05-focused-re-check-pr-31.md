# OpenCode subagent · Focused re-check PR #31

- Model: `claude-sonnet-5-5`
- Directory: `/Users/main/Code/antler-hackathon-2026/gatehouse`

### 👤 User · 19:54:11Z

You are a subagent spawned by another session.
Read-only focused review of PR #31 in /Users/main/Code/antler-hackathon-2026/gatehouse (GitHub jakegoodmandev/gatehouse, branch 19-team-scope, base main, head 98804e8). Do not edit files or push. The PR was already spec-checked; since then it merged origin/18-teams and origin/main and newly wired team scope into orders. Review ONLY that new integration:
- `git fetch origin`, then look at the changes in `git diff origin/main...origin/19-team-scope -- src/lib/orders src/routes/orders.ts src/lib/http/body.ts src/routes/me* src/lib/events/scope.ts` and the new order-scope integration test.
- Check against SPEC.md and SPEC-ADDENDUM-A.md (Teams: scoped staff see only events their teams cover; out-of-scope events are 404, covered-but-insufficient-role 403; precedence 401→404→403→400→409; cross-tenant always 404).
- Specifically verify: order view/pay/cancel and org order list use the real scope resolver; non-members get 404; buyers can always see their own orders/tickets regardless of staff scope; unscoped staff and owners/admins see everything; body.ts merge preserves malformed-JSON→400 (never 500) and body-size limits for both parseJsonBody and validateBody callers.
Return concisely (no transcript): Blockers / Should-fix / Nits, each with file:line and a one-line reason, or "None." No PR comment needed.

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse && git fetch origin 2>&1 | tail -2; git diff --stat origin/main...origin/19-team-scope -- src/lib/orders src/routes/orders.ts src/lib/http/body.ts 'src/routes/me*' src/lib/events/scope.ts; git ls-tree -r --name-only origin/19-team-scope | grep -i -E "scope|order"
```

<details><summary>Tool result</summary>

```
src/lib/events/scope.ts        | 71 +++++++++++++++++++++++++++++++++++-------
 src/lib/http/body.ts           | 36 ++++++++++++++++-----
 src/lib/orders/order-access.ts | 21 +++++++------
 3 files changed, 99 insertions(+), 29 deletions(-)
.claude/skills/triage/OUT-OF-SCOPE.md
db/schema/06-orders.sql
db/schema/functions/orders.sql
docs/adr/0003-event-scope.md
src/event-scope.integration.test.ts
src/lib/events/scope.ts
src/lib/orders/create-order.ts
src/lib/orders/mock-card.test.ts
src/lib/orders/mock-card.ts
src/lib/orders/order-access.ts
src/lib/orders/order-views.ts
src/lib/orders/orders.ts
src/lib/orders/pay-order.ts
src/order-views.integration.test.ts
src/orders-expiry.integration.test.ts
src/orders-idempotency.integration.test.ts
src/orders.integration.test.ts
src/routes/orders.ts
src/routes/org-orders.ts
src/test/orders.ts
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse && git diff origin/main...origin/19-team-scope -- src/lib/orders src/lib/http/body.ts src/lib/events/scope.ts; git show origin/19-team-scope:src/lib/orders/order-access.ts; git show origin/19-team-scope:src/lib/orders/order-views.ts; git show origin/19-team-scope:src/routes/org-orders.ts; git show origin/19-team-scope:src/routes/orders.ts
```

<details><summary>Tool result</summary>

```
diff --git a/src/lib/events/scope.ts b/src/lib/events/scope.ts
index 2884e9e..a6c6f7e 100644
--- a/src/lib/events/scope.ts
+++ b/src/lib/events/scope.ts
@@ -1,12 +1,13 @@
-import type { PendingQuery, Row } from "postgres";
-import type { Sql } from "../../db/client.ts";
-import type { Role } from "../orgs/orgs.ts";
+import type { PendingQuery, Row, TransactionSql } from "postgres";
+import { db, type Sql } from "../../db/client.ts";
+import { lockTeamTree } from "../teams/teams.ts";
 
 /**
  * The Event Scope seam (ADR 0003). Every org route that takes an event finds it through
  * `findEventInScope` (src/lib/events/events.ts), and every org list of events, orders or
- * attendees adds `coveredEventsCondition`. Until Teams exist (#25) there is no team tree,
- * so the scope is fixed to "everything"; #25 swaps in the real resolver here.
+ * attendees adds `coveredEventsCondition`. Scope is computed only by the SQL functions
+ * `covered_team_ids` and `led_team_ids` (db/schema/functions/teams.sql), from the current
+ * tree and memberships.
  */
 
 /** Team ids, or every team in the org. */
@@ -18,12 +19,43 @@ export type TeamIds = "all" | readonly string[];
  */
 export type EventScope = { covered: TeamIds; led: TeamIds };
 
+/** Reads a user's Event Scope with `sql`, a connection or a transaction. */
+async function readEventScope(
+  sql: Sql | TransactionSql,
+  orgId: string,
+  userId: string,
+): Promise<EventScope> {
+  const [row] = await sql<{ covered: string[] | null; led: string[] | null }[]>`
+    SELECT covered_team_ids(${orgId}, ${userId}) AS covered,
+      led_team_ids(${orgId}, ${userId}) AS led`;
+  if (!row) throw new Error("scope query returned no row");
+  return { covered: row.covered ?? "all", led: row.led ?? "all" };
+}
+
 /**
- * Resolves a Member's Event Scope once per request. Without Teams everyone covers every
- * event; Owners lead everywhere and Staff nowhere.
+ * A user's Event Scope in an org. Owners cover and lead every team; Unscoped Staff cover
+ * every team and lead none; Scoped Staff cover the subtrees of their teams and lead the
+ * subtrees of the teams where they are Lead. A non-member covers and leads nothing.
+ * Resolved once per request by `requireMember`, and from an order's org outside `/orgs`.
  */
-export function resolveEventScope(role: Role): EventScope {
-  return { covered: "all", led: role === "owner" ? "all" : [] };
+export async function resolveEventScope(orgId: string, userId: string): Promise<EventScope> {
+  return readEventScope(db(), orgId, userId);
+}
+
+/**
+ * The user's Event Scope, held still for the rest of `tx`: the team tree is locked shared
+ * (tree changes wait) and the user's org membership row for share (role and Team
+ * Membership changes for them wait). Call it before locking any event row, the same order
+ * team changes take, so the two can't deadlock.
+ */
+export async function lockEventScope(
+  tx: TransactionSql,
+  orgId: string,
+  userId: string,
+): Promise<Ev
… [17078 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse && git checkout -q --detach origin/19-team-scope 2>&1|tail -1; git status -sb | head -3; cat src/lib/http/body.ts src/lib/http/require-member.ts; cat db/schema/functions/teams.sql | head -120; grep -rn "cancel" src/routes/*.ts | head; grep -rn "validateBody" src | grep -v "body.ts"; ls src/*scope* src/*team*
```

<details><summary>Tool result</summary>

```
## HEAD (no branch)
import type { z } from "zod";
import { ApiError } from "./errors.ts";

/** Largest JSON body accepted: 1 MiB. Uploads have their own limits. */
export const MAX_JSON_BYTES = 1_048_576;

async function readCapped(request: Request): Promise<string> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_JSON_BYTES) {
    throw new ApiError("payload_too_large", "Request body is too large.");
  }
  if (!request.body) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  // Bun types request bodies as ReadableStream<any>; they always yield bytes.
  const stream = request.body as ReadableStream<Uint8Array>;
  for await (const chunk of stream) {
    size += chunk.byteLength;
    if (size > MAX_JSON_BYTES) {
      throw new ApiError("payload_too_large", "Request body is too large.");
    }
    chunks.push(chunk);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

export type JsonBodyResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

function checkBody<Schema extends z.ZodType>(
  schema: Schema,
  raw: unknown,
): JsonBodyResult<z.output<Schema>> {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const issue = result.error.issues[0];
    const where = issue && issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
    const message = `${where}${issue?.message ?? "Invalid input."}`;
    return { ok: false, error: new ApiError("validation_error", message) };
  }
  return { ok: true, data: result.data };
}

/**
 * Like `readJson`, but returns a malformed or invalid body as a result instead of
 * throwing it, for routes that can still answer before the 400 applies (an idempotent
 * replay). A body over 1 MiB still throws 413.
 */
export async function parseJsonBody<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
): Promise<JsonBodyResult<z.output<Schema>>> {
  const text = await readCapped(request);
  let raw: unknown;
  try {
    raw = text.trim() === "" ? undefined : JSON.parse(text);
  } catch {
    return {
      ok: false,
      error: new ApiError("validation_error", "Request body must be valid JSON."),
    };
  }
  return checkBody(schema, raw);
}

/**
 * Parses a request body as JSON and validates it. Malformed JSON and schema failures
 * both become 400 `validation_error`; bodies over 1 MiB become 413. Call it only after
 * auth and access checks, so the 401 → 404 → 403 → 400 order holds.
 */
export async function readJson<Schema extends z.ZodType>(
  request: Request,
  schema: Schema,
): Promise<z.output<Schema>> {
  const result = await parseJsonBody(request, schema);
  if (!result.ok) throw result.error;
  return result.data;
}

/**
 * Validates an already-parsed body, as `readJson` does: failures become 400
 * `validation_error`. For routes that judge some fields (404, 403) before the rest.
 */
export function validateBody<Schema extends z.ZodType>(
  schema: Schema,
  raw: unknown,
): z.output<Schema> {
  
… [4921 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse && grep -n -i "orders/{\|orders/:\|/cancel\|refund" SPEC.md | head -20; sed -n 55,125p src/routes/events.ts; grep -n "readRawJson\|parseJsonBody\|readJson" -r src --include=*.ts | grep -v test | head -30; grep -n -i "order" src/event-scope.integration.test.ts | head -60; grep -n -i "order\|scope" SPEC-ADDENDUM-A.md | head -30
```

<details><summary>Tool result</summary>

```
80:| 409 | `email_taken`, `slug_taken`, `already_member`, `last_owner`, `no_ticket_types`, `event_cancelled`, `quantity_below_sold`, `sold_out`, `sales_closed`, `idempotency_conflict`, `invalid_order_state`, `already_refunded`, `ticket_checked_in`, `not_sold_out`, `already_on_waitlist`, `already_checked_in`, `ticket_void` |
102:| Ledger entry | org, order, type (`payment` or `refund`), amount\_cents, created\_at |
107:> Addendum A (`SPEC-ADDENDUM-A.md`) adds nested Teams that narrow Staff access and let team Leads refund, view the ledger and manage their own webhooks. It overrides this section where they differ.
115:| Issue refunds, view the ledger | Yes | No | No |
164:| `POST /api/orgs/{orgId}/events/{eventId}/cancel` | Owner | (none) | `200 {event}` |
189:- **Cancelling an event** voids every ticket that isn't already void (checked-in tickets included), refunds every one of them that was paid for (with ledger entries and `order.refunded` webhooks), cancels pending orders and clears the waitlist. It then fires `event.cancelled`. Drafts and events that have already started can be cancelled. Cancelling is permanent.
198:| `POST /api/orders/{orderId}/pay` | Order's buyer | `card_number` | `200 {order, tickets}` |
199:| `POST /api/orders/{orderId}/cancel` | Order's buyer | (none) | `200 {order}` |
200:| `GET /api/orders/{orderId}` | Buyer, or owner or staff of the event's org | (none) | `200 {order, tickets}` |
205:**Order statuses:** `pending`, `paid`, `cancelled`, `expired`, `partially_refunded`, `refunded`.
243:## API: refunds, ledger and waitlist
247:| `POST /api/orgs/{orgId}/orders/{orderId}/refunds` | Owner | `ticket_ids: [...]`, plus an `Idempotency-Key` header | `201 {refund, order}` |
253:**Refunds**
255:- Only orders that are `paid` or `partially_refunded` can be refunded. Others return 409 `invalid_order_state`.  
256:- A refund covers specific tickets. The amount is the sum of those tickets' prices.  
257:- Refunded tickets become `void`, and their inventory is released.  
258:- The order becomes `refunded` when all its tickets are void, otherwise `partially_refunded`.  
259:- A ticket from another order returns 400\. A ticket that is already void returns 409 `already_refunded`. A checked-in ticket returns 409 `ticket_checked_in`. If any ticket fails, nothing is refunded.  
260:- Refunds are idempotent in the same way as orders: the same key never refunds twice.  
261:- Each refund writes one `refund` ledger entry and fires `order.refunded`.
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
  const teamId = await teamField(c, raw.team_id ?? nul
… [6166 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse && grep -rn "looseBody =" -A6 src | head -15; sed -n 355,400p src/event-scope.integration.test.ts; grep -rn "orders" src/routes/refunds.ts 2>/dev/null | head -5; grep -rn "orderAccess\|resolveEventScope\|lockEventScope" src --include=*.ts | grep -v test
```

<details><summary>Tool result</summary>

```
src/routes/teams.ts:31:const looseBody = z.looseObject({});
src/routes/teams.ts-32-
src/routes/teams.ts-33-const TEAM_ERRORS: Record<TeamChangeFailure, () => ApiError> = {
src/routes/teams.ts-34-  not_found: () => new ApiError("not_found", "Team not found."),
src/routes/teams.ts-35-  parent_not_found: () => new ApiError("not_found", "Parent team not found."),
src/routes/teams.ts-36-  forbidden: () => new ApiError("forbidden", "You can't manage this team."),
src/routes/teams.ts-37-  validation_error: () =>
--
src/routes/events.ts:34:const looseBody = z.looseObject({});
src/routes/events.ts-35-
src/routes/events.ts-36-const teamNotFound = () => new ApiError("not_found", "Team not found.");
src/routes/events.ts-37-
src/routes/events.ts-38-/**
src/routes/events.ts-39- * A `team_id` from a body: null, or the id of a team of this org. A string that names no
src/routes/events.ts-40- * team of this org (a non-UUID included) is 404; any other value is 400.
        await updateEvent(orgId, eventId, owner.token, { team_id: null });
        await deleteTeam(orgId, teamId, owner.token);
      }
    }
    for (const outcome of outcomes) expect(["200/409", "404/204"]).toContain(outcome);
  });
});

describe("Event Scope on orders", () => {
  it("shows Scoped Staff only the orders of events they Cover", async () => {
    const { owner, orgId, events, people } = await torontoOrg();
    const buyer = await registeredUser("Buyer");
    const orderOn = async (eventId: string) => {
      const ticketTypeId = await createdTicketTypeId(orgId, eventId, owner.token);
      const published = await eventAction(orgId, eventId, "publish", owner.token);
      if (published.status !== 200) throw new Error(`publish failed: ${published.status}`);
      return createdOrderId(eventId, buyer.token, oneLine(ticketTypeId));
    };
    const musicOrder = await orderOn(events.music);
    const sportsOrder = await orderOn(events.sports);
    const token = [redacted]

    expect((await getOrder(musicOrder, token)).status).toBe(200);
    expect((await getOrder(sportsOrder, token)).status).toBe(404);
    expect((await payOrder(musicOrder, token, { card_number: GOOD_CARD })).status).toBe(403);
    expect((await payOrder(sportsOrder, token, { card_number: GOOD_CARD })).status).toBe(404);

    const listed = async (who: string) => {
      const response = await api(`/api/orgs/${orgId}/orders?limit=100`, authed(who));
      expect(response.status).toBe(200);
      return eventPage.parse(response.body).items.map((item) => item.id);
    };
    expect(await listed(token)).toEqual([musicOrder]);
    expect(await listed(people.unscoped.token)).toEqual([musicOrder, sportsOrder]);
    expect((await getOrder(sportsOrder, people.unscoped.token)).status).toBe(200);
  });
});
src/lib/http/require-member.ts:4:import { type EventScope, resolveEventScope } from "../events/scope.ts";
src/lib/http/require-member.ts:25:  c.set("eventScope", await resolveEventScope(orgId, c.var.user.id));
src/lib/order
… [2083 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cd /Users/main/Code/antler-hackathon-2026/gatehouse && git grep -n "orders/:orderId/cancel" origin/main origin/19-team-scope -- src | head; git log --oneline origin/main -3; git checkout -q - 2>&1 | tail -1
```

<details><summary>Tool result</summary>

```
194af3e Merge pull request #29 from jakegoodmandev/18-teams
fff5dfa Merge pull request #32 from jakegoodmandev/07-payment
102bb92 Merge remote-tracking branch 'origin/main' into 18-teams
```

</details>

### 🤖 Assistant · 19:54:31Z

**Blockers:** None.

**Should-fix:** None.

**Nits / notes**
- `src/routes/orders.ts` has no `POST /orders/:orderId/cancel` route (SPEC.md:199) on `origin/main` or this branch. So "cancel uses the scope resolver" can't be checked here. `ownOrderId` (orders.ts:~100) is the shared 404→403 gate, so a future cancel route should call it first. Confirm cancel is tracked as a separate ticket.
- `src/event-scope.integration.test.ts:363-390` covers a scoped member, an unscoped member and a cross-scope 404. It doesn't cover several cases the PR is meant to guarantee:
  - A buyer who is also out-of-scope staff still sees their own order.
  - A non-member gets 404 on view, pay and the org order list.
  - An owner sees everything.
  - A scoped member's `/me/orders` still lists orders they bought.
  These all hold in the code (buyer check first, then `is_member`, then `coversTeam`), so adding them is optional.
- `src/lib/orders/order-access.ts:20-28` reads membership and scope in two separate unlocked reads. This is fine for read-only access and for the 403 gate, since pay and cancel are buyer-only and re-checked in `payOrder`. It would only matter if staff-side writes on orders are added later. Those would need `lockEventScope`, as the event writes use.

**Checked and OK**
- **Order access:** `orderAccess` uses the real resolver (`covered_team_ids` through `resolveEventScope(row.org_id, …)`).
  - A buyer is always `buyer`, before any scope check.
  - A non-member, or a missing order, returns `null` and a 404.
  - A member whose scope doesn't cover the event gets 404. A covered member gets view 200 and pay 403.
  - Owners and unscoped staff have `covered = "all"`. Events with no team are covered for everyone.
- **View, pay and the 404→403→400 order:** GET and pay both go through `orderAccess`. `ownOrderId` runs before the body is read, so precedence is 404→403→400.
- **Org order list:** `listOrgOrders` filters with `coveredEventsCondition(…, "e")` using the `requireMember` scope. A non-member never gets that far, because `requireMember` returns 404.
- **`src/lib/http/body.ts`:**
  - `parseJsonBody` behaves as before: the size cap runs in `readCapped`, malformed JSON returns `validation_error`, and the schema check moved unchanged into `checkBody`.
  - `readJson` still throws that error, so malformed JSON is a 400 and never a 500. An oversized body is still a 413.
  - `validateBody` takes already-parsed input, so it can't bypass the size cap or the malformed-JSON handling. Every caller (`src/routes/events.ts:69` and `:114`) first calls `readJson(c.req.raw, looseBody)`.
