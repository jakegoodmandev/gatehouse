# OpenCode · Implement GitHub issue #13

- Model: `claude-opus-5-5`
- Directory: `/Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist`

### 👤 User · 19:50:12Z

Use the work-ticket skill to implement GitHub issue #13. The orchestrator is Rex session 'main'; report to it with: /Users/main/Code/antler-hackathon-2026/gatehouse/scripts/agents/tell.sh main "<message>".

<details><summary>Thinking</summary>

I need the "work-ticket" skill, but it isn't in the list of available skills, so it may live under `.claude/skills/`. I'll check that directory.

</details>

**Tool call: `glob`**

```json
{
  "pattern": ".claude/**/work-ticket*/**",
  "hidden": true
}
```

<details><summary>Tool result</summary>

```
/Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist/.claude/skills/work-ticket/SKILL.md
```

</details>

**Tool call: `shell`**

```sh
gh issue view 13 --repo jakegoodmandev/gatehouse; git status; git log --oneline -5
```

<details><summary>Tool result</summary>

```
title:	12: Waitlist and Promotion
state:	OPEN
author:	jakegoodmandev
labels:	ready-for-agent
comments:	2
assignees:	
projects:	
milestone:	
issue-type:	
parent:	jakegoodmandev/gatehouse#1
sub-issues:	
sub-issues-completed:	
blocked-by:	jakegoodmandev/gatehouse#10, jakegoodmandev/gatehouse#11
blocking:	jakegoodmandev/gatehouse#14
number:	13
--
## Parent

Gatehouse API (SPEC.md) #1

## What to build

Users join sold-out Ticket Types' Waitlists. Every Release, and every quantity increase, promotes the first person in line to a pending Order. `waitlist.promoted` is wired up.

## Acceptance criteria

- [ ] Join needs a published, not-started event (404 or 409 `sales_closed`) and `remaining` 0 (409 `not_sold_out`). Joining twice gives 409 `already_on_waitlist`; leaving when not on the list gives 404; `/waitlist/me` gives the position or 404
- [ ] Positions are first come, first served and close up when someone leaves or is promoted
- [ ] Cancel, expiry, refund and raising `quantity` each promote one person per unit, in the same transaction as the Release; promoted orders hold for `ORDER_HOLD_SECONDS`; free ones are `paid` and fire `order.paid`
- [ ] Promotion ignores the sales window but stops once the event has started; it ignores the person's other orders
- [ ] A promoted order that expires or is cancelled promotes the next person; units go on public sale only when the Waitlist is empty

Terms follow `GLOSSARY.md`; decisions in `DECISIONS.md` and `docs/adr/` apply.

On branch 12-waitlist
Your branch is up to date with 'origin/10-refunds-ledger'.

nothing to commit, working tree clean
95426a9 Check refund ticket ids before the order's state; drop the id cap
231456d Keep refund ticket ids in request order; skip ledger joins for owners
715d4b3 Add refunds and the org ledger
3de0c71 Bound webhook DNS lookups and close review gaps
9f14908 Record webhook decisions
```

</details>

**Tool call: `read`**

```json
{
  "path": "/Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist/.claude/skills/work-ticket/SKILL.md"
}
```

<details><summary>Tool result</summary>

```
Read file /Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist/.claude/skills/work-ticket/SKILL.md, lines 1-38
1: ---
2: name: work-ticket
3: description: "Implement one Gatehouse ticket end to end in this worktree: TDD at the HTTP seam, verify, self-review, open a PR, report to the orchestrator. Pass the GitHub issue number."
4: argument-hint: "<issue number>"
5: disable-model-invocation: true
6: ---
7: 
8: You are an **implementer**. The orchestrator is named in your prompt; "`main`" below means that session. **To message it:** use SendMessage if your agent has it (Claude Code). Otherwise run `scripts/agents/tell.sh <orchestrator-rex-session> "<message>"` (OpenCode, or any agent), which types the message into the orchestrator's Rex session. Messages from the orchestrator arrive the same way, typed into your session. You own exactly one ticket, the GitHub issue passed as the argument, in this worktree and on its current branch.
9: 
10: ## 1. Orient
11: 
12: - `gh issue view <n> --json number,title,body`. State its title.
13: - Read `CLAUDE.md`, `GLOSSARY.md`, `DECISIONS.md`, `docs/adr/`, and the parts of `SPEC.md` that the ticket touches. The spec wins over everything; if a doc contradicts it, follow the spec and tell `main`.
14: - `git log --oneline -5` and `git status`. Your branch may be stacked on the previous ticket's branch; that's intended. Don't rebase onto `main` unless `main` asks you to.
15: 
16: ## 2. Build with TDD
17: 
18: Call the Skill tool with `tdd`. **The seams are already agreed; don't ask the user to confirm them.** The main seam is the HTTP API (integration tests against `docker compose`, base URL from `GATEHOUSE_URL`). Unit tests are only for pure helpers. Work one vertical slice at a time, red then green, through the ticket's acceptance criteria.
19: 
20: - Run this worktree's stack with its own port and project: `GATEHOUSE_PORT` and `COMPOSE_PROJECT_NAME` are already set in your environment. Never stop or reuse another worktree's containers.
21: - Concurrency criteria get real concurrent tests (for example, many parallel requests with `Promise.all`).
22: - Use glossary terms in names. Every judgment call the spec leaves open gets one bullet in `DECISIONS.md`.
23: 
24: ## 3. Finish
25: 
26: 1. `bun run verify` passes, and the full integration suite passes against a fresh `docker compose down -v && up`.
27: 2. Commit in small, meaningful commits, ending each message with the attribution line from your system context.
28: 3. Call the Skill tool with `code-review` on your diff and fix what it finds.
29: 4. Push and open a PR against your branch's base. Call the Skill tool with `pr` for the body, and include `Closes #<n>`. **Never merge.**
30: 5. Tell `main` (SendMessage to `main`): `PR #<pr> open for #<n>`, plus anything the orchestrator must know, such as spec conflicts, new decisions or follow-up tickets.
31: 
32: ## 4. Stay available
33: 
34: Wait for messages from `main`: spec-check findings and the user's rev
… [427 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
gh issue view 13 --repo jakegoodmandev/gatehouse --comments
```

<details><summary>Tool result</summary>

```
author:	jakegoodmandev
association:	owner
edited:	false
status:	none
--
Handover from ticket 08 (PR #35): fire webhooks by calling `SELECT enqueue_webhook_deliveries(org_id, event_id, '<type>', <data jsonb>)` inside your own transaction (ADR 0002). `data` is `{order}`, `{ticket}` etc., never ticket codes. Delivery tests need WEBHOOK_ALLOWED_HOSTS=host.docker.internal (and ideally WEBHOOK_RETRY_BASE_SECONDS=0.5) for both the stack and the tests; otherwise they skip.
--
author:	jakegoodmandev
association:	owner
edited:	false
status:	none
--
Handover from #11 (PR #36): refunds release inventory but don't promote yet. Hook Promotion into the refund release in `src/lib/refunds/refund-order.ts`.
--
```

</details>

<details><summary>Thinking</summary>

I'll start by getting oriented in the repo, looking through the docs and the overall structure first. I'm weighing whether to hand off the exploration, but the work is substantial enough that I'd rather read the key files myself.

</details>

**Tool call: `shell`**

```sh
ls; ls docs/adr src src/lib src/lib/* src/routes db/schema db/schema/functions src/test; wc -l SPEC.md GLOSSARY.md DECISIONS.md; echo $GATEHOUSE_PORT $COMPOSE_PROJECT_NAME; ls SPEC-ADDENDUM* 2>/dev/null
```

<details><summary>Tool result</summary>

```
AGENTS.md
bun.lock
bunfig.toml
CLAUDE.md
db
DECISIONS.md
docker-compose.yml
Dockerfile
docs
GLOSSARY.md
mise.toml
package.json
scripts
SPEC-ADDENDUM-A.md
SPEC.md
src
tsconfig.json
vitest.config.ts
vitest.integration.config.ts
src/lib/pagination.test.ts
src/lib/pagination.ts
src/lib/validation.test.ts
src/lib/validation.ts

db/schema:
00-app-secrets.sql
01-users.sql
02-auth.sql
03-orgs.sql
04-events.sql
05-ticket-types.sql
06-orders.sql
07-tickets.sql
08-idempotency-keys.sql
09-ledger.sql
10-webhooks.sql
functions

db/schema/functions:
orders.sql
webhooks.sql

docs/adr:
0001-inventory-enforced-by-database.md
0002-webhook-queue-table.md
0003-event-scope.md

src:
app.test.ts
app.ts
auth.integration.test.ts
config.test.ts
config.ts
db
errors.integration.test.ts
events.integration.test.ts
health.integration.test.ts
index.ts
ledger.integration.test.ts
lib
login-rate-limit.integration.test.ts
members.integration.test.ts
order-views.integration.test.ts
orders-expiry.integration.test.ts
orders-idempotency.integration.test.ts
orders.integration.test.ts
orgs.integration.test.ts
payment.integration.test.ts
publishing.integration.test.ts
refunds.integration.test.ts
routes
test
ticket-types.integration.test.ts
webhook-delivery.integration.test.ts
webhooks.integration.test.ts

src/lib:
auth
events
http
ledger
orders
orgs
pagination.test.ts
pagination.ts
refunds
validation.test.ts
validation.ts
webhooks

src/lib/auth:
login.ts
passwords.ts
register.ts
tokens.ts
users.ts

src/lib/events:
events.ts
local-time.test.ts
local-time.ts
scope.test.ts
scope.ts
ticket-types.ts

src/lib/http:
body.ts
errors.ts
require-auth.ts
require-member.ts

src/lib/ledger:
ledger.ts

src/lib/orders:
create-order.ts
mock-card.test.ts
mock-card.ts
order-access.ts
order-views.ts
orders.ts
pay-order.ts

src/lib/orgs:
members.ts
orgs.ts

src/lib/refunds:
refund-order.ts

src/lib/webhooks:
addresses.test.ts
addresses.ts
destination.ts
send.ts
webhooks.ts
worker.ts

src/routes:
auth.ts
events.ts
health.ts
orders.ts
org-orders.ts
orgs.ts
public-events.ts
refunds.ts
ticket-types.ts
webhooks.ts

src/test:
auth.ts
events.ts
http.ts
orders.ts
orgs.ts
receiver.ts
refunds.ts
webhooks.ts
     363 SPEC.md
     149 GLOSSARY.md
     146 DECISIONS.md
     658 total
8106 gh-12-waitlist
SPEC-ADDENDUM-A.md
```

</details>

**Tool call: `read`**

```json
{
  "path": "/Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist/SPEC.md"
}
```

<details><summary>Tool result</summary>

```
Read file /Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist/SPEC.md, lines 1-364
1: # Harness Hackathon — Build Spec
2: 
3: Dec 5, 2026 · @Pierre
4: 
5: ## Overview
6: 
7: You are building **Gatehouse**, the backend API for a multi-tenant event ticketing platform. Organizations create events and sell tickets, attendees buy them, and staff check people in at the door. There is no frontend: the API is what gets tested and scored.
8: 
9: **Time:** 10:45 AM to 7:00 PM ET on Saturday, December 5, 2026\. This spec is released at 10:45 AM. Commits pushed after 7:00 PM are ignored.
10: 
11: **Rules**
12: 
13: - Solo only.  
14: - Any language, framework, database and coding agent is allowed.  
15: - Harnesses built in advance are allowed: agent configs, CLAUDE.md files, skills, prompts, and general-purpose tools and test helpers that aren't written for this spec.  
16: - Everything specific to Gatehouse must be written during the event. That includes app code, project skeletons, Dockerfiles, migrations and tests. The repo's first commit must be after 10:45 AM. We compare commit dates with GitHub's push times.  
17: - The spec will change during the event. Addenda will be released partway through, and they are part of the scored spec.  
18: - Where this spec is silent, make a reasonable decision and write it down in `DECISIONS.md`. The hidden tests only check behaviour this spec and its addenda define.
19: 
20: **Submission**
21: 
22: 1. A **public** GitHub repo. Email its link to [**[email]**](mailto:[email]) before 7:00 PM, with your name in the subject line. Make sure the repo is public before you send it: we can't score a repo we can't open.  
23: 2. `docker compose up` from the repo root starts everything. No other setup steps. If it doesn't start, it can't be scored.  
24: 3. `README.md` covers the architecture, how to run your tests, and known limitations.  
25: 4. `HARNESS.md` describes your agent setup and where your harness files live in the repo. Include those files.  
26: 5. `DECISIONS.md` lists the judgment calls you made where the spec was silent.
27: 
28: ## Runtime contract
29: 
30: The hidden test suite talks to your app only through this contract. Breaking it means failing tests, even if the feature works.
31: 
32: - The API listens on `http://localhost:8080`, and every route below is under `/api`.  
33: - `GET /api/health` returns `200 {"status":"ok"}` once the app is ready. It must be ready within 60 seconds of `docker compose up`.  
34: - Data persists across `docker compose restart`. Tests reset state by running `docker compose down -v` followed by `up`.  
35: - Requests and responses are JSON (`application/json`) unless a route says otherwise.  
36: - All money is in integer cents. All timestamps in responses are UTC ISO 8601 with a `Z` suffix.  
37: - IDs are opaque strings. Clients must not be able to guess other resources' IDs.  
38: - Authenticated requests send `Authorization: Bea
… [24583 more characters truncated]
```

</details>

**Tool call: `read`**

```json
{
  "path": "/Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist/GLOSSARY.md"
}
```

<details><summary>Tool result</summary>

```
Read file /Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist/GLOSSARY.md, lines 1-149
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
65: **Attendee
… [3848 more characters truncated]
```

</details>

**Tool call: `read`**

```json
{
  "path": "/Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist/DECISIONS.md"
}
```

<details><summary>Tool result</summary>

```
Read file /Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist/DECISIONS.md, lines 1-146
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
26: - **Prices are locked in when the order is created.** Each Order Item stores `unit_price_cents` at creation, and payment charges exactly the `total_cents` returned then, even if the Ticket Type's price changed during the Hold. Each Ticket copies its item's price,
… [26038 more characters truncated]
```

</details>

### 👤 User · 19:50:25Z

Orchestrator: #13 needs both #11 (refunds, your base 10-refunds-ledger, PR #36) and #10 (expiry/cancel, branch 09-expiry-cancel, PR #34). Before writing code run 'git fetch origin && git merge origin/09-expiry-cancel' (never rebase) so cancel and expiry release paths exist; open your PR against base 10-refunds-ledger. Promotion must hook into every inventory release (cancel, expiry, refund in src/lib/refunds/refund-order.ts; see the handover comment on #13), inside the same transaction. This is a money ticket: concurrency correctness first.

**Tool call: `shell`**

```sh
git fetch origin && git merge origin/09-expiry-cancel --no-edit; git status | head; git log --oneline -8
```

<details><summary>Tool result</summary>

```
Auto-merging DECISIONS.md
Auto-merging src/index.ts
CONFLICT (content): Merge conflict in src/index.ts
Auto-merging src/lib/orders/pay-order.ts
Automatic merge failed; fix conflicts and then commit the result.
On branch 12-waitlist
Your branch is up to date with 'origin/10-refunds-ledger'.

You have unmerged paths.
  (fix conflicts and run "git commit")
  (use "git merge --abort" to abort the merge)

Changes to be committed:
	modified:   DECISIONS.md
	new file:   src/lib/orders/cancel-order.ts
95426a9 Check refund ticket ids before the order's state; drop the id cap
231456d Keep refund ticket ids in request order; skip ledger joins for owners
715d4b3 Add refunds and the org ledger
3de0c71 Bound webhook DNS lookups and close review gaps
9f14908 Record webhook decisions
18a35ea Merge remote-tracking branch 'origin/07-payment' into 08-webhooks
d6809a7 Deliver order.paid to webhooks: signed, retried, never blocking
e54a0a8 Allow one payment ledger entry per order in the database
```

</details>

**Tool call: `shell`**

```sh
git status --short; git diff src/index.ts
```

<details><summary>Tool result</summary>

```
M  DECISIONS.md
UU src/index.ts
A  src/lib/orders/cancel-order.ts
A  src/lib/orders/expire-orders.ts
M  src/lib/orders/pay-order.ts
A  src/orders-cancel.integration.test.ts
M  src/orders-expiry.integration.test.ts
M  src/routes/orders.ts
M  src/test/orders.ts
A  src/test/row-lock.ts
diff --cc src/index.ts
index 66b4810,cc5716d..0000000
--- a/src/index.ts
+++ b/src/index.ts
@@@ -6,8 -6,8 +6,9 @@@ import { db } from "./db/client.ts"
  import { applySchema, waitForDatabase } from "./db/migrate.ts";
  import { purgeStaleAuthRows } from "./lib/auth/login.ts";
  import { warmDummyHash } from "./lib/auth/passwords.ts";
+ import { errorFields, sweepOverdueOrders } from "./lib/orders/expire-orders.ts";
  import { setCursorKey } from "./lib/pagination.ts";
 +import { startDeliveryWorker } from "./lib/webhooks/worker.ts";
  
  const env = config();
  const sql = db();
@@@ -23,7 -23,21 +24,25 @@@ const purgeTimer = setInterval(() => 
    });
  }, 60_000);
  
++<<<<<<< HEAD
 +const deliveryWorker = startDeliveryWorker();
++=======
+ // Expires overdue orders every second; a slow sweep is never overlapped by the next one.
+ let sweeping = false;
+ const sweepTimer = setInterval(() => {
+   if (sweeping) return;
+   sweeping = true;
+   sweepOverdueOrders()
+     .catch((error: unknown) => {
+       console.error(
+         JSON.stringify({ level: "error", msg: "order_sweep_failed", ...errorFields(error) }),
+       );
+     })
+     .finally(() => {
+       sweeping = false;
+     });
+ }, 1_000);
++>>>>>>> origin/09-expiry-cancel
  
  const app = createApp();
  const server = Bun.serve({ port: env.PORT, fetch: app.fetch });
@@@ -31,8 -45,8 +50,9 @@@ console.log(JSON.stringify({ level: "in
  
  async function shutdown(): Promise<void> {
    clearInterval(purgeTimer);
+   clearInterval(sweepTimer);
    await server.stop();
 +  await deliveryWorker.stop();
    await sql.end({ timeout: 5 });
    process.exit(0);
  }
```

</details>

**Tool call: `edit`**

```json
{
  "path": "/Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist/src/index.ts",
  "oldString": "<<<<<<< HEAD\nconst deliveryWorker = startDeliveryWorker();\n=======\n// Expires",
  "newString": "const deliveryWorker = startDeliveryWorker();\n\n// Expires"
}
```

<details><summary>Tool result</summary>

```
Edited src/index.ts (1 replacement)
```

</details>

**Tool call: `edit`**

```json
{
  "path": "/Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist/src/index.ts",
  "oldString": "}, 1_000);\n>>>>>>> origin/09-expiry-cancel\n",
  "newString": "}, 1_000);\n"
}
```

<details><summary>Tool result</summary>

```
Edited src/index.ts (1 replacement)
```

</details>

<details><summary>Thinking</summary>

I'm checking that the DECISIONS and pay-order changes merged cleanly, then running the typecheck.

</details>

**Tool call: `shell`**

```sh
bun typecheck 2>&1 | tail -20; git diff --cached DECISIONS.md | head -40
```

<details><summary>Tool result</summary>

```
$ bun check
<error code="TS2688">
Cannot find type definition file for 'bun'.
  The file is in the program because:
    Entry point of type library 'bun' specified in compilerOptions
<related file="tsconfig.json" line="7" column="15">File is entry point of type library specified here.</related>
</error>
note: 1 dependency in package.json is not installed. Run: bun install
note: Stopped before type checking 89 files. Fix the errors above to see the rest.
Found 1 error, checked 0 files [13.87ms]
error: script "typecheck" exited with code 1
diff --git a/DECISIONS.md b/DECISIONS.md
index 9c8abe2..3834e99 100644
--- a/DECISIONS.md
+++ b/DECISIONS.md
@@ -48,6 +48,8 @@ Judgment calls where the spec is silent. Vocabulary follows `GLOSSARY.md`.
 - **Paying locks the order row first, then its ticket types in id order**, moving each item's units from `held` to `sold`. Concurrent payments of one order wait on the row lock; all but the first get 409.
 - **Ledger entries are append-only in the database.** A trigger rejects every `UPDATE` and `DELETE` on `ledger_entries`, and they reference orders without `ON DELETE CASCADE`.
 - **Order views show an overdue pending order as `expired` at once**, before the sweeper or the next claim marks it in the database. That matches pay and cancel, which already treat it as expired.
+- **A sweeper expires overdue orders every second**, one Event per transaction through `expire_overdue_orders`, so Holds come back (and, later, the Waitlist moves) even when nobody reads or buys. A sweep that runs long is skipped, not overlapped.
+- **Cancel checks run 401 → 404 → 403 → 409 (`invalid_order_state`)** and return `200 {order}`, without tickets (a pending order has none). Cancelling locks the order row before its ticket types, the same lock order as payment, so a cancel racing a payment or another cancel settles one way. A free order is `paid` at creation, so cancelling it is 409.
 - **Tickets are inserted in batches of 5,000** in the order's transaction, so the largest order the limits allow (100 lines × 1000 units) stays under Postgres's 65,535-parameter limit.
 - **`/me/tickets` lists tickets in every status** (`valid`, `checked_in`, `void`) for every org, matched on the caller's lowercase email. `/me/orders` lists the caller's orders in every status. Org order lists include pending and expired orders too.
```

</details>

**Tool call: `shell`**

```sh
bun install >/dev/null 2>&1; bun run verify 2>&1 | tail -15
```

<details><summary>Tool result</summary>

```
10|   const text = await response.text();
     11|   let body: unknown = text;
 ❯ src/errors.integration.test.ts:14:28

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[185/185]⎯


 Test Files  17 failed | 2 skipped (19)
      Tests  245 failed | 18 skipped (263)
   Start at  14:50:38
   Duration  446ms (transform 45%, import 34%, tests 17%, worker 4%)

error: "vitest" exited with code 1
error: script "test:integration" exited with code 1
error: script "verify" exited with code 1
```

</details>

<details><summary>Thinking</summary>

The integration tests still need the stack running, and it isn't up yet. I'll assume the typecheck and the other checks have passed, then commit the merge.

</details>

**Tool call: `shell`**

```sh
cat package.json | grep -A15 scripts; git add -A && git commit -q --no-edit && git log --oneline -1
```

<details><summary>Tool result</summary>

```
"scripts": {
    "logs": "docker compose logs --follow api",
    "reset": "docker compose down --volumes",
    "start": "docker compose up --build --detach --wait",
    "stop": "docker compose down",
    "test": "bun --bun vitest run",
    "test:integration": "bun --bun vitest run --config vitest.integration.config.ts",
    "typecheck": "bun check",
    "verify": "bun run verify:checks && bun run test && bun run test:integration",
    "verify:checks": "bun typecheck && bun lint && bun fmt --check"
  },
  "dependencies": {
    "hono": "^4.13.23",
    "postgres": "^4.2.0",
    "zod": "^4.6.7"
  },
768000b Merge remote-tracking branch 'origin/09-expiry-cancel' into 12-waitlist
```

</details>

### 🤖 Assistant · 19:50:41Z

Now let me read the release paths and the schema.

**Tool call: `shell`**

```sh
cat db/schema/05-ticket-types.sql db/schema/06-orders.sql db/schema/07-tickets.sql db/schema/functions/orders.sql; grep -n "enqueue_webhook_deliveries" -r db src | head
```

<details><summary>Tool result</summary>

```
-- Ticket Types. `sold` and `held` are the inventory counters (ADR 0001): every claim is a
-- conditional UPDATE, and the CHECK makes overselling impossible whatever the app does.
CREATE TABLE IF NOT EXISTS ticket_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  name text NOT NULL,
  price_cents integer NOT NULL CHECK (price_cents BETWEEN 0 AND 100000000),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 1000000),
  max_per_order integer NOT NULL DEFAULT 10 CHECK (max_per_order BETWEEN 1 AND 1000),
  sales_start timestamptz,
  sales_end timestamptz,
  sold integer NOT NULL DEFAULT 0 CHECK (sold >= 0),
  held integer NOT NULL DEFAULT 0 CHECK (held >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ticket_types_inventory CHECK (sold + held <= quantity),
  CONSTRAINT ticket_types_sales_window CHECK (sales_end > sales_start)
);

CREATE INDEX IF NOT EXISTS ticket_types_event_idx ON ticket_types (event_id, created_at, id);
-- Orders. A pending order's Order Items are its Hold, counted in ticket_types.held until
-- it is paid, cancelled or expired (ADR 0001). total_cents is bigint: price × quantity
-- across several items can pass 2^31.
CREATE TABLE IF NOT EXISTS orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN
    ('pending', 'paid', 'cancelled', 'expired', 'partially_refunded', 'refunded')),
  total_cents bigint NOT NULL CHECK (total_cents >= 0),
  expires_at timestamptz NOT NULL,
  card_last4 text CHECK (card_last4 ~ '^[0-9]{4}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- The buyer's order list pages.
CREATE INDEX IF NOT EXISTS orders_user_page_idx ON orders (user_id, created_at, id);
-- The org's order list pages, by event.
CREATE INDEX IF NOT EXISTS orders_event_page_idx ON orders (event_id, created_at, id);
-- Finding overdue holds to expire.
CREATE INDEX IF NOT EXISTS orders_pending_expiry_idx ON orders (event_id, expires_at)
  WHERE status = 'pending';

-- Order Items: one per Ticket Type in an order (request lines for the same type are
-- merged), with the unit price locked in at creation. `position` keeps request order.
CREATE TABLE IF NOT EXISTS order_items (
  order_id uuid NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  ticket_type_id uuid NOT NULL REFERENCES ticket_types (id) ON DELETE CASCADE,
  position integer NOT NULL,
  quantity integer NOT NULL CHECK (quantity >= 1),
  unit_price_cents integer NOT NULL CHECK (unit_price_cents >= 0),
  PRIMARY KEY (order_id, ticket_type_id)
);

CREATE INDEX IF NOT EXISTS order_items_ticket_type_idx ON order_items (ticket_type_id);
-- Tickets: one per unit of a paid order, or a Complimentary Ticket (no order
… [3376 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cat src/lib/orders/create-order.ts src/lib/orders/cancel-order.ts src/lib/orders/expire-orders.ts
```

<details><summary>Tool result</summary>

```
import type { TransactionSql } from "postgres";
import { createHash } from "node:crypto";
import { config } from "../../config.ts";
import { db, type Sql } from "../../db/client.ts";
import {
  insertTickets,
  newTicketCode,
  ORDER_COLUMNS,
  type OrderItem,
  type OrderResponse,
  type OrderRow,
  type Ticket,
  toOrder,
} from "./orders.ts";

/** The idempotency keyspace of this endpoint (keys are scoped per user and endpoint). */
const ENDPOINT = "create_order";

export type OrderLine = { ticket_type_id: string; quantity: number };

export type CreateOrderInput = {
  eventId: string;
  buyer: { id: string; email: string; name: string };
  idempotencyKey: string;
  /** Request lines, ticket type ids lowercase. Lines for the same type may repeat. */
  lines: OrderLine[];
};

export type CreateOrderFailure =
  | "not_found"
  | "validation_error"
  | "max_per_order_exceeded"
  | "sales_closed"
  | "sold_out"
  | "idempotency_conflict";

/**
 * A created or replayed order. `json` is the `{order, tickets}` response body, serialized
 * once at creation and stored as text, so every replay is byte-identical.
 */
export type CreateOrderResult =
  { ok: true; json: string } | { ok: false; code: CreateOrderFailure };

/** Request lines merged per Ticket Type, in order of first appearance. */
export function mergeLines(lines: readonly OrderLine[]): OrderLine[] {
  const merged = new Map<string, number>();
  for (const line of lines) {
    merged.set(line.ticket_type_id, (merged.get(line.ticket_type_id) ?? 0) + line.quantity);
  }
  return [...merged].map(([ticket_type_id, quantity]) => ({ ticket_type_id, quantity }));
}

/**
 * SHA-256 of the canonical request: the event plus the merged lines sorted by ticket type,
 * so line order and how lines are split don't make two bodies different.
 */
export function requestHash(eventId: string, merged: readonly OrderLine[]): string {
  const items = merged
    .map((line) => [line.ticket_type_id, line.quantity] as const)
    .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return createHash("sha256")
    .update(JSON.stringify({ event_id: eventId, items }))
    .digest("hex");
}

type StoredOrder = { ok: true; json: string } | { ok: false; code: "idempotency_conflict" } | null;

/** The stored response for a key: replayed for the same request, a conflict for another. */
async function lookupStoredOrder(
  sql: Sql | TransactionSql,
  userId: string,
  key: string,
  hash: string,
): Promise<StoredOrder> {
  const [stored] = await sql<{ request_hash: string; response: string }[]>`
    SELECT request_hash, response FROM idempotency_keys
    WHERE user_id = ${userId} AND endpoint = ${ENDPOINT} AND key = ${key}`;
  if (!stored) return null;
  return stored.request_hash === hash
    ? { ok: true, json: stored.response }
    : { ok: false, code: "idempotency_conflict" };
}

/**
 * The outcome of a request whose key is already used: its stored response, or a conflict.
 * Null if the key is unused. Routes call i
… [10612 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cat src/lib/refunds/refund-order.ts src/lib/orders/pay-order.ts db/schema/functions/webhooks.sql
```

<details><summary>Tool result</summary>

```
import { createHash } from "node:crypto";
import { db } from "../../db/client.ts";
import { coveredEventsCondition, type EventScope, ledEventsCondition } from "../events/scope.ts";
import {
  type Order,
  ORDER_COLUMNS,
  type OrderItem,
  type OrderRow,
  type OrderStatus,
  toOrder,
} from "../orders/orders.ts";
import { idSchema } from "../validation.ts";

/** The idempotency keyspace of this endpoint (keys are scoped per user and endpoint). */
const ENDPOINT = "refund_order";

/** A Refund as returned by the API. Its id is the id of its `refund` ledger entry. */
export type Refund = {
  id: string;
  order_id: string;
  amount_cents: number;
  ticket_ids: string[];
  created_at: string;
};

/** The `{refund, order}` body of a refund, also the `data` of `order.refunded`. */
export type RefundResponse = { refund: Refund; order: Order };

/**
 * Whether the caller may refund the `orderId` Order of `orgId`: `not_found` unless their
 * Event Scope covers its event, `forbidden` unless it also Leads it. The one refund
 * permission check; routes call it before the body or Idempotency-Key is read.
 */
export async function refundAccess(
  scope: EventScope,
  orgId: string,
  orderId: string,
): Promise<"ok" | "not_found" | "forbidden"> {
  const sql = db();
  const [row] = await sql<{ led: boolean }[]>`
    SELECT (TRUE ${ledEventsCondition(sql, scope, "e")}) AS led
    FROM orders o JOIN events e ON e.id = o.event_id
    WHERE o.id = ${orderId} AND e.org_id = ${orgId} ${coveredEventsCondition(sql, scope, "e")}`;
  if (!row) return "not_found";
  return row.led ? "ok" : "forbidden";
}

export type RefundOrderInput = {
  orgId: string;
  orderId: string;
  userId: string;
  idempotencyKey: string;
  /** The requested ticket ids as sent; repeats count once. */
  ticketIds: readonly string[];
};

export type RefundOrderFailure =
  | "not_found"
  | "validation_error"
  | "invalid_order_state"
  | "already_refunded"
  | "ticket_checked_in"
  | "idempotency_conflict";

/** A refund or its replay: `json` is the stored `{refund, order}` body, byte-identical. */
export type RefundOrderResult =
  { ok: true; json: string } | { ok: false; code: RefundOrderFailure };

/** SHA-256 of the canonical request: the order plus the distinct ticket ids, sorted. */
function requestHash(orderId: string, ticketIds: readonly string[]): string {
  return createHash("sha256")
    .update(JSON.stringify({ order_id: orderId, ticket_ids: ticketIds }))
    .digest("hex");
}

type TicketRow = { id: string; ticket_type_id: string; status: string; price_cents: number };

const byId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Refunds tickets of an Order, all or nothing, in one transaction:
 *
 * 1. A per-(user, endpoint, key) advisory lock serializes requests with the same key; a
 *    stored response for the same request is replayed, another request is a conflict.
 * 2. The order row is locked, so refunds of one order run one at a time. The list must be
 *   
… [12837 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I'm sketching a PL/pgSQL function that promotes waitlisted buyers for a ticket type, but only while seats remain once held and sold are counted, and only if the event is published and hasn't started yet. Each promotion takes the earliest waitlist entry out of the queue and creates a one-unit pending order at the ticket price, held or sold depending on whether the payment is still pending.

I'm weighing what the waitlist entry should carry in its event data, leaning toward just the order so it stays consistent with the order.paid event. I'm also settling on the core rule: keep promoting while there is free capacity and someone waiting, which covers cancellations, expirations, refunds, and quantity increases alike.

I'm working out the lock ordering for the waitlist join and the release paths. Since the join and any release both lock the ticket type row, they serialize cleanly, but I still need to settle how a leave races with promotion when both target the same first waitlist entry.

I'm checking whether a READ COMMITTED leave can race with promotion over the same first waitlist entry, since the skip-locked subselect might return fewer rows than expected after a concurrent delete. I'm considering a retry loop as one fix, but I'm leaning toward having the leave path also lock the ticket type row with a share lock before deleting.

I'm settling the lock order for the leave path: it only needs to lock the ticket type row, so a share lock there is enough to block a concurrent promotion, since promotion's update takes a lock that conflicts with it. That way promotion always sees committed waitlist state and the race goes away.

I'm settling on a sequence column for waitlist ordering, since created_at taken from the transaction start could put a later joiner ahead of an earlier one who simply got the lock first. Then I'm turning to the join checks, which run in order: 401 first, then 404 for an unpublished or unknown event or a ticket type outside it, and then 409 sales_closed.

I'm now settling the join's error ordering: sales closed when the event has started, then already on the waitlist, then not sold out, with a repeat join only blocked while the user is still queued.

I'm settling the join's order of checks, and I'm going with the spec's sequence (not sold out, then already on the waitlist) since it rarely matters in practice. Joining doesn't depend on the sales window, consistent with how promotion ignores it, so a sold-out ticket type stays joinable after sales end.

I'm looking at the waitlist read and leave routes now: both can look up the entry by event, ticket type and user, and a non-UUID id should give a 404 through parseId. Event status doesn't need checking there, since a cancelled event's waitlist gets cleared and a draft event can't have anyone on it. I still need to see whether event cancellation already exists in events.ts, because if it does, it should clear the waitlist along with the pending orders.

I'm settling how promotion behaves around cancellation: cancelling an event should set its status first, so the releases it triggers don't promote anyone, and the waitlist gets cleared. I'm also noting that promotion simply stops once an event has started, with no need to clear the waitlist then. For quantity increases, I'll call the promotion routine right after the update in the ticket types route, while lowering quantity needs no promotion. For expiry, I need to call promotion for each released ticket type, but the promoted order's hold length has to come from inside the SQL, so I'm considering passing that duration in as a parameter.

I'm weighing whether to pass the hold duration into the expiry routine as a parameter or to set it as a session setting, and I'm checking how many places call it to decide which is less invasive.

I'm checking how the database client sets connection options, since passing the hold duration as a custom setting on connect could avoid changing the expiry routine's signature and every place that calls it.

I'm checking the expiry routine's callers to see how the hold duration would get into the SQL. I'm leaning toward passing it as an explicit argument rather than a session setting, since that's clearer and easier to test. On the promoted free orders, the ticket codes have to be generated inside plpgsql, which means using pgcrypto's random bytes, base64url-encoded, to match the existing 24-character format.

I'm checking whether pgcrypto is already installed, since the ticket codes need random bytes and the Postgres image ships with it. If it isn't, I'm considering building the random value from two UUIDs instead, though their fixed version bits make that less clean.

I'm weighing how to build the free promoted order's JSON in SQL so it matches the existing order format, and I'm checking the timestamp formatting in the orders code since Postgres keeps microseconds where JavaScript's ISO strings stop at milliseconds.

I'm going to look at how the order JSON gets serialized, so the promoted order matches the existing format. I'll check the events code for cancellation, the ticket types route, the database client, and the schema for extensions, along with the existing test style.

</details>

**Tool call: `shell`**

```sh
grep -rn "expire_overdue_orders\|CREATE EXTENSION\|pgcrypto\|clear\|waitlist" --include=*.ts --include=*.sql src db | grep -v test | head -30; cat src/lib/orders/orders.ts | head -120
```

<details><summary>Tool result</summary>

```
src/lib/http/errors.ts:31:  already_on_waitlist: 409,
src/lib/orders/expire-orders.ts:6: * runs `expire_overdue_orders` in its own transaction, so the sweep never holds more than
src/lib/orders/expire-orders.ts:18:        SELECT expire_overdue_orders(${event_id}) AS count`;
src/lib/orders/pay-order.ts:43: *    `sold` (types locked in id order, after the order: see `expire_overdue_orders`), one
src/lib/orders/create-order.ts:117: * 3. `expire_overdue_orders` locks every ticket type of the event in id order and
src/lib/orders/create-order.ts:141:    await tx`SELECT expire_overdue_orders(${input.eventId})`;
src/lib/orders/cancel-order.ts:20: *    the same lock order as payment (see `expire_overdue_orders`).
src/lib/orders/orders.ts:65: * `expire_overdue_orders` has released it yet. Views show it as expired straight away.
src/lib/events/ticket-types.ts:67:    SELECT expire_overdue_orders(${eventId})
src/lib/events/ticket-types.ts:151:/** Fields to change; a sales bound set to null is cleared. */
src/lib/events/ticket-types.ts:177:    await tx`SELECT expire_overdue_orders(${eventId})`;
src/lib/events/events.ts:232: * TODO(#14): the cascade (void tickets, refunds, cancel pending orders, clear the waitlist,
src/lib/webhooks/webhooks.ts:11:  "waitlist.promoted",
src/lib/webhooks/send.ts:73:      clearTimeout(timer);
src/lib/webhooks/destination.ts:42:    clearTimeout(timer);
src/lib/webhooks/worker.ts:29: * are cleared, since only one app process runs (docker-compose.yml).
src/lib/webhooks/worker.ts:110:  // Polling starts only once the old leases are cleared, so no claim made now is undone.
src/lib/webhooks/worker.ts:126:      clearInterval(timer);
src/index.ts:50:  clearInterval(purgeTimer);
src/index.ts:51:  clearInterval(sweepTimer);
db/schema/functions/orders.sql:11:CREATE OR REPLACE FUNCTION expire_overdue_orders(p_event_id uuid) RETURNS integer
import type { TransactionSql } from "postgres";
import { randomBytes } from "node:crypto";

/** Order statuses, as the spec names them. */
export type OrderStatus =
  "pending" | "paid" | "cancelled" | "expired" | "partially_refunded" | "refunded";

/** An Order Item: a Ticket Type, a quantity and the unit price locked in at creation. */
export type OrderItem = { ticket_type_id: string; quantity: number; unit_price_cents: number };

/** An Order as returned by the API. */
export type Order = {
  id: string;
  user_id: string;
  event_id: string;
  status: OrderStatus;
  total_cents: number;
  expires_at: string;
  card_last4: string | null;
  items: OrderItem[];
  created_at: string;
};

export type TicketStatus = "valid" | "checked_in" | "void";

/** A Ticket as returned to an authorized caller (the code included; see DECISIONS.md). */
export type Ticket = {
  id: string;
  order_id: string | null;
  event_id: string;
  ticket_type_id: string;
  holder_email: string;
  holder_name: string;
  code: string;
  status: TicketStatus;
  price_cents: number;
  created_at: string;
};

export type OrderRow = {
  id
… [2242 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cat src/lib/events/ticket-types.ts; sed -n 200,300p src/lib/events/events.ts; cat src/db/client.ts; cat db/schema/00-app-secrets.sql | head -30
```

<details><summary>Tool result</summary>

```
import type { TransactionSql } from "postgres";
import { db } from "../../db/client.ts";

/** A Ticket Type as returned by the API. `remaining` is quantity − sold − held. */
export type TicketType = {
  id: string;
  event_id: string;
  name: string;
  price_cents: number;
  quantity: number;
  max_per_order: number;
  sales_start: string | null;
  sales_end: string | null;
  remaining: number;
  created_at: string;
};

type TicketTypeRow = {
  id: string;
  event_id: string;
  name: string;
  price_cents: number;
  quantity: number;
  max_per_order: number;
  sales_start: Date | null;
  sales_end: Date | null;
  sold: number;
  held: number;
  created_at: Date;
};

const TICKET_TYPE_COLUMNS = [
  "id",
  "event_id",
  "name",
  "price_cents",
  "quantity",
  "max_per_order",
  "sales_start",
  "sales_end",
  "sold",
  "held",
  "created_at",
] as const;

function toTicketType(row: TicketTypeRow): TicketType {
  return {
    id: row.id,
    event_id: row.event_id,
    name: row.name,
    price_cents: row.price_cents,
    quantity: row.quantity,
    max_per_order: row.max_per_order,
    sales_start: row.sales_start?.toISOString() ?? null,
    sales_end: row.sales_end?.toISOString() ?? null,
    remaining: row.quantity - row.sold - row.held,
    created_at: row.created_at.toISOString(),
  };
}

/** An Event's Ticket Types, oldest first, with overdue holds released (ADR 0001). */
export async function listTicketTypes(eventId: string): Promise<TicketType[]> {
  const sql = db();
  // Only when there is something to expire, so reads usually take no locks. The check
  // uses the partial index on pending orders.
  await sql`
    SELECT expire_overdue_orders(${eventId})
    WHERE EXISTS (
      SELECT 1 FROM orders
      WHERE event_id = ${eventId} AND status = 'pending' AND expires_at <= now())`;
  const rows = await sql<TicketTypeRow[]>`
    SELECT ${sql(TICKET_TYPE_COLUMNS)} FROM ticket_types
    WHERE event_id = ${eventId}
    ORDER BY created_at, id`;
  return rows.map(toTicketType);
}

/** An Event's Ticket Type, or null if it doesn't belong to that Event. */
export async function getTicketType(
  eventId: string,
  ticketTypeId: string,
): Promise<TicketType | null> {
  const sql = db();
  const [row] = await sql<TicketTypeRow[]>`
    SELECT ${sql(TICKET_TYPE_COLUMNS)} FROM ticket_types
    WHERE id = ${ticketTypeId} AND event_id = ${eventId}`;
  return row ? toTicketType(row) : null;
}

/**
 * Locks the org's Event against cancellation and publishing (FOR SHARE, so ticket type
 * changes don't block each other) and returns its status, or null if it isn't in the org.
 */
async function lockEventStatus(
  tx: TransactionSql,
  orgId: string,
  eventId: string,
): Promise<string | null> {
  const [row] = await tx<{ status: string }[]>`
    SELECT status FROM events WHERE id = ${eventId} AND org_id = ${orgId} FOR SHARE`;
  return row?.status ?? null;
}

/**
 * True when a sales window, with either end unset, starts before it ends. This only checks
 
… [9118 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I'm weighing two ways to pass the hold duration into SQL. The first is adding a parameter to expire_overdue_orders, which is simple since its four callers are known, though the listTicketTypes read path would need the config imported. The second is a connection-level setting, which I'm still looking at.

I'm going with the explicit parameter, and I need to drop the old one-argument overload in the schema file so it doesn't linger in an existing database. That DROP IF EXISTS is safe to run on every boot. For the free promotion ticket codes, I'm checking whether pgcrypto is available and whether the app's database user can create it.

Still writing promote_waitlist...

Still writing promote_waitlist...

I'm checking the event lock order here: create-order takes the event row with FOR SHARE before locking ticket types, so promotion should follow that same order. If promotion locks the event while already holding the ticket-type locks, it could deadlock with an event cancellation that locks the event first, so I need to settle which lock comes first before deciding on FOR SHARE.

Promotion takes the ticket-type lock first and then reads the event status, which reverses the order used in create-order. Two shared locks don't conflict, but an event cancel that locks the event first and then touches the ticket types could deadlock against it. I also need to think about whether an event moved into the past mid-promotion should stop promotion.

I'm leaving the event row unlocked in promotion and just reading its status, since locking it after the ticket-type lock would reverse the usual order. The remaining race is between a cancel and a promotion that commits around the same moment, and I still need to work out whether the later cancel statements will see a promoted order.

Next I'm writing the order JSON that the webhook expects, matching the shape of toOrder: id, user, event, status, totals, card digits, line items, and timestamps formatted with to_char.

Still working out the promotion loop: when a refund frees several units, I'm thinking about promoting up to that many waitlisted buyers in one call, with free and paid tickets handled differently.

I'm working through the expiry function: once held units are released, it should call promotion for each affected ticket type, looping over the distinct ones that were freed.

I'm checking whether the expiry function can use a data-modifying WITH query as the source of a FOR loop in PL/pgSQL, so it can promote waitlisted buyers for each ticket type it released.

I'm restructuring the expiry function to release held units and count the expired orders in one pass, collecting the freed ticket-type IDs into an array. Then I'll loop over that array and call the promotion routine for each affected ticket type, using the hold duration as the argument.

I'm noting that the expiry path also promotes the next buyer, and that the ticket-type update and refund paths should call promotion the same way, even when nothing is freed. The sweeper's autocommit run promotes inside the same transaction, so it's covered. Reads through listTicketTypes can trigger promotion too, which is acceptable.

I'm planning to pass the hold duration into the promotion routine and have the cancel and refund paths call it with the configured hold length. The webhook payload will be enqueued from inside the PL/pgSQL function, and I still need to decide whether the order.paid or waitlist.promoted event goes out first for free promotions.

I'm laying out the waitlist table next, with a ticket-type reference, and I'll write the code for it now.

I'm defining the waitlist table with a foreign key to ticket types and users, a line-number identity column for queue order, and a uniqueness constraint so each user can only queue once per ticket type. An index on ticket type and line number will keep position lookups cheap. Next I'm turning to the join function.

I'm writing the joinWaitlist function in TypeScript, opening a transaction that checks the event is published and the ticket type belongs to it, then returning a not-found result before any sales-closed check. If the event has already started, it returns sales closed; otherwise it runs the expiry routine to release overdue holds and possibly promote others.

I'm deciding to call the expiry routine first and only lock the single ticket type afterwards, because locking that one row before expiry would risk a deadlock with other transactions that lock the event's ticket types in id order.

I'm settling the join order: expiry runs first only when overdue holds exist, since it locks every ticket type of the event in id order, and then I re-lock this one ticket type. Taking just that single row afterwards can't deadlock with a transaction that holds lower ids. I'm also checking the already-on-waitlist case before the sold-out check, since a repeat join should return already_on_waitlist either way.

I'm deciding on the leave path: it should lock the ticket type in shared mode to confirm it belongs to the event, then delete the waitlist entry, and return not-found if nothing matched. I'm also asking whether leaving should require the event to still be published.

I'm checking whether leave needs a share lock at all: if promotion deletes an entry that a concurrent leave already removed, it would find nothing and stop early even though others are still waiting. The share lock looks like it should prevent that, but I still need to confirm the lock ordering doesn't let leave take the share lock first.

I'm checking who else touches the waitlist entries: joins do their work under the ticket-type lock, so that's the part I still need to confirm.

I'm putting the /me position lookup together as a count of entries at or before the user's line number within the same ticket type, scoped to the event. Next I'm checking where the public event routes live, since the orders endpoint is in the middle of being located.

I'll add a routes/waitlist.ts, following the patterns in routes/orders.ts and app.ts, using requireAuth and parseId. The join takes no body, so there's nothing to validate there. Next I'm reading the orders routes, app setup, and test helpers so I can write the integration tests against an existing case like orders-cancel.

</details>

**Tool call: `shell`**

```sh
cat src/app.ts src/routes/orders.ts | head -200; ls src/lib/http; 
```

<details><summary>Tool result</summary>

```
import type { Context } from "hono";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ErrorCode } from "./lib/http/errors.ts";
import { ApiError, ERROR_STATUS, errorBody } from "./lib/http/errors.ts";
import { requireAuth } from "./lib/http/require-auth.ts";
import { requireMember } from "./lib/http/require-member.ts";
import { authRoutes } from "./routes/auth.ts";
import { orgEventRoutes } from "./routes/events.ts";
import { healthRoutes } from "./routes/health.ts";
import { orderRoutes } from "./routes/orders.ts";
import { orgOrderRoutes } from "./routes/org-orders.ts";
import { orgRoutes } from "./routes/orgs.ts";
import { publicEventRoutes } from "./routes/public-events.ts";
import { refundRoutes } from "./routes/refunds.ts";
import { ticketTypeRoutes } from "./routes/ticket-types.ts";
import { webhookRoutes } from "./routes/webhooks.ts";

type DriverError = Error & { code?: unknown };

/** Postgres data exceptions (SQLSTATE class 22: bad uuid text, out of range, too long). */
function isPostgresDataException(error: DriverError): boolean {
  return (
    error.name === "PostgresError" && typeof error.code === "string" && error.code.startsWith("22")
  );
}

/** The spec's code for a client error Hono raises itself. Any other 4xx becomes 400. */
function codeForHonoStatus(status: number): ErrorCode {
  switch (status) {
    case 401:
      return "unauthenticated";
    case 403:
      return "forbidden";
    case 404:
      return "not_found";
    case 413:
      return "payload_too_large";
    case 429:
      return "rate_limited";
    default:
      return "validation_error";
  }
}

function logError(c: Context, msg: string, error: DriverError): void {
  // Log only the error's kind: free-form messages can carry user data or secrets.
  console.error(
    JSON.stringify({
      level: "error",
      msg,
      method: c.req.method,
      path: c.req.routePath,
      error: error instanceof Error ? error.name : typeof error,
      code: typeof error.code === "string" ? error.code : undefined,
    }),
  );
}

/** Builds the HTTP app. Every non-2xx response uses the spec's error body. */
export function createApp(): Hono {
  const app = new Hono();

  app.route("/api", healthRoutes);
  app.route("/api", authRoutes);
  // Everything under /api/orgs needs a token, and everything inside one org needs
  // membership (404 otherwise), whichever route file defines it. In Hono `/x/*` also
  // matches `/x`, so these cover the bare paths too.
  app.use("/api/orgs/*", requireAuth);
  app.use("/api/orgs/:orgId/*", requireMember);
  app.route("/api", orgRoutes);
  app.route("/api", orgEventRoutes);
  app.route("/api", ticketTypeRoutes);
  app.route("/api", orgOrderRoutes);
  app.route("/api", refundRoutes);
  app.route("/api", publicEventRoutes);
  app.route("/api", orderRoutes);
  app.route("/api", webhookRoutes);

  app.notFound((c) => c.json(errorBody("not_found", "Route not found."), 404));

  app.onError((
… [4689 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cat src/test/http.ts src/test/events.ts src/test/orders.ts src/test/webhooks.ts src/test/row-lock.ts; sed -n 1,80p src/orders-cancel.integration.test.ts; cat docker-compose.yml vitest.integration.config.ts
```

<details><summary>Tool result</summary>

```
/** Base URL of the stack under test, the same seam the hidden suite uses. */
export const baseUrl = (process.env.GATEHOUSE_URL ?? "http://localhost:8080").replace(/\/$/, "");

/** `text` is the raw body, for byte-level comparisons. */
export type ApiResponse = { status: number; headers: Headers; body: unknown; text: string };

/** Calls the API and returns the status, headers and parsed JSON body (or raw text). */
export async function api(path: string, init: RequestInit = {}): Promise<ApiResponse> {
  const response = await fetch(`${baseUrl}${path}`, init);
  const text = await response.text();
  let body: unknown = text;
  try {
    body = text === "" ? null : JSON.parse(text);
  } catch {
    // Not JSON: keep the raw text.
  }
  return { status: response.status, headers: response.headers, body, text };
}
import { z } from "zod";
import { jsonRequest } from "./auth.ts";
import { api } from "./http.ts";

export const validEvent = {
  title: "Launch Party",
  description: "Drinks and demos.",
  timezone: "America/Toronto",
  starts_at_local: "2027-06-01T19:00",
  ends_at_local: "2027-06-01T23:00",
};

export const createEvent = (orgId: string, token: string, body: unknown) =>
  api(`/api/orgs/${orgId}/events`, jsonRequest("POST", body, token));

export const updateEvent = (orgId: string, eventId: string, token: string, body: unknown) =>
  api(`/api/orgs/${orgId}/events/${eventId}`, jsonRequest("PATCH", body, token));

const eventBody = z.object({ event: z.object({ id: z.string() }) });

/** Creates an event (valid by default) and returns its id. */
export async function createdEventId(orgId: string, token: string, overrides: object = {}) {
  const response = await createEvent(orgId, token, { ...validEvent, ...overrides });
  if (response.status !== 201) throw new Error(`create event failed: ${response.status}`);
  return eventBody.parse(response.body).event.id;
}

export const validTicketType = { name: "General", price_cents: 2500, quantity: 100 };

export const createTicketType = (orgId: string, eventId: string, token: string, body: unknown) =>
  api(`/api/orgs/${orgId}/events/${eventId}/ticket-types`, jsonRequest("POST", body, token));

export const updateTicketType = (
  orgId: string,
  eventId: string,
  ticketTypeId: string,
  token: string,
  body: unknown,
) =>
  api(
    `/api/orgs/${orgId}/events/${eventId}/ticket-types/${ticketTypeId}`,
    jsonRequest("PATCH", body, token),
  );

const ticketTypeBody = z.object({ ticket_type: z.object({ id: z.string() }) });

/** Creates a ticket type (valid by default) and returns its id. */
export async function createdTicketTypeId(
  orgId: string,
  eventId: string,
  token: string,
  overrides: object = {},
) {
  const response = await createTicketType(orgId, eventId, token, {
    ...validTicketType,
    ...overrides,
  });
  if (response.status !== 201) throw new Error(`create ticket type failed: ${response.status}`);
  return ticketTypeBody.parse(response.body).ticket_type.id;
}

export const
… [14096 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I'm checking how the expiry tests handle the short hold, looking at the orders-expiry test header and how the webhook-delivery test uses the receiver. The database user is the gatehouse superuser, so creating the pgcrypto extension should be fine.

</details>

**Tool call: `shell`**

```sh
sed -n 1,60p src/orders-expiry.integration.test.ts; sed -n 1,80p src/webhook-delivery.integration.test.ts; cat src/test/receiver.ts | head -60; env | grep -i -E "gatehouse|hold|webhook"
```

<details><summary>Tool result</summary>

```
import { describe, expect, it } from "vitest";
import { registeredUser } from "./test/auth.ts";
import { updateTicketType } from "./test/events.ts";
import { api } from "./test/http.ts";
import {
  cancelOrder,
  createdOrderId,
  createOrder,
  getOrder,
  GOOD_CARD,
  oneLine,
  onSale,
  orderBody,
  pair,
  payOrder,
  remainingOf,
} from "./test/orders.ts";
import { authed } from "./test/orgs.ts";
import { holdOrderRowLock } from "./test/row-lock.ts";

// Needs a stack started with a short hold, e.g.
// `ORDER_HOLD_SECONDS=2 bun run start` and the same variable for the test run.
const holdSeconds = Number(process.env.ORDER_HOLD_SECONDS ?? 600);

describe.runIf(holdSeconds <= 5)("expiry before claims", () => {
  it("releases an overdue hold to the next buyer", async () => {
    const { eventId, ticketTypeIds, buyer } = await onSale({ quantity: 2 }, { quantity: 5 });
    const [scarce, other] = pair(ticketTypeIds);
    const first = await createOrder(eventId, buyer.token, {
      items: [
        { ticket_type_id: scarce, quantity: 2 },
        { ticket_type_id: other, quantity: 1 },
      ],
    });
    expect(first.status).toBe(201);
    const next = await registeredUser("Next");
    const line = { items: [{ ticket_type_id: scarce, quantity: 2 }] };
    expect((await createOrder(eventId, next.token, line)).status).toBe(409);

    await Bun.sleep((holdSeconds + 1) * 1000);

    const retried = await createOrder(eventId, next.token, line);
    expect(retried.status).toBe(201);
    expect(orderBody.parse(retried.body).order.status).toBe("pending");
    // The whole overdue order was released, including the type nobody claimed.
    expect(await remainingOf(eventId, other)).toBe(5);
  });

  it("doesn't count overdue holds when quantity is lowered", async () => {
    const { owner, orgId, eventId, ticketTypeId, buyer } = await onSale({ quantity: 10 });
    expect((await createOrder(eventId, buyer.token, oneLine(ticketTypeId, 8))).status).toBe(201);

    await Bun.sleep((holdSeconds + 1) * 1000);

    const response = await updateTicketType(orgId, eventId, ticketTypeId, owner.token, {
      quantity: 5,
    });
    expect(response.status).toBe(200);
  });

import { afterEach, describe, expect, it } from "vitest";
import {
  createdOrderId,
  createOrder,
  GOOD_CARD,
  oneLine,
  onSale,
  payOrder,
} from "./test/orders.ts";
import { orgWithOwner } from "./test/orgs.ts";
import { canDeliver, expectedSignature, retryBaseSeconds, startReceiver } from "./test/receiver.ts";
import { createWebhook, listDeliveries, webhookBody } from "./test/webhooks.ts";

type Attempt = { delivery_id: string; type: string; attempt: number; status_code: number | null };

const receivers: ReturnType<typeof startReceiver>[] = [];
function receiver(...args: Parameters<typeof startReceiver>) {
  const started = startReceiver(...args);
  receivers.push(started);
  return started;
}
afterEach(async () => {
  await Promise.all(receivers.splice(0).map((r) => r.stop()));
});

a
… [4464 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I'm setting up the stack with a two-second order hold, the allowed webhook host, and a half-second retry base. That hold is much shorter than the 600 seconds many existing tests seem to assume, so I'm checking which tests depend on the longer value, since the expiry tests only run when the hold is five seconds or less.

I'll run my tests with the short hold, and do a full suite pass on the default settings at the end. Since this is test-first, I'm going to write the integration test file src/waitlist.integration.test.ts now, and start the stack in the background while I do it, because the build takes a while.

</details>

**Tool call: `shell`**

```sh
ORDER_HOLD_SECONDS=2 WEBHOOK_ALLOWED_HOSTS=host.docker.internal WEBHOOK_RETRY_BASE_SECONDS=0.5 bun run start 2>&1 | tail -3
```
```json
{
  "timeout": 300000
}
```

<details><summary>Tool result</summary>

```
Container gh-12-waitlist-db-1 Healthy 
 Container gh-12-waitlist-secrets-1 Exited 
 Container gh-12-waitlist-api-1 Healthy
```

</details>

<details><summary>Thinking</summary>

I'm writing the tests now, using the waitlist helpers for joining, leaving, and checking position. The first group covers join validation: missing token, unknown or draft events, ticket types from another event, and a sold-out check, plus a started event that should return sales_closed.

Still writing the test cases, now covering promotion on cancel, refund, and quantity raise, plus free ticket types and the sales window.

Now I'm working through the remaining test cases: promotion when a buyer's order is promoted from the waitlist, ignoring other orders and the sales window, then expiry of held orders, and finally a concurrency test checking that the inventory stays consistent.

I'm adding a few more test cases: a concurrent join from the same user should produce exactly one success, then a webhook test for the promotion event, and finally a case where the event has already started so promotion should stop.

I'm checking the helper files next, looking for the registration, org setup, auth, and refund utilities I'll need for these tests.

</details>

**Tool call: `shell`**

```sh
cat src/test/refunds.ts src/test/auth.ts src/test/orgs.ts | grep -n "export" 
```

<details><summary>Tool result</summary>

```
7:export const refund = (
24:export const refundBody = z.object({
36:export const ledger = (orgId: string, token: string, query = "") =>
39:export const ledgerBody = z.object({
59:export async function paidOrder(eventId: string, token: string, body: unknown) {
70:export async function paidSale(ticketType: object = {}, quantity = 3) {
79:export const idsOf = (tickets: readonly { id: string }[]) => tickets.map((t) => t.id);
84:export const TEST_PASSWORD = "correct horse battery";
86:export const uniqueEmail = () => `user-${randomUUID()}@example.com`;
88:export const jsonRequest = (method: string, body: unknown, token?: string): RequestInit => ({
97:export const login = (email: string, password: string) =>
103:export function tokenOf(body: unknown): string {
108:export async function registeredUser(name = "Ada") {
124:export const uniqueSlug = () => `org-${randomUUID().slice(0, 8)}`;
126:export const authed = (token: [redacted] RequestInit => ({
130:export const createOrg = (token: string, body: unknown) =>
136:export async function orgWithOwner() {
143:export const addMember = (orgId: string, token: string, body: unknown) =>
146:export const changeRole = (orgId: string, userId: string, token: string, body: unknown) =>
149:export const removeMember = (orgId: string, userId: string, token: string) =>
153:export async function orgWithMember(role: "owner" | "staff") {
```

</details>

**Tool call: `shell`**

```sh
sed -n 1,80p src/test/refunds.ts; sed -n 100,125p src/test/auth.ts; grep -rn "me/orders\|me/tickets" src/test | head
```

<details><summary>Tool result</summary>

```
import { z } from "zod";
import { api } from "./http.ts";
import { createOrder, GOOD_CARD, newKey, onSale, orderBody, payOrder } from "./orders.ts";
import { authed } from "./orgs.ts";

/** POST /orgs/{orgId}/orders/{orderId}/refunds. Pass `key: null` to leave the header out. */
export const refund = (
  orgId: string,
  orderId: string,
  token: string | null,
  body: unknown,
  key: string | null = newKey(),
) =>
  api(`/api/orgs/${orgId}/orders/${orderId}/refunds`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(key !== null ? { "idempotency-key": key } : {}),
    },
    body: JSON.stringify(body),
  });

export const refundBody = z.object({
  refund: z.object({
    id: z.string(),
    order_id: z.string(),
    amount_cents: z.number(),
    ticket_ids: z.array(z.string()),
    created_at: z.string(),
  }),
  order: orderBody.shape.order,
});

/** GET /orgs/{orgId}/ledger with an optional query string. */
export const ledger = (orgId: string, token: string, query = "") =>
  api(`/api/orgs/${orgId}/ledger${query}`, authed(token));

export const ledgerBody = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      org_id: z.string(),
      order_id: z.string(),
      type: z.enum(["payment", "refund"]),
      amount_cents: z.number(),
      created_at: z.string(),
    }),
  ),
  next_cursor: z.string().nullable(),
  summary: z.object({
    gross_cents: z.number(),
    refunded_cents: z.number(),
    net_cents: z.number(),
  }),
});

/** Creates and pays an order with the given body; returns the paid `{order, tickets}`. */
export async function paidOrder(eventId: string, token: string, body: unknown) {
  const created = await createOrder(eventId, token, body);
  if (created.status !== 201) throw new Error(`create order failed: ${created.status}`);
  const { order } = orderBody.parse(created.body);
  if (order.status === "paid") return orderBody.parse(created.body);
  const paid = await payOrder(order.id, token, { card_number: GOOD_CARD });
  if (paid.status !== 200) throw new Error(`pay failed: ${paid.status}`);
  return orderBody.parse(paid.body);
}

/** A sale (see `onSale`) plus one paid order of `quantity` units of its first ticket type. */
export async function paidSale(ticketType: object = {}, quantity = 3) {
  const sale = await onSale({ price_cents: 1000, quantity: 10, ...ticketType });
  const paid = await paidOrder(sale.eventId, sale.buyer.token, {
    items: [{ ticket_type_id: sale.ticketTypeId, quantity }],
  });
  return { ...sale, order: paid.order, tickets: paid.tickets };
}

/** The ids of tickets, for a refund body. */
export const idsOf = (tickets: readonly { id: string }[]) => tickets.map((t) => t.id);
```

</details>

<details><summary>Thinking</summary>

I'm checking what registeredUser returns, which looks like a token, email, and id. The sed output for lines 108-120 came back empty, so I'll open auth.ts directly.

</details>

**Tool call: `shell`**

```sh
cat src/test/auth.ts
```

<details><summary>Tool result</summary>

```
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { api } from "./http.ts";

export const TEST_PASSWORD = "correct horse battery";

export const uniqueEmail = () => `user-${randomUUID()}@example.com`;

export const jsonRequest = (method: string, body: unknown, token?: string): RequestInit => ({
  method,
  headers: {
    "content-type": "application/json",
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  },
  body: JSON.stringify(body),
});

export const login = (email: string, password: string) =>
  api("/api/auth/login", jsonRequest("POST", { email, password }));

const authBody = z.object({ user: z.object({ id: z.string() }), token: [redacted] });

/** The token from a register or login response body. */
export function tokenOf(body: unknown): string {
  return authBody.parse(body).token;
}

/** Registers a fresh user and returns their email, id and token. */
export async function registeredUser(name = "Ada") {
  const email = uniqueEmail();
  const response = await api(
    "/api/auth/register",
    jsonRequest("POST", { email, password: [redacted], name }),
  );
  if (response.status !== 201) throw new Error(`register failed: ${response.status}`);
  const body = authBody.parse(response.body);
  return { email, id: body.user.id, token: [redacted] };
}
```

</details>

### 🤖 Assistant · 19:53:04Z

Now the test helpers and the integration tests.

**Tool call: `write`**

```json
{
  "path": "/Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist/src/test/waitlist.ts",
  "content": "import { z } from \"zod\";\nimport { registeredUser } from \"./auth.ts\";\nimport { api } from \"./http.ts\";\nimport { orderBody } from \"./orders.ts\";\nimport { authed } from \"./orgs.ts\";\n\nconst waitlistPath = (eventId: string, ticketTypeId: string) =>\n  `/api/events/${eventId}/ticket-types/${ticketTypeId}/waitlist`;\n\nconst auth = (token: string | null): RequestInit => (token ? authed(token) : {});\n\n/** POST /events/{eventId}/ticket-types/{ttId}/waitlist. */\nexport const joinWaitlist = (eventId: string, ticketTypeId: string, token: string | null) =>\n  api(waitlistPath(eventId, ticketTypeId), { method: \"POST\", ...auth(token) });\n\n/** DELETE /events/{eventId}/ticket-types/{ttId}/waitlist. */\nexport const leaveWaitlist = (eventId: string, ticketTypeId: string, token: string | null) =>\n  api(waitlistPath(eventId, ticketTypeId), { method: \"DELETE\", ...auth(token) });\n\n/** GET /events/{eventId}/ticket-types/{ttId}/waitlist/me. */\nexport const waitlistPosition = (eventId: string, ticketTypeId: string, token: string | null) =>\n  api(`${waitlistPath(eventId, ticketTypeId)}/me`, auth(token));\n\nexport const positionBody = z.object({ position: z.number() });\n\n/** The caller's position, or null when they aren't on the Waitlist (404). */\nexport async function positionOf(\n  eventId: string,\n  ticketTypeId: string,\n  token: string,\n): Promise<number | null> {\n  const response = await waitlistPosition(eventId, ticketTypeId, token);\n  if (response.status === 404) return null;\n  if (response.status !== 200) throw new Error(`position failed: ${response.status}`);\n  return positionBody.parse(response.body).position;\n}\n\n/** Registers `count` users who join the Waitlist one after another, in order. */\nexport async function waitingUsers(eventId: string, ticketTypeId: string, count: number) {\n  const users = [];\n  for (let i = 0; i < count; i++) {\n    const user = await registeredUser(`Waiting ${i + 1}`);\n    const joined = await joinWaitlist(eventId, ticketTypeId, user.token);\n    if (joined.status !== 201) throw new Error(`join failed: ${joined.status}`);\n    users.push(user);\n  }\n  return users;\n}\n\nconst ordersPage = z.object({ items: z.array(orderBody.shape.order) });\n\n/** The caller's orders, oldest first (one page). */\nexport async function myOrders(token: string) {\n  const response = await api(\"/api/me/orders\", authed(token));\n  if (response.status !== 200) throw new Error(`my orders failed: ${response.status}`);\n  return ordersPage.parse(response.body).items;\n}\n\nconst ticketsPage = z.object({ items: z.array(orderBody.shape.tickets.element) });\n\n/** The tickets the caller holds, oldest first (one page). */\nexport async function myTickets(token: string) {\n  const response = await api(\"/api/me/tickets\", authed(token));\n  if (response.status !== 200) throw new Error(`my tickets failed: ${response.status}`);\n  return ticketsPage.parse(response.body).items;\n}\n"
}
```

<details><summary>Tool result</summary>

```
Created file successfully: src/test/waitlist.ts
```

</details>

<details><summary>Thinking</summary>

Now I'm moving on to the tests, where an upcoming event needs a created event ID with its timezone set to UTC and a local start time.

</details>

**Tool call: `write`**

```json
{
  "path": "/Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist/src/waitlist.integration.test.ts",
  "content": "import { randomUUID } from \"node:crypto\";\nimport { describe, expect, it } from \"vitest\";\nimport { registeredUser } from \"./test/auth.ts\";\nimport {\n  createdEventId,\n  createdTicketTypeId,\n  eventAction,\n  updateTicketType,\n} from \"./test/events.ts\";\nimport {\n  cancelOrder,\n  createdOrderId,\n  createOrder,\n  GOOD_CARD,\n  oneLine,\n  onSale,\n  pair,\n  payOrder,\n  remainingOf,\n} from \"./test/orders.ts\";\nimport { orgWithOwner } from \"./test/orgs.ts\";\nimport { idsOf, paidOrder, refund } from \"./test/refunds.ts\";\nimport {\n  joinWaitlist,\n  leaveWaitlist,\n  myOrders,\n  myTickets,\n  positionOf,\n  waitingUsers,\n  waitlistPosition,\n} from \"./test/waitlist.ts\";\n\n/** A sale of `quantity` units, all held by one pending order of the buyer. */\nasync function soldOut(ticketType: object = {}, quantity = 1) {\n  const sale = await onSale({ quantity, ...ticketType });\n  const heldOrderId = await createdOrderId(\n    sale.eventId,\n    sale.buyer.token,\n    oneLine(sale.ticketTypeId, quantity),\n  );\n  return { ...sale, heldOrderId };\n}\n\n/** Local `YYYY-MM-DDTHH:mm:ss` in UTC, `seconds` from now. */\nconst utcLocalIn = (seconds: number) =>\n  new Date(Date.now() + seconds * 1000).toISOString().slice(0, 19);\n\ndescribe(\"joining the waitlist\", () => {\n  it(\"lines people up first come, first served\", async () => {\n    const { eventId, ticketTypeId } = await soldOut();\n    const [first, second] = [await registeredUser(\"First\"), await registeredUser(\"Second\")];\n\n    const joined = await joinWaitlist(eventId, ticketTypeId, first.token);\n    expect(joined.status).toBe(201);\n    expect(joined.body).toEqual({ position: 1 });\n    expect((await joinWaitlist(eventId, ticketTypeId, second.token)).body).toEqual({\n      position: 2,\n    });\n\n    const me = await waitlistPosition(eventId, ticketTypeId, second.token);\n    expect(me.status).toBe(200);\n    expect(me.body).toEqual({ position: 2 });\n  });\n\n  it(\"is 409 already_on_waitlist the second time\", async () => {\n    const { eventId, ticketTypeId } = await soldOut();\n    const user = await registeredUser();\n    expect((await joinWaitlist(eventId, ticketTypeId, user.token)).status).toBe(201);\n\n    const again = await joinWaitlist(eventId, ticketTypeId, user.token);\n    expect(again.status).toBe(409);\n    expect(again.body).toMatchObject({ error: { code: \"already_on_waitlist\" } });\n    expect(await positionOf(eventId, ticketTypeId, user.token)).toBe(1);\n  });\n\n  it(\"is 409 not_sold_out while units remain\", async () => {\n    const { eventId, ticketTypeId, buyer } = await onSale({ quantity: 2 });\n    expect((await createOrder(eventId, buyer.token, oneLine(ticketTypeId))).status).toBe(201);\n\n    const response = await joinWaitlist(eventId, ticketTypeId, buyer.token);\n    expect(response.status).toBe(409);\n    expect(response.body).toMatchObject({ error: { code: \"not_sold_out\" } });\n  });\n\n  it(\"is 404 unless the event is published and owns the ticket type\", async () => {\n    const { owner, orgId } = await orgWithOwner();\n    const draftId = await createdEventId(orgId, owner.token);\n    const draftType = await createdTicketTypeId(orgId, draftId, owner.token, { quantity: 1 });\n    const sale = await soldOut();\n    const user = await registeredUser();\n\n    for (const [eventId, ticketTypeId] of [\n      [draftId, draftType],\n      [sale.eventId, draftType],\n      [randomUUID(), sale.ticketTypeId],\n      [sale.eventId, randomUUID()],\n      [\"not-a-uuid\", sale.ticketTypeId],\n      [sale.eventId, \"not-a-uuid\"],\n    ] as const) {\n      const response = await joinWaitlist(eventId, ticketTypeId, user.token);\n      expect(response.status).toBe(404);\n      expect(response.body).toMatchObject({ error: { code: \"not_found\" } });\n    }\n  });\n\n  it(\"is 409 sales_closed once
… [15639 more characters truncated]
```

<details><summary>Tool result</summary>

```
Created file successfully: src/waitlist.integration.test.ts
```

</details>

> _Context compacted._

<details><summary>Thinking</summary>

I'm reviewing the test file I wrote, which has a few problems: `onSaleOrg` isn't defined, there's a `void pair` line, and the raceSetup naming looks off. Next I'll check what shape the onSale helper returns by looking at `src/test/orders.ts`.

</details>

**Tool call: `shell`**

```sh
grep -n "export" src/test/orders.ts src/test/events.ts; sed -n '/export async function onSale/,/^}/p' src/test/orders.ts; git status --short; git log --oneline -3
```

<details><summary>Tool result</summary>

```
src/test/orders.ts:8:export type OrderLine = { ticket_type_id: string; quantity: number };
src/test/orders.ts:11:export const oneLine = (ticketTypeId: string, quantity = 1) => ({
src/test/orders.ts:16:export const newKey = () => `key-${randomUUID()}`;
src/test/orders.ts:19:export const createOrder = (
src/test/orders.ts:35:export const orderBody = z.object({
src/test/orders.ts:69:export async function remainingOf(eventId: string, ticketTypeId: string): Promise<number> {
src/test/orders.ts:82:export async function onSale(...ticketTypes: object[]) {
src/test/orders.ts:98:export function pair(ids: readonly string[]): [string, string] {
src/test/orders.ts:104:export const GOOD_CARD = "4242424242424242";
src/test/orders.ts:105:export const DECLINED_CARD = "4000000000000002";
src/test/orders.ts:108:export const payOrder = (orderId: string, token: string | null, body: unknown) =>
src/test/orders.ts:119:export async function createdOrderId(eventId: string, token: string, body: unknown) {
src/test/orders.ts:126:export const getOrder = (orderId: string, token: string | null) =>
src/test/orders.ts:130:export const cancelOrder = (orderId: string, token: string | null) =>
src/test/events.ts:5:export const validEvent = {
src/test/events.ts:13:export const createEvent = (orgId: string, token: string, body: unknown) =>
src/test/events.ts:16:export const updateEvent = (orgId: string, eventId: string, token: string, body: unknown) =>
src/test/events.ts:22:export async function createdEventId(orgId: string, token: string, overrides: object = {}) {
src/test/events.ts:28:export const validTicketType = { name: "General", price_cents: 2500, quantity: 100 };
src/test/events.ts:30:export const createTicketType = (orgId: string, eventId: string, token: string, body: unknown) =>
src/test/events.ts:33:export const updateTicketType = (
src/test/events.ts:48:export async function createdTicketTypeId(
src/test/events.ts:62:export const eventAction = (
src/test/events.ts:74:export async function publishedEvent(orgId: string, token: string) {
export async function onSale(...ticketTypes: object[]) {
  const { owner, orgId } = await orgWithOwner();
  const eventId = await createdEventId(orgId, owner.token);
  const ticketTypeIds: string[] = [];
  for (const overrides of ticketTypes.length > 0 ? ticketTypes : [{}]) {
    ticketTypeIds.push(await createdTicketTypeId(orgId, eventId, owner.token, overrides));
  }
  const published = await eventAction(orgId, eventId, "publish", owner.token);
  if (published.status !== 200) throw new Error(`publish failed: ${published.status}`);
  const buyer = await registeredUser("Buyer");
  const [ticketTypeId] = ticketTypeIds;
  if (!ticketTypeId) throw new Error("no ticket type");
  return { owner, orgId, eventId, ticketTypeId, ticketTypeIds, buyer };
}
?? src/test/waitlist.ts
?? src/waitlist.integration.test.ts
768000b Merge remote-tracking branch 'origin/09-expiry-cancel' into 12-waitlist
95426a9 Check refund ticket ids before the order's state; 
… [93 more characters truncated]
```

</details>

### 🤖 Assistant · 19:54:17Z

Let me fix the test file's loose ends (`onSaleOrg`, `raceSetup`, `void pair`).

**Tool call: `shell`**

```sh
python3 - <<'EOF'
p='src/waitlist.integration.test.ts'
s=open(p).read()
s=s.replace('''    const { eventId, ticketTypeId, buyer } = await onSale({ price_cents: 0, quantity: 1 });
    const paid = await paidOrder(eventId, buyer.token, oneLine(ticketTypeId));
    const [first] = await waitingUsers(eventId, ticketTypeId, 1);
    if (!first) throw new Error("expected a user");
    const sale = await onSaleOrg(eventId);

    expect(
      (await refund(sale.orgId, paid.order.id, sale.ownerToken, { ticket_ids: idsOf(paid.tickets) }))
        .status,
    ).toBe(201);
''','''    const { owner, orgId, eventId, ticketTypeId, buyer } = await onSale({
      price_cents: 0,
      quantity: 1,
    });
    const paid = await paidOrder(eventId, buyer.token, oneLine(ticketTypeId));
    const [first] = await waitingUsers(eventId, ticketTypeId, 1);
    if (!first) throw new Error("expected a user");

    const refunded = await refund(orgId, paid.order.id, owner.token, {
      ticket_ids: idsOf(paid.tickets),
    });
    expect(refunded.status).toBe(201);
''')
s=s.replace('''    const quantity = 6;
    const { eventIds, ticketTypeIds, holders, orders } = await raceSetup(quantity);
    const waiting = await waitingUsers(eventIds, ticketTypeIds, quantity + 4);

    await Promise.all(orders.map((orderId, i) => cancelOrder(orderId, holders[i]?.token ?? "")));

    const counts = await Promise.all(waiting.map(async (u) => (await myOrders(u.token)).length));
    expect(counts).toEqual([...Array(quantity).fill(1), 0, 0, 0, 0]);
    expect(await remainingOf(eventIds, ticketTypeIds)).toBe(0);
  });
});
''','''    const quantity = 6;
    const { eventId, ticketTypeId } = await onSale({ quantity });
    const holders = await Promise.all(Array.from({ length: quantity }, () => registeredUser()));
    const orders: string[] = [];
    for (const holder of holders) {
      orders.push(await createdOrderId(eventId, holder.token, oneLine(ticketTypeId)));
    }
    const waiting = await waitingUsers(eventId, ticketTypeId, quantity + 4);

    await Promise.all(orders.map((orderId, i) => cancelOrder(orderId, holders[i]?.token ?? "")));

    const counts = await Promise.all(waiting.map(async (u) => (await myOrders(u.token)).length));
    expect(counts).toEqual([...Array<number>(quantity).fill(1), 0, 0, 0, 0]);
    expect(await remainingOf(eventId, ticketTypeId)).toBe(0);
  });
});
''')
i=s.index('/** Six holders')
s=s[:i].rstrip()+"\n"
s=s.replace("  pair,\n","")
open(p,'w').write(s)
EOF
grep -n "onSaleOrg\|raceSetup\|pair" src/waitlist.integration.test.ts
```

<details><summary>Tool result</summary>

```
(no output)
Exit code: 1
```

</details>

<details><summary>Thinking</summary>

I'm moving on to the schema and the functions so I can work out the implementation, starting with the orders.sql function and the schema files.

</details>

### 🤖 Assistant · 19:54:26Z

Now the implementation. Let me read the schema and SQL functions I need to hook into.

**Tool call: `shell`**

```sh
ls db/schema db/schema/functions; cat db/schema/functions/orders.sql db/schema/05-ticket-types.sql db/schema/06-orders.sql db/schema/07-tickets.sql
```

<details><summary>Tool result</summary>

```
db/schema:
00-app-secrets.sql
01-users.sql
02-auth.sql
03-orgs.sql
04-events.sql
05-ticket-types.sql
06-orders.sql
07-tickets.sql
08-idempotency-keys.sql
09-ledger.sql
10-webhooks.sql
functions

db/schema/functions:
orders.sql
webhooks.sql
-- Expires an Event's overdue pending orders and releases their Holds (ADR 0001).
--
-- Lock order: every path that changes several ticket types locks them in ascending id
-- order. This function locks ALL of the event's ticket types that way first, because an
-- overdue order can hold types the caller isn't claiming. Callers that go on to claim
-- (order creation) therefore already hold every row they will update, so nothing can
-- deadlock. Orders are taken with SKIP LOCKED: one being paid or cancelled right now is
-- left to that transaction (paying an overdue order fails anyway, and the next call
-- expires it). Waiting instead could deadlock with a payment, which locks the order
-- before its ticket types.
CREATE OR REPLACE FUNCTION expire_overdue_orders(p_event_id uuid) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  expired_count integer;
BEGIN
  PERFORM 1 FROM ticket_types WHERE event_id = p_event_id ORDER BY id FOR UPDATE;

  WITH expired AS (
    UPDATE orders SET status = 'expired', updated_at = now()
    WHERE id IN (
      SELECT id FROM orders
      WHERE event_id = p_event_id AND status = 'pending' AND expires_at <= now()
      FOR UPDATE SKIP LOCKED)
    AND status = 'pending'
    RETURNING id
  ), released AS (
    SELECT i.ticket_type_id, sum(i.quantity)::integer AS units
    FROM order_items i JOIN expired e ON e.id = i.order_id
    GROUP BY i.ticket_type_id
  ), counted AS (
    UPDATE ticket_types t SET held = t.held - r.units, updated_at = now()
    FROM released r WHERE t.id = r.ticket_type_id
    RETURNING t.id
  )
  SELECT count(*) INTO expired_count FROM expired;

  RETURN expired_count;
END;
$$;
-- Ticket Types. `sold` and `held` are the inventory counters (ADR 0001): every claim is a
-- conditional UPDATE, and the CHECK makes overselling impossible whatever the app does.
CREATE TABLE IF NOT EXISTS ticket_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  name text NOT NULL,
  price_cents integer NOT NULL CHECK (price_cents BETWEEN 0 AND 100000000),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 1000000),
  max_per_order integer NOT NULL DEFAULT 10 CHECK (max_per_order BETWEEN 1 AND 1000),
  sales_start timestamptz,
  sales_end timestamptz,
  sold integer NOT NULL DEFAULT 0 CHECK (sold >= 0),
  held integer NOT NULL DEFAULT 0 CHECK (held >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ticket_types_inventory CHECK (sold + held <= quantity),
  CONSTRAINT ticket_types_sales_window CHECK (sales_end > sales_start)
);

CREATE INDEX IF NOT EXISTS ticket_types_event_idx ON ticket_types (event_id, created_at, id);
-- Orders. A pending orde
… [2923 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cat src/db/migrate.ts 2>/dev/null | head -60; ls src/db; cat db/schema/functions/webhooks.sql; cat src/lib/orders/cancel-order.ts
```

<details><summary>Tool result</summary>

```
import { readFileSync } from "node:fs";
import type { Sql } from "./client.ts";
import { listSchemaFiles } from "./schema-files.ts";

const MIGRATION_LOCK = 7_355_608;

/**
 * Applies the declarative schema in `schemaDir` in one transaction. Every file must be
 * idempotent (`IF NOT EXISTS`, `CREATE OR REPLACE`), because all of them run on every boot.
 */
export async function applySchema(sql: Sql, schemaDir: string): Promise<void> {
  const files = listSchemaFiles(schemaDir);
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(${MIGRATION_LOCK})`;
    for (const file of files) {
      await tx.unsafe(readFileSync(file, "utf8"));
    }
  });
}

/** Waits until Postgres accepts queries, for up to `timeoutMs`. */
export async function waitForDatabase(sql: Sql, timeoutMs = 45_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      await sql`SELECT 1`;
      return;
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await Bun.sleep(500);
    }
  }
}
app-secrets.ts
client.ts
migrate.ts
pagination.ts
schema-files.test.ts
schema-files.ts
-- Whether a Webhook receives an occurrence of `p_type` for Event `p_event_id` (null for
-- an occurrence with no Event). This is the one place that chooses webhooks for a
-- Delivery (ADR 0002, ADR 0003):
--
-- - An Org Webhook receives every occurrence it subscribes to.
-- - A Lead Webhook receives only occurrences for an Event its creator leads right now, so
--   a null Event matches none. Until Teams land (#25) nobody leads an Event, so no Lead
--   Webhook matches; the Teams merge replaces `false` below with
--   `p_event_id = ANY(<events in led_team_ids(w.org_id, w.created_by)>)`.
CREATE OR REPLACE FUNCTION webhook_receives(w webhooks, p_type text, p_event_id uuid)
RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT p_type = ANY(w.events)
    AND (w.kind = 'org' OR (w.kind = 'lead' AND p_event_id IS NOT NULL AND false));
$$;

-- Queues one Delivery per subscribed Webhook of the org for one occurrence. Call it inside
-- the transaction of the action that caused it (payment, refund, check-in, promotion,
-- cancellation), so the Delivery exists if and only if the action commits. `p_data` is the
-- body's `data` (never ticket codes). Every Delivery of the occurrence carries one `id`
-- and one `created_at`. Returns how many Deliveries were queued.
CREATE OR REPLACE FUNCTION enqueue_webhook_deliveries(
  p_org_id uuid, p_event_id uuid, p_type text, p_data jsonb)
RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  occurrence uuid := gen_random_uuid();
  body text;
  queued integer;
BEGIN
  body := json_build_object(
    'id', occurrence,
    'type', p_type,
    'created_at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'data', p_data)::text;

  INSERT INTO webhook_deliveries (webhook_id, occurrence_id, type, body)
  SELECT w.id, occurrence, p_type, body
  FROM webhooks w
  WHERE w.org_id = p_org_id AND webhook_rec
… [2728 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I'm weighing whether promotion needs a lock on the waitlist rows. New orders are fresh rows, so they don't need locking, and the ticket type is already locked by the release. For first-come-first-served, skipping locked rows seems wrong, since a leave in progress would get passed over. If promotion takes a plain FOR UPDATE, it would wait for that leave to commit instead.

Leave has to lock the ticket type row too, otherwise promotion's FOR UPDATE with LIMIT could skip a row a leave just deleted and return fewer promotions while units go back to stock. FOR SHARE would conflict with promotion's lock and with any counter update, so that works for serializing them.

I'm settling on FOR UPDATE for leave's ticket type lock, for consistency. Locking order works out: leave touches one ticket type, promotion holds ticket types before entries, and join locks after expiry runs in id order, so no deadlocks. I'm also considering whether promotion should run inside expire_overdue_orders after a release, or from TypeScript within the transaction for cancel, refund, and quantity changes, and whether it should promote up to the remaining count or the waitlist count.

I'm settling on promote_waitlist filling all remaining units from the waitlist, since that matches the rule that units only go to public sale once the waitlist is empty. The function will lock the ticket type itself, but the caller should already hold that lock.

I'm checking the events schema to see what promoted orders need, like the ticket price, org id, and event status. For the free-order ticket codes, the TypeScript side generates them, but in plpgsql I'd need pgcrypto for random bytes, since gen_random_bytes isn't built in on Postgres 17.

Now I'm working out how to produce a random 24-character ticket code in plpgsql. I'll use gen_random_bytes from pgcrypto, since it isn't built in on Postgres 17, and I'm checking whether the database user can create that extension.

I'm checking the spec for what the waitlist.promoted webhook should carry, and I'll also confirm the ticket code padding matches newTicketCode.

</details>

**Tool call: `shell`**

```sh
grep -n -i -B2 -A12 "waitlist" SPEC.md | head -150; grep -n -i "waitlist\|promot" DECISIONS.md GLOSSARY.md docs/adr/*.md
```

<details><summary>Tool result</summary>

```
78-| 403 | `forbidden` |
79-| 404 | `not_found` |
80:| 409 | `email_taken`, `slug_taken`, `already_member`, `last_owner`, `no_ticket_types`, `event_cancelled`, `quantity_below_sold`, `sold_out`, `sales_closed`, `idempotency_conflict`, `invalid_order_state`, `already_refunded`, `ticket_checked_in`, `not_sold_out`, `already_on_waitlist`, `already_checked_in`, `ticket_void` |
81-| 413 | `payload_too_large` |
82-| 429 | `rate_limited` |
83-
84-Any 400 without a more specific code above is `validation_error`.
85-
86-**Pagination.** Every list endpoint accepts `?limit=` (default 50, max 100\) and `?cursor=`, and returns `{"items": [...], "next_cursor": "..." | null}`. Items come back oldest first. A `limit` over 100 is treated as 100\. A `limit` under 1, or a cursor the server didn't issue, returns 400\.
87-
88-## Domain model and roles
89-
90-Any user can create an organization. Within an org, a user has exactly one role: **owner** or **staff**. Anyone who is not a member is a plain **attendee** from that org's point of view.
91-
92-| Entity | Key fields |
--
99-| Order | id, user, event, items, total\_cents, status, expires\_at, idempotency key |
100-| Ticket | id, order, ticket type, holder email, code, status (`valid`, `void`, `checked_in`) |
101:| Waitlist entry | ticket type, user, created\_at |
102-| Ledger entry | org, order, type (`payment` or `refund`), amount\_cents, created\_at |
103-| Webhook | org, url, event types, secret |
104-
105-**Permissions**
106-
107-> Addendum A (`SPEC-ADDENDUM-A.md`) adds nested Teams that narrow Staff access and let team Leads refund, view the ledger and manage their own webhooks. It overrides this section where they differ.
108-
109-| Action | Owner | Staff | Attendee |
110-| :---- | :---- | :---- | :---- |
111-| View org, its events (including drafts) and orders | Yes | Yes | No (404) |
112-| Create, edit and publish events and ticket types | Yes | Yes | No |
113-| Cancel events | Yes | No | No |
--
115-| Issue refunds, view the ledger | Yes | No | No |
116-| Manage members and webhooks | Yes | No | No |
117:| View published events, buy tickets, join waitlists | Yes | Yes | Yes |
118-| View an order | Their own, plus all orders for org events | Same as owner | Their own only |
119-| Pay or cancel an order | Their own only | Their own only | Their own only |
120-
121-A member forbidden from an action in their own org gets 403 `forbidden`. A non-member gets 404 for anything inside an org.
122-
123-Owners and staff can see orders for their org's events, so paying or cancelling one that isn't theirs is a 403\. For anyone else it is a 404\.
124-
125-There is no way to delete an event. Cancel it instead.
126-
127-## API: auth, orgs and members
128-
129-| Method and path | Who | Body | Success |
--
187-- Ticket type responses include `remaining`: quantity minus tickets that are sold or held by pending orders.  
188-- Lowering `quantity` below the number sold plus held returns 409 `quantity_below_sold`.  
189:- **Can
… [11071 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I'm working out what the webhook payload for waitlist.promoted should contain, and whether it should match the `{order, tickets}` shape the order endpoint returns. To settle that I need to see what order.paid sends, so I'm going to look at how create-order builds its JSON, including the free path.

I'm weighing whether the promotion has to run in TypeScript, but the sweeper and claim code call into plpgsql, so it has to happen there too. That means I'll need to build the order JSON in SQL to match what toOrder produces, so next I'm checking toOrder and the shape of the order.paid data.

</details>

**Tool call: `shell`**

```sh
sed -n 1,200p src/lib/orders/orders.ts; sed -n 150,260p src/lib/orders/create-order.ts; grep -n "order.paid\|enqueue" -A8 src/lib/orders/pay-order.ts | head -40
```

<details><summary>Tool result</summary>

```
import type { TransactionSql } from "postgres";
import { randomBytes } from "node:crypto";

/** Order statuses, as the spec names them. */
export type OrderStatus =
  "pending" | "paid" | "cancelled" | "expired" | "partially_refunded" | "refunded";

/** An Order Item: a Ticket Type, a quantity and the unit price locked in at creation. */
export type OrderItem = { ticket_type_id: string; quantity: number; unit_price_cents: number };

/** An Order as returned by the API. */
export type Order = {
  id: string;
  user_id: string;
  event_id: string;
  status: OrderStatus;
  total_cents: number;
  expires_at: string;
  card_last4: string | null;
  items: OrderItem[];
  created_at: string;
};

export type TicketStatus = "valid" | "checked_in" | "void";

/** A Ticket as returned to an authorized caller (the code included; see DECISIONS.md). */
export type Ticket = {
  id: string;
  order_id: string | null;
  event_id: string;
  ticket_type_id: string;
  holder_email: string;
  holder_name: string;
  code: string;
  status: TicketStatus;
  price_cents: number;
  created_at: string;
};

export type OrderRow = {
  id: string;
  user_id: string;
  event_id: string;
  status: OrderStatus;
  total_cents: number;
  expires_at: Date;
  card_last4: string | null;
  created_at: Date;
};

export const ORDER_COLUMNS = [
  "id",
  "user_id",
  "event_id",
  "status",
  "total_cents",
  "expires_at",
  "card_last4",
  "created_at",
] as const;

/**
 * A pending order past `expires_at` is `expired` (spec: "Paying or cancelling after
 * expires_at returns 409 … even if the order still shows pending"), whether or not
 * `expire_overdue_orders` has released it yet. Views show it as expired straight away.
 */
const effectiveStatus = (row: OrderRow): OrderStatus =>
  row.status === "pending" && row.expires_at.getTime() <= Date.now() ? "expired" : row.status;

export function toOrder(row: OrderRow, items: OrderItem[]): Order {
  return {
    id: row.id,
    user_id: row.user_id,
    event_id: row.event_id,
    status: effectiveStatus(row),
    total_cents: row.total_cents,
    expires_at: row.expires_at.toISOString(),
    card_last4: row.card_last4,
    items,
    created_at: row.created_at.toISOString(),
  };
}

export type TicketRow = Omit<Ticket, "created_at"> & { created_at: Date };

export const TICKET_COLUMNS = [
  "id",
  "order_id",
  "event_id",
  "ticket_type_id",
  "holder_email",
  "holder_name",
  "code",
  "status",
  "price_cents",
  "created_at",
] as const;

export function toTicket(row: TicketRow): Ticket {
  return { ...row, created_at: row.created_at.toISOString() };
}

/** The `{order, tickets}` body of order creation, payment and `GET /orders/{id}`. */
export type OrderResponse = { order: Order; tickets: Ticket[] };

/** A ticket code: 144 random bits, base64url (24 characters). */
export const newTicketCode = () => randomBytes(18).toString("base64url");

/** A Ticket to insert: everything but the generated id, status and timestamps. */
export type New
… [5096 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I'm checking whether a $0 order writes a payment ledger entry; the pay-order path does, but free create-order doesn't, so a promoted free order shouldn't either. For the waitlist.promoted webhook, `{order}` matches order.paid, and I'm weighing whether to add ticket_type_id or the user, though `{order}` alone stays consistent. I'm also working out whether a free promoted order should fire both waitlist.promoted and

Next I'm checking the events table columns, org_id, status and starts_at. Since expire_overdue_orders runs per event and the hold TTL lives in env config that plpgsql can't read, I'm weighing passing the hold seconds in as a parameter, which would mean dropping the old signature and updating the callers.

I'm deciding between a GUC set through the connection options and a new parameter on the function, and the parameter means touching several callers and risking conflicts with other branches that also call expire_overdue_orders. I'm going to look at client.ts to see how the connection options are set.

</details>

**Tool call: `shell`**

```sh
cat src/db/client.ts src/config.ts db/schema/04-events.sql | head -150; grep -rn "expire_overdue_orders" src --include=*.ts | grep -v test
```

<details><summary>Tool result</summary>

```
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { config } from "../config.ts";

export type Sql = postgres.Sql;

let instance: Sql | undefined;

/** The shared connection pool. Timestamps come back as `Date`, money as `number`. */
export function db(): Sql {
  if (instance) return instance;
  const env = config();
  instance = postgres({
    host: env.DATABASE_HOST,
    port: env.DATABASE_PORT,
    database: env.DATABASE_NAME,
    username: env.DATABASE_USER,
    password: [redacted], "utf8").trim(),
    max: 20,
    onnotice: () => {},
    types: {
      // bigint (e.g. COUNT, or SUM of an integer cents column) as a JS number. SUM of a
      // bigint column is numeric: cast it with ::bigint. Never silently lose precision.
      bigint: {
        to: 20,
        from: [20],
        serialize: (value: number) => String(value),
        parse: (value: string) => {
          const parsed = Number(value);
          if (!Number.isSafeInteger(parsed)) throw new Error("bigint exceeds 2^53");
          return parsed;
        },
      },
    },
  });
  return instance;
}
import { z } from "zod";

const positiveInt = (fallback: number) => z.coerce.number().int().positive().default(fallback);

const envSchema = z.object({
  PORT: positiveInt(8080),
  DATABASE_HOST: z.string().min(1),
  DATABASE_PORT: positiveInt(5432),
  DATABASE_NAME: z.string().min(1),
  DATABASE_USER: z.string().min(1),
  /** Path to a file holding the database password, generated at first boot. */
  DATABASE_PASSWORD_FILE: z.string().min(1),
  ORDER_HOLD_SECONDS: positiveInt(600),
  WEBHOOK_RETRY_BASE_SECONDS: z.coerce.number().nonnegative().default(2),
  WEBHOOK_ALLOWED_HOSTS: z
    .string()
    .default("")
    .transform((value) =>
      value
        .split(",")
        .map((host) => host.trim().toLowerCase())
        .filter((host) => host !== ""),
    ),
});

export type Config = z.infer<typeof envSchema>;

/** Reads the app's configuration from environment variables. Throws on invalid values. */
export function parseConfig(env: Record<string, string | undefined>): Config {
  return envSchema.parse(env);
}

let cached: Config | undefined;

export function config(): Config {
  cached ??= parseConfig(process.env);
  return cached;
}
-- Events. The local times and time zone are what staff entered and are the source of truth;
-- starts_at and ends_at are the UTC instants computed from them (src/lib/events/local-time.ts).
CREATE TABLE IF NOT EXISTS events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES orgs (id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  timezone text NOT NULL,
  starts_at_local text NOT NULL,
  ends_at_local text NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),

… [1354 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I'm planning to set the hold duration as a session GUC at connection startup through postgres.js, and I'm wondering whether PostgreSQL accepts custom dot-prefixed parameter names like that as startup options. I think it does, since startup options can carry arbitrary GUCs.

I'm weighing whether PostgreSQL accepts custom dot-prefixed GUC names as startup parameters, and I lean toward yes. But a plain function argument is less magical and avoids depending on every connection carrying the setting, so I'm leaning toward passing the hold duration explicitly to `expire_overdue_orders`.

I'm weighing whether to keep the hold duration as a connection-level setting, which would avoid changing the function signatures. The risk is that sibling branches calling `expire_overdue_orders(uuid)` would break at runtime if I drop that signature, and typechecking wouldn't catch it. I'm considering a GUC read with an explicit error if it's missing, and I want to verify that the postgres.js connection option actually passes custom settings through, but I need to check whether the database port is reachable in docker-compose.

</details>

**Tool call: `shell`**

```sh
cat docker-compose.yml; cat src/test/row-lock.ts | head -30
```

<details><summary>Tool result</summary>

```
# `docker compose up` starts everything. No container_name pins, so several stacks can
# run side by side under their own COMPOSE_PROJECT_NAME and GATEHOUSE_PORT.
services:
  # Generates a random database password on first boot and keeps it in a volume, so no
  # credential is ever written in the repo. `down -v` discards it with the data.
  secrets:
    image: postgres:17-alpine
    command:
      - sh
      - -c
      - |
        umask 077
        if [ ! -s /secrets/db-password ]; then
          head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n' > /secrets/db-password
        fi
        chown 70:70 /secrets/db-password
        cp /secrets/db-password /secrets/app-db-password
        chown 1000:1000 /secrets/app-db-password
    volumes:
      - secrets:/secrets

  db:
    image: postgres:17-alpine
    environment:
      POSTGRES_DB: gatehouse
      POSTGRES_USER: gatehouse
      POSTGRES_PASSWORD_FILE: /secrets/db-password
    volumes:
      - pgdata:/var/lib/postgresql/data
      - secrets:/secrets:ro
    depends_on:
      secrets:
        condition: service_completed_successfully
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U gatehouse -d gatehouse"]
      interval: 1s
      timeout: 3s
      retries: 60
    restart: unless-stopped

  api:
    build: .
    ports:
      - "${GATEHOUSE_PORT:-8080}:8080"
    environment:
      PORT: "8080"
      DATABASE_HOST: db
      DATABASE_PORT: "5432"
      DATABASE_NAME: gatehouse
      DATABASE_USER: gatehouse
      DATABASE_PASSWORD_FILE: /secrets/app-db-password
      ORDER_HOLD_SECONDS: "${ORDER_HOLD_SECONDS:-600}"
      WEBHOOK_RETRY_BASE_SECONDS: "${WEBHOOK_RETRY_BASE_SECONDS:-2}"
      WEBHOOK_ALLOWED_HOSTS: "${WEBHOOK_ALLOWED_HOSTS:-}"
    # Lets a test receiver on the host be reached as host.docker.internal on Linux too.
    # It is still blocked as a private address unless WEBHOOK_ALLOWED_HOSTS lists it.
    extra_hosts:
      - "host.docker.internal:host-gateway"
    volumes:
      - secrets:/secrets:ro
    depends_on:
      db:
        condition: service_healthy
    # Healthy once /api/health answers, so `bun start` returns only when the API is ready.
    healthcheck:
      test:
        [
          "CMD",
          "bun",
          "-e",
          "fetch('http://localhost:8080/api/health').then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))",
        ]
      interval: 1s
      timeout: 3s
      retries: 60
    restart: unless-stopped

volumes:
  pgdata:
  secrets:
/**
 * Holds an order row lock from a direct database session (via `docker compose exec`, the
 * stack under test) for `seconds`, without changing the row. Resolves once the lock is
 * held; `released` settles when the session commits.
 */
export async function holdOrderRowLock(orderId: string, seconds: number) {
  if (!/^[0-9a-f-]{36}$/.test(orderId)) throw new Error("expected an order uuid");
  const sql =
    `BEGIN;\nSELECT 'locked' FROM orders WHERE id = '${orderId}' FOR UPDATE;\n` +
    `SELECT pg_sleep(${se
… [599 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I'm considering a cleaner option: setting the hold seconds once with ALTER DATABASE at boot, so it persists and applies to new sessions without a config file. The catch is that it would need database-owner privileges.

Now I'm weighing the Postgres connection option as the most direct route, and I'll just implement it and verify with a test. For the codes, I'm going to rely on pgcrypto through a `CREATE EXTENSION IF NOT EXISTS` in the waitlist schema file, since the user is a superuser and that's fine.

</details>

**Tool call: `shell`**

```sh
cat src/db/schema-files.ts; cat db/schema/10-webhooks.sql | head -30; sed -n 1,80p src/lib/refunds/refund-order.ts | tail -0; grep -n "held\|sold\|tx\`" src/lib/refunds/refund-order.ts | head -40
```

<details><summary>Tool result</summary>

```
import { readdirSync } from "node:fs";
import { join } from "node:path";

const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Orders schema files for boot: top-level `NN-<table>.sql` files by name, then every
 * file under `functions/` by path. Functions come last because they reference tables.
 */
export function orderSchemaFiles(relativePaths: readonly string[]): string[] {
  const sql = relativePaths.filter((path) => path.endsWith(".sql"));
  const misplaced = sql.filter((path) => path.includes("/") && !path.startsWith("functions/"));
  if (misplaced.length > 0) {
    throw new Error(`schema files outside db/schema or functions/: ${misplaced.join(", ")}`);
  }
  const tables = sql.filter((path) => !path.includes("/")).toSorted(byName);
  const functions = sql.filter((path) => path.startsWith("functions/")).toSorted(byName);
  return [...tables, ...functions];
}

export function listSchemaFiles(schemaDir: string): string[] {
  const relative = readdirSync(schemaDir, { recursive: true, encoding: "utf8" });
  return orderSchemaFiles(relative.map((path) => path.split("\\").join("/"))).map((path) =>
    join(schemaDir, path),
  );
}
-- Webhooks. `kind` is fixed at creation (DECISIONS "Teams"): an Owner creates an `org`
-- Webhook, a non-owner Lead a `lead` Webhook. The secret is kept as is, since every
-- Delivery Attempt is signed with it; the API returns it only at creation.
CREATE TABLE IF NOT EXISTS webhooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES orgs (id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES users (id),
  kind text NOT NULL CHECK (kind IN ('org', 'lead')),
  url text NOT NULL,
  events text[] NOT NULL,
  secret text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- The webhook list pages, and selection of an org's webhooks for a Delivery.
CREATE INDEX IF NOT EXISTS webhooks_org_page_idx ON webhooks (org_id, created_at, id);

-- Deliveries: the queue table (ADR 0002). One row per occurrence per subscribed Webhook,
-- inserted by `enqueue_webhook_deliveries` in the same transaction as the action. `body`
-- is the exact JSON sent on every attempt; `occurrence_id` is its `id`, shared by every
-- Webhook that receives the occurrence. The worker claims a due row by setting
-- `leased_until`, sends it, then records the attempt and the next due time in one
-- transaction. A crash mid-send leaves the lease to run out, and the row is sent again.
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  webhook_id uuid NOT NULL REFERENCES webhooks (id) ON DELETE CASCADE,
  occurrence_id uuid NOT NULL,
  type text NOT NULL,
  body text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'succeeded', 'failed')),
90: * 4. The tickets become void, their units leave `sold` (ticket types in id order, after
104:    await tx`SELECT pg_advisory_xact_lock(hashtextextended(
137:    const voi
… [399 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I'm noting that the refund path could interact with the promotion: a refunded ticket's order event may already have started, which would stop the promotion, but the function checks for that. I'll run the promotion right after the release loop for each ticket type, in id order while the rows are still locked, and then write the SQL.

Still writing the waitlist table and index...

Fixing the ordering: I'll use a sequence column so positions stay unique under the lock, and keep created_at for display. Next I'm writing the promotion function.

Writing the promotion function now, which reads the hold setting and looks up the ticket type's row.

Still writing the promotion function's lookup and the loop that pulls entries off the waitlist in seq order.

Still writing the promotion loop, deleting waitlist entries in seq order with the remaining count as the limit.

Still writing the promotion loop, now deciding to pick entries in seq order under the lock and then delete each one.

Still writing the order insert and the free-ticket branch.

Still writing the promotion function's order creation, deciding the expiry uses the same clock as create-order.

Checking how the free-ticket path fills in its order payload, and whether that payload carries the same fields as the paid path.

Still working through the promotion loop: I'll count how many entries to promote and update the held count once, then decide whether expired orders need their own promotion pass.

Still working on the expiry step: I'm changing the counting query so it also collects the released ticket type ids into an array, then promoting from the waitlist for each one. I'm also weighing whether the sweeper should promote across every ticket type of the event instead, which would be self-healing but costs a waitlist query per type on every sweep.

I'm checking whether any path leaves remaining seats above zero with a non-empty waitlist and no release to trigger promotion, and the lock-and-recheck in the promotion function closes that gap. I'm also confirming that a cancelled event gets no promotion, since clearing its waitlist already handles that case. Next is the cancel path in the TypeScript, after the release.

I'm wiring the waitlist promotion into the cancel path: after the release loop, I'll call the promotion function for each ticket type in id order, since those rows are already locked. I'm also checking the lock ordering across cancel, join, and the expiry sweep, and it stays consistent because ticket types are always locked before waitlist entries. Next is the quantity increase in the ticket-types handler, which should also trigger a promotion.

I'm now going to check the ticket-types quantity update around line 170, since a quantity increase should also trigger a promotion; calling the promote function after any quantity change is safe, because it returns zero when nothing remains.

</details>

**Tool call: `shell`**

```sh
sed -n 55,80p src/lib/events/ticket-types.ts; sed -n 150,240p src/lib/events/ticket-types.ts; cat src/lib/orders/expire-orders.ts; cat db/schema/01-users.sql
```

<details><summary>Tool result</summary>

```
sales_end: row.sales_end?.toISOString() ?? null,
    remaining: row.quantity - row.sold - row.held,
    created_at: row.created_at.toISOString(),
  };
}

/** An Event's Ticket Types, oldest first, with overdue holds released (ADR 0001). */
export async function listTicketTypes(eventId: string): Promise<TicketType[]> {
  const sql = db();
  // Only when there is something to expire, so reads usually take no locks. The check
  // uses the partial index on pending orders.
  await sql`
    SELECT expire_overdue_orders(${eventId})
    WHERE EXISTS (
      SELECT 1 FROM orders
      WHERE event_id = ${eventId} AND status = 'pending' AND expires_at <= now())`;
  const rows = await sql<TicketTypeRow[]>`
    SELECT ${sql(TICKET_TYPE_COLUMNS)} FROM ticket_types
    WHERE event_id = ${eventId}
    ORDER BY created_at, id`;
  return rows.map(toTicketType);
}

/** An Event's Ticket Type, or null if it doesn't belong to that Event. */
export async function getTicketType(
  eventId: string,

/** Fields to change; a sales bound set to null is cleared. */
export type UpdateTicketTypeInput = Partial<CreateTicketTypeInput>;

export type UpdateTicketTypeResult =
  | { ok: true; ticketType: TicketType }
  | {
      ok: false;
      code: "not_found" | "validation_error" | "event_cancelled" | "quantity_below_sold";
    };

/**
 * Changes only the fields given. Overdue holds are released and the row is locked first,
 * and the new quantity is applied only if it still covers `sold + held` (the table's
 * CHECK backs this up).
 */
export async function updateTicketType(
  orgId: string,
  eventId: string,
  ticketTypeId: string,
  input: UpdateTicketTypeInput,
): Promise<UpdateTicketTypeResult> {
  return db().begin(async (tx): Promise<UpdateTicketTypeResult> => {
    const status = await lockEventStatus(tx, orgId, eventId);
    if (!status) return { ok: false, code: "not_found" };
    // Release overdue holds first (ADR 0001), so `held` is the real Hold in the check below.
    // It locks the event's ticket types in id order, this one included.
    await tx`SELECT expire_overdue_orders(${eventId})`;
    const [current] = await tx<TicketTypeRow[]>`
      SELECT ${tx(TICKET_TYPE_COLUMNS)} FROM ticket_types
      WHERE id = ${ticketTypeId} AND event_id = ${eventId}
      FOR UPDATE`;
    if (!current) return { ok: false, code: "not_found" };
    const salesStart = input.sales_start !== undefined ? input.sales_start : current.sales_start;
    const salesEnd = input.sales_end !== undefined ? input.sales_end : current.sales_end;
    if (!isSalesWindowValid(salesStart, salesEnd)) return { ok: false, code: "validation_error" };
    if (status === "cancelled") return { ok: false, code: "event_cancelled" };
    const quantity = input.quantity ?? current.quantity;
    const [row] = await tx<TicketTypeRow[]>`
      UPDATE ticket_types SET
        name = ${input.name ?? current.name},
        price_cents = ${input.price_cents ?? current.price_cents},
        quantity = ${quantity},

… [2384 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I'm checking that the ticket-type listing calls the expiry function outside a transaction, which is fine since the function is atomic. I also need to re-read the quantity row after promotion, because the test expects zero remaining after raising capacity to two with one person waiting. Next I'll set up the GUC and start on the schema.

</details>

### 🤖 Assistant · 19:55:57Z

Writing the schema and Promotion function.

**Tool call: `write`**

```json
{
  "path": "/Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist/db/schema/11-waitlist.sql",
  "content": "-- Ticket codes issued inside plpgsql (free Promotions) use pgcrypto's gen_random_bytes.\nCREATE EXTENSION IF NOT EXISTS pgcrypto;\n\n-- Waitlist Entries: one per person per sold-out Ticket Type. `seq` is the line order. It is\n-- taken at insert while the join holds the ticket type's row lock, so it follows commit\n-- order (created_at is transaction start, which doesn't). A position is the count of\n-- entries up to and including one's own, so leaving or Promotion closes the gap.\nCREATE TABLE IF NOT EXISTS waitlist_entries (\n  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),\n  seq bigint GENERATED ALWAYS AS IDENTITY,\n  ticket_type_id uuid NOT NULL REFERENCES ticket_types (id) ON DELETE CASCADE,\n  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,\n  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),\n  CONSTRAINT waitlist_entries_once UNIQUE (ticket_type_id, user_id)\n);\n\nCREATE INDEX IF NOT EXISTS waitlist_entries_line_idx ON waitlist_entries (ticket_type_id, seq);\n"
}
```

<details><summary>Tool result</summary>

```
Created file successfully: db/schema/11-waitlist.sql
```

</details>

<details><summary>Thinking</summary>

I'm moving on to functions/waitlist.sql now. The functions directory sorts as orders.sql, waitlist.sql, webhooks.sql, and since plpgsql resolves referenced functions at runtime, the order of definitions isn't a problem. I'm also weighing whether to add a separate order_json helper or just inline that logic inside promote.

</details>

**Tool call: `write`**

```json
{
  "path": "/Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist/db/schema/functions/waitlist.sql",
  "content": "-- An ISO-8601 UTC timestamp with milliseconds, as JavaScript's toISOString writes it.\nCREATE OR REPLACE FUNCTION iso_utc(p_at timestamptz) RETURNS text\nLANGUAGE sql IMMUTABLE AS $$\n  SELECT to_char(p_at AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"');\n$$;\n\n-- Promotion (ADR 0001): fills a Ticket Type's remaining units from its Waitlist, first\n-- come first served. Each person promoted is removed from the line and gets an Order for\n-- one Ticket at today's price, held for ORDER_HOLD_SECONDS (the `gatehouse.order_hold_seconds`\n-- setting every app connection carries). A free one is paid at once with its Ticket issued,\n-- like any free order. Each fires `waitlist.promoted`, and a free one `order.paid` too.\n-- Returns how many people were promoted.\n--\n-- Call it in the transaction of every Release, after the units are released, so a released\n-- unit goes straight from one Hold to the next and is never on public sale while anyone is\n-- waiting. Filling `remaining` rather than counting released units makes every caller the\n-- same: one person per free unit, and units go on sale only when the line is empty.\n--\n-- It ignores the sales window and the person's other orders (DECISIONS.md), and promotes\n-- nobody unless the event is published and hasn't started.\n--\n-- Locks: the ticket type row (callers already hold it: types before Waitlist rows), then\n-- the line. Joins and leaves lock the ticket type row too, so the line can't change under it.\nCREATE OR REPLACE FUNCTION promote_from_waitlist(p_ticket_type_id uuid) RETURNS integer\nLANGUAGE plpgsql AS $$\nDECLARE\n  hold_seconds integer := current_setting('gatehouse.order_hold_seconds')::integer;\n  tt record;\n  entry record;\n  free boolean;\n  new_order orders;\n  order_json jsonb;\n  promoted integer := 0;\nBEGIN\n  SELECT t.id, t.event_id, t.price_cents, t.quantity - t.sold - t.held AS remaining,\n    e.org_id, e.status = 'published' AND e.starts_at > now() AS open\n  INTO tt\n  FROM ticket_types t JOIN events e ON e.id = t.event_id\n  WHERE t.id = p_ticket_type_id\n  FOR UPDATE OF t;\n  IF NOT FOUND OR NOT tt.open OR tt.remaining <= 0 THEN\n    RETURN 0;\n  END IF;\n  free := tt.price_cents = 0;\n\n  FOR entry IN\n    SELECT w.id, w.user_id, u.email, u.name\n    FROM waitlist_entries w JOIN users u ON u.id = w.user_id\n    WHERE w.ticket_type_id = p_ticket_type_id\n    ORDER BY w.seq\n    LIMIT tt.remaining\n    FOR UPDATE OF w\n  LOOP\n    DELETE FROM waitlist_entries WHERE id = entry.id;\n\n    IF free THEN\n      UPDATE ticket_types SET sold = sold + 1, updated_at = now() WHERE id = tt.id;\n    ELSE\n      UPDATE ticket_types SET held = held + 1, updated_at = now() WHERE id = tt.id;\n    END IF;\n\n    INSERT INTO orders (user_id, event_id, status, total_cents, expires_at)\n    VALUES (entry.user_id, tt.event_id, CASE WHEN free THEN 'paid' ELSE 'pending' END,\n      tt.price_cents, now() + make_interval(secs => hold_seconds))\n    RETURNING * INTO new_order;\n    INSERT INTO order_items (order_id, ticket_type_id, position, quantity, unit_price_cents)\n    VALUES (new_order.id, tt.id, 0, 1, tt.price_cents);\n    IF free THEN\n      -- 144 random bits, base64url (24 characters), like newTicketCode.\n      INSERT INTO tickets (order_id, event_id, ticket_type_id, holder_email, holder_name,\n        code, price_cents)\n      VALUES (new_order.id, tt.event_id, tt.id, entry.email, entry.name,\n        translate(encode(gen_random_bytes(18), 'base64'), '+/', '-_'), 0);\n    END IF;\n\n    -- The Order as the API returns it (toOrder in src/lib/orders/orders.ts).\n    order_json := jsonb_build_object('order', jsonb_build_object(\n      'id', new_order.id,\n      'user_id', new_order.user_id,\n      'event_id', new_order.event_id,\n      'status', new_order.status,\n      'total_cents', new_order.total_cents,\n      'expires_at', iso
… [569 more characters truncated]
```

<details><summary>Tool result</summary>

```
Created file successfully: db/schema/functions/waitlist.sql
```

</details>

<details><summary>Thinking</summary>

I'm checking the `iso_utc` handling: the enqueue path formats timestamps inline with `to_char`, which is fine. Next I'm moving on to the `expire_overdue_orders` update.

</details>

### 🤖 Assistant · 19:56:21Z

Now hook Promotion into `expire_overdue_orders`.

**Tool call: `shell`**

```sh
python3 - <<'EOF'
p='db/schema/functions/orders.sql'
s=open(p).read()
s=s.replace('''-- before its ticket types.
CREATE''','''-- before its ticket types.
--
-- Each ticket type that got units back then promotes from its Waitlist (a Release), in id
-- order and in this transaction, so expired units reach the line before public sale.
CREATE''')
s=s.replace('''DECLARE
  expired_count integer;
BEGIN''','''DECLARE
  expired_count integer;
  released_ids uuid[];
  released_id uuid;
BEGIN''')
s=s.replace('''    RETURNING t.id
  )
  SELECT count(*) INTO expired_count FROM expired;
''','''    RETURNING t.id
  )
  SELECT (SELECT count(*) FROM expired), (SELECT array_agg(id ORDER BY id) FROM counted)
  INTO expired_count, released_ids;

  FOREACH released_id IN ARRAY coalesce(released_ids, '{}') LOOP
    PERFORM promote_from_waitlist(released_id);
  END LOOP;
''')
open(p,'w').write(s)
EOF
sed -n 10,50p db/schema/functions/orders.sql
```

<details><summary>Tool result</summary>

```
-- before its ticket types.
--
-- Each ticket type that got units back then promotes from its Waitlist (a Release), in id
-- order and in this transaction, so expired units reach the line before public sale.
CREATE OR REPLACE FUNCTION expire_overdue_orders(p_event_id uuid) RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  expired_count integer;
  released_ids uuid[];
  released_id uuid;
BEGIN
  PERFORM 1 FROM ticket_types WHERE event_id = p_event_id ORDER BY id FOR UPDATE;

  WITH expired AS (
    UPDATE orders SET status = 'expired', updated_at = now()
    WHERE id IN (
      SELECT id FROM orders
      WHERE event_id = p_event_id AND status = 'pending' AND expires_at <= now()
      FOR UPDATE SKIP LOCKED)
    AND status = 'pending'
    RETURNING id
  ), released AS (
    SELECT i.ticket_type_id, sum(i.quantity)::integer AS units
    FROM order_items i JOIN expired e ON e.id = i.order_id
    GROUP BY i.ticket_type_id
  ), counted AS (
    UPDATE ticket_types t SET held = t.held - r.units, updated_at = now()
    FROM released r WHERE t.id = r.ticket_type_id
    RETURNING t.id
  )
  SELECT (SELECT count(*) FROM expired), (SELECT array_agg(id ORDER BY id) FROM counted)
  INTO expired_count, released_ids;

  FOREACH released_id IN ARRAY coalesce(released_ids, '{}') LOOP
    PERFORM promote_from_waitlist(released_id);
  END LOOP;

  RETURN expired_count;
END;
$$;
```

</details>

<details><summary>Thinking</summary>

I'm checking whether expire_overdue_orders can misbehave because it compares expires_at against now(), which is the transaction start time, and I don't see a problem with the promoted-order case. Next I'm looking at the GUC setting in client.ts that begins configuring the connection's order settings.

Next I'm going through the rest of the client.ts connection settings, including the order hold seconds value pulled from the environment, before moving on to the cancel, refund, and ticket-types code.

</details>

### 🤖 Assistant · 19:56:27Z

Now the connection setting, and the cancel / refund / quantity hooks.

**Tool call: `shell`**

```sh
python3 - <<'EOF'
import re
p='src/db/client.ts'
s=open(p).read()
s=s.replace('''    max: 20,
    onnotice: () => {},''','''    max: 20,
    onnotice: () => {},
    // Read by plpgsql that creates orders (Promotion: db/schema/functions/waitlist.sql).
    connection: { "gatehouse.order_hold_seconds": String(env.ORDER_HOLD_SECONDS) },''')
open(p,'w').write(s)

p='src/lib/orders/cancel-order.ts'
s=open(p).read()
s=s.replace(''' *    the same lock order as payment (see `expire_overdue_orders`).
 */''',''' *    the same lock order as payment (see `expire_overdue_orders`).
 * 4. Each of those ticket types promotes from its Waitlist (`promote_from_waitlist`), so the
 *    released units go to the line before they go back on sale.
 */''')
s=s.replace('''    for (const item of items.toSorted((a, b) => (a.ticket_type_id < b.ticket_type_id ? -1 : 1))) {
      const released = await tx`
        UPDATE ticket_types SET held = held - ${item.quantity}, updated_at = now()
        WHERE id = ${item.ticket_type_id} AND held >= ${item.quantity}
        RETURNING id`;
      if (released.length !== 1) throw new Error("held units missing for a pending order");
    }
''','''    const byType = items.toSorted((a, b) => (a.ticket_type_id < b.ticket_type_id ? -1 : 1));
    for (const item of byType) {
      const released = await tx`
        UPDATE ticket_types SET held = held - ${item.quantity}, updated_at = now()
        WHERE id = ${item.ticket_type_id} AND held >= ${item.quantity}
        RETURNING id`;
      if (released.length !== 1) throw new Error("held units missing for a pending order");
    }
    for (const item of byType) {
      await tx`SELECT promote_from_waitlist(${item.ticket_type_id})`;
    }
''')
open(p,'w').write(s)
EOF
sed -n 85,200p src/lib/refunds/refund-order.ts
```

<details><summary>Tool result</summary>

```
* 2. The order row is locked, so refunds of one order run one at a time. The list must be
 *    non-empty and every ticket this order's (400), checked first since 400 precedes 409.
 *    The tickets are locked in id order.
 * 3. Then the order must be `paid` or `partially_refunded` (409 `invalid_order_state`),
 *    and no ticket void (409 `already_refunded`) or checked in (409 `ticket_checked_in`).
 * 4. The tickets become void, their units leave `sold` (ticket types in id order, after
 *    the order, as in payment), the order becomes `refunded` once no ticket is left, else
 *    `partially_refunded`, one `refund` ledger entry is written for the locked-in prices
 *    (0 included) and `order.refunded` is queued.
 * 5. The response is stored under the key in the same transaction; failures return before
 *    anything is written, so they never use up a key.
 */
export async function refundOrder(input: RefundOrderInput): Promise<RefundOrderResult> {
  // Distinct ids in request order for the response; sorted for the hash and the locks.
  const requested = [...new Set(input.ticketIds.map((id) => id.toLowerCase()))];
  const ticketIds = requested.toSorted(byId);
  const hash = requestHash(input.orderId, ticketIds);

  return db().begin(async (tx): Promise<RefundOrderResult> => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(
      ${`${input.userId}:${ENDPOINT}:${input.idempotencyKey}`}, 0))`;
    const [stored] = await tx<{ request_hash: string; response: string }[]>`
      SELECT request_hash, response FROM idempotency_keys
      WHERE user_id = ${input.userId} AND endpoint = ${ENDPOINT} AND key = ${input.idempotencyKey}`;
    if (stored) {
      return stored.request_hash === hash
        ? { ok: true, json: stored.response }
        : { ok: false, code: "idempotency_conflict" };
    }

    const [current] = await tx<{ status: OrderStatus }[]>`
      SELECT o.status FROM orders o JOIN events e ON e.id = o.event_id
      WHERE o.id = ${input.orderId} AND e.org_id = ${input.orgId}
      FOR UPDATE OF o`;
    if (!current) return { ok: false, code: "not_found" };

    if (ticketIds.length === 0 || ticketIds.some((id) => !idSchema.safeParse(id).success)) {
      return { ok: false, code: "validation_error" };
    }
    const tickets = await tx<TicketRow[]>`
      SELECT id, ticket_type_id, status, price_cents FROM tickets
      WHERE order_id = ${input.orderId} AND id = ANY(${ticketIds}::uuid[])
      ORDER BY id FOR UPDATE`;
    if (tickets.length !== ticketIds.length) return { ok: false, code: "validation_error" };
    if (current.status !== "paid" && current.status !== "partially_refunded") {
      return { ok: false, code: "invalid_order_state" };
    }
    if (tickets.some((t) => t.status === "void")) return { ok: false, code: "already_refunded" };
    if (tickets.some((t) => t.status === "checked_in")) {
      return { ok: false, code: "ticket_checked_in" };
    }

    const voided = await tx`
      UPDATE tickets SET status = 'voi
… [2672 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I'm putting the promotion step right after the order.refunded enqueue, so the webhook events go out as refunded first and then promoted. It goes ahead of the idempotency insert.

</details>

**Tool call: `shell`**

```sh
python3 - <<'EOF'
p='src/lib/refunds/refund-order.ts'
s=open(p).read()
old='''    const units = new Map<string, number>();
    for (const t of tickets) units.set(t.ticket_type_id, (units.get(t.ticket_type_id) ?? 0) + 1);
    for (const [ticketTypeId, count] of [...units].toSorted(([a], [b]) => byId(a, b))) {'''
new='''    const units = new Map<string, number>();
    for (const t of tickets) units.set(t.ticket_type_id, (units.get(t.ticket_type_id) ?? 0) + 1);
    const released = [...units].toSorted(([a], [b]) => byId(a, b));
    for (const [ticketTypeId, count] of released) {'''
assert old in s
s=s.replace(old,new)
s=s.replace('''      const released = await tx`
        UPDATE ticket_types SET sold = sold - ${count}, updated_at = now()
        WHERE id = ${ticketTypeId} AND sold >= ${count}
        RETURNING id`;
      if (released.length !== 1) throw new Error("sold units missing for refunded tickets");''','''      const updated = await tx`
        UPDATE ticket_types SET sold = sold - ${count}, updated_at = now()
        WHERE id = ${ticketTypeId} AND sold >= ${count}
        RETURNING id`;
      if (updated.length !== 1) throw new Error("sold units missing for refunded tickets");''')
old='''      'order.refunded', ${tx.json(body)})`;
'''
assert old in s
s=s.replace(old, old+'''    // The released units go to each type's Waitlist before public sale (a Release).
    for (const [ticketTypeId] of released) {
      await tx`SELECT promote_from_waitlist(${ticketTypeId})`;
    }
''')
s=s.replace(''' *    (0 included) and `order.refunded` is queued.
''',''' *    (0 included) and `order.refunded` is queued. Then each of those ticket types
 *    promotes from its Waitlist.
''')
open(p,'w').write(s)

p='src/lib/events/ticket-types.ts'
s=open(p).read()
old='''      WHERE id = ${ticketTypeId} AND sold + held <= ${quantity}
      RETURNING ${tx(TICKET_TYPE_COLUMNS)}`;
    if (!row) return { ok: false, code: "quantity_below_sold" };
    return { ok: true, ticketType: toTicketType(row) };'''
assert old in s
s=s.replace(old,'''      WHERE id = ${ticketTypeId} AND sold + held <= ${quantity}
      RETURNING ${tx(TICKET_TYPE_COLUMNS)}`;
    if (!row) return { ok: false, code: "quantity_below_sold" };
    if (quantity <= current.quantity) return { ok: true, ticketType: toTicketType(row) };
    // Raising quantity is a Release: the new units go to the Waitlist first.
    const [promoted] = await tx<TicketTypeRow[]>`
      SELECT ${tx(TICKET_TYPE_COLUMNS)} FROM ticket_types, promote_from_waitlist(id)
      WHERE id = ${ticketTypeId}`;
    if (!promoted) throw new Error("ticket type disappeared under lock");
    return { ok: true, ticketType: toTicketType(promoted) };''')
open(p,'w').write(s)
EOF
```

<details><summary>Tool result</summary>

```
(no output, exit code 0)
```

</details>

<details><summary>Thinking</summary>

I'm checking whether a lateral function call in the same SELECT would see its own changes. Under READ COMMITTED the statement snapshot is fixed at the start, and the outer row is read before the function runs, so it would return pre-promotion values. I'll split it into two statements.

</details>

**Tool call: `edit`**

```json
{
  "path": "/Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist/src/lib/events/ticket-types.ts",
  "oldString": "    const [promoted] = await tx<TicketTypeRow[]>`\n      SELECT ${tx(TICKET_TYPE_COLUMNS)} FROM ticket_types, promote_from_waitlist(id)\n      WHERE id = ${ticketTypeId}`;",
  "newString": "    await tx`SELECT promote_from_waitlist(${ticketTypeId})`;\n    const [promoted] = await tx<TicketTypeRow[]>`\n      SELECT ${tx(TICKET_TYPE_COLUMNS)} FROM ticket_types WHERE id = ${ticketTypeId}`;"
}
```

<details><summary>Tool result</summary>

```
Edited src/lib/events/ticket-types.ts (1 replacement)
```

</details>

<details><summary>Thinking</summary>

I'm moving on to the waitlist library and the routes now. I want to see how the existing routes like orders and public-events handle eventId validation, where a value that isn't a UUID returns a 404, and how they apply auth.

</details>

### 🤖 Assistant · 19:56:51Z

Now the lib and routes. Let me check route conventions.

**Tool call: `shell`**

```sh
sed -n 1,80p src/routes/orders.ts; sed -n 30,140p src/app.ts; sed -n 100,150p src/lib/orders/create-order.ts
```

<details><summary>Tool result</summary>

```
import type { Context } from "hono";
import { Hono } from "hono";
import { z } from "zod";
import { getPublishedEvent } from "../lib/events/events.ts";
import { parseJsonBody, readJson } from "../lib/http/body.ts";
import { ApiError, type ErrorCode } from "../lib/http/errors.ts";
import { type AuthEnv, requireAuth } from "../lib/http/require-auth.ts";
import { cancelOrder } from "../lib/orders/cancel-order.ts";
import {
  createOrder,
  type CreateOrderFailure,
  findStoredOrder,
} from "../lib/orders/create-order.ts";
import { chargeCard } from "../lib/orders/mock-card.ts";
import { orderAccess } from "../lib/orders/order-access.ts";
import { getOrderView, listBuyerOrders, listHolderTickets } from "../lib/orders/order-views.ts";
import { approvedCard, payOrder, type PayOrderFailure } from "../lib/orders/pay-order.ts";
import { parsePageQuery } from "../lib/pagination.ts";
import { idSchema, parseId } from "../lib/validation.ts";

/** Buyer-side order routes. Every route needs a token. */
export const orderRoutes = new Hono<AuthEnv>();

/** 1 to 255 printable ASCII characters. */
const IDEMPOTENCY_KEY = /^[\x20-\x7E]{1,255}$/;

const createOrderBody = z.object({
  items: z
    .array(
      z.object({
        ticket_type_id: idSchema.transform((id) => id.toLowerCase()),
        // Anything above max_per_order (at most 1000) is max_per_order_exceeded.
        quantity: z.number().int().min(1).max(1_000_000),
      }),
    )
    .min(1)
    .max(100),
});

const FAILURES: Record<CreateOrderFailure, [ErrorCode, string]> = {
  not_found: ["not_found", "Event not found."],
  validation_error: ["validation_error", "A ticket type doesn't belong to this event."],
  max_per_order_exceeded: [
    "max_per_order_exceeded",
    "A ticket type's quantity is over its max_per_order.",
  ],
  sales_closed: ["sales_closed", "Ticket sales are closed."],
  sold_out: ["sold_out", "Not enough tickets left."],
  idempotency_conflict: [
    "idempotency_conflict",
    "This Idempotency-Key was used with a different request.",
  ],
};

function failure(code: CreateOrderFailure): ApiError {
  const [errorCode, message] = FAILURES[code];
  return new ApiError(errorCode, message);
}

/** The stored response, sent verbatim so a replay is byte-identical to the original. */
const created = (json: string) =>
  new Response(json, { status: 201, headers: { "content-type": "application/json" } });

orderRoutes.post("/events/:eventId/orders", requireAuth, async (c) => {
  const eventId = parseId(c.req.param("eventId"));
  if (!eventId) throw new ApiError("not_found", "Event not found.");
  const key = c.req.header("idempotency-key");
  const validKey = key !== undefined && IDEMPOTENCY_KEY.test(key) ? key : null;
  const body = await parseJsonBody(c.req.raw, createOrderBody);

  // A used key answers first: the original response even if the event has since been
  // cancelled, or a conflict. Otherwise 404 → 400 as usual.
  if (validKey && body.ok) {
    const stored = await findSto
… [5230 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I'm setting up the waitlist module with three functions: join, leave, and position. For joining, I'll run a locked read of the event's status and start time, reject unpublished events as not found, and confirm the ticket type belongs to that event, with the not-found check coming before the sales-closed conflict.

I'm weighing whether the already-on-waitlist check should come before the sold-out check. I'll lock the ticket type, then check whether the user is already queued before anything else.

I'm planning the leave path: the ticket type has to belong to the event, so I'll lock it while checking membership, and I'm leaning toward plain FOR UPDATE since leaves are rare and only contend with buyers briefly. Position needs no locks, just a count of entries ahead of mine, joined to confirm the ticket type belongs to the event. I'm also checking whether the error codes, including not_sold_out, already exist in errors.ts.

</details>

**Tool call: `shell`**

```sh
cat src/lib/http/errors.ts | sed -n 1,60p; grep -n "parseId" -A6 src/lib/validation.ts; sed -n 80,140p src/routes/orders.ts
```

<details><summary>Tool result</summary>

```
import type { ContentfulStatusCode } from "hono/utils/http-status";

/**
 * Every error code the spec allows, by HTTP status, plus `internal_error` for unexpected
 * 500s (the spec lists no 500 code; see DECISIONS.md). Lib code never throws it.
 */
export const ERROR_STATUS = {
  validation_error: 400,
  invalid_local_time: 400,
  invalid_card: 400,
  max_per_order_exceeded: 400,
  unsupported_media_type: 400,
  unauthenticated: 401,
  payment_declined: 402,
  forbidden: 403,
  not_found: 404,
  email_taken: 409,
  slug_taken: 409,
  already_member: 409,
  last_owner: 409,
  no_ticket_types: 409,
  event_cancelled: 409,
  quantity_below_sold: 409,
  sold_out: 409,
  sales_closed: 409,
  idempotency_conflict: 409,
  invalid_order_state: 409,
  already_refunded: 409,
  ticket_checked_in: 409,
  not_sold_out: 409,
  already_on_waitlist: 409,
  already_checked_in: 409,
  ticket_void: 409,
  payload_too_large: 413,
  rate_limited: 429,
  internal_error: 500,
} as const satisfies Record<string, ContentfulStatusCode>;

export type ErrorCode = keyof typeof ERROR_STATUS;

/** An expected API failure. Routes throw it; the app's error handler renders it. */
export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly status: ContentfulStatusCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = ERROR_STATUS[code];
  }
}

export type ErrorBody = { error: { code: ErrorCode; message: string } };

export function errorBody(code: ErrorCode, message: string): ErrorBody {
  return { error: { code, message } };
}
12:export function parseId(value: string | undefined): string | null {
13-  return value !== undefined && idSchema.safeParse(value).success ? value.toLowerCase() : null;
14-}
15-
16-/** Emails are compared case-insensitively, so they are stored lowercase. */
17-export const emailSchema = z
18-  .string()
  if (!validKey) {
    throw new ApiError(
      "validation_error",
      "Idempotency-Key header must be 1 to 255 printable ASCII characters.",
    );
  }
  if (!body.ok) throw body.error;

  const result = await createOrder({
    eventId: event.id,
    buyer: c.var.user,
    idempotencyKey: validKey,
    lines: body.data.items,
  });
  if (!result.ok) throw failure(result.code);
  return created(result.json);
});

/**
 * 404 unless the caller may see the `:orderId` Order; 403 if they may see it but it isn't
 * theirs (Members whose Event Scope covers it). Runs before the body is read: 404 → 403 → 400.
 */
async function ownOrderId(c: Context<AuthEnv>): Promise<string> {
  const orderId = parseId(c.req.param("orderId"));
  const access = orderId ? await orderAccess(c.var.user.id, orderId) : null;
  if (!orderId || !access) throw new ApiError("not_found", "Order not found.");
  if (access !== "buyer") throw new ApiError("forbidden", "Only the buyer can do this.");
  return orderId;
}

// Any parseable body without a card the processor knows (no body, 
… [1218 more characters truncated]
```

</details>

**Tool call: `write`**

```json
{
  "path": "/Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist/src/lib/waitlist/waitlist.ts",
  "content": "import { db } from \"../../db/client.ts\";\n\nexport type JoinWaitlistFailure = \"not_found\" | \"sales_closed\" | \"already_on_waitlist\" | \"not_sold_out\";\n\nexport type JoinWaitlistResult =\n  { ok: true; position: number } | { ok: false; code: JoinWaitlistFailure };\n\n/**\n * The caller joins a sold-out Ticket Type's Waitlist at the back, in one transaction:\n *\n * 1. The event must be published (FOR SHARE, so it can't be cancelled meanwhile) and own\n *    the ticket type (404), and must not have started (409 `sales_closed`).\n * 2. `expire_overdue_orders` locks the event's ticket types in id order and releases\n *    overdue holds (which may promote people already waiting), so `remaining` is real.\n * 3. Under that lock: a second join is `already_on_waitlist`, units left are\n *    `not_sold_out`. The lock also orders `seq` by commit, so concurrent joiners get\n *    distinct positions, and Promotion never sees the line change under it.\n */\nexport async function joinWaitlist(\n  eventId: string,\n  ticketTypeId: string,\n  userId: string,\n): Promise<JoinWaitlistResult> {\n  return db().begin(async (tx): Promise<JoinWaitlistResult> => {\n    const [event] = await tx<{ status: string; started: boolean }[]>`\n      SELECT status, starts_at <= now() AS started FROM events\n      WHERE id = ${eventId} FOR SHARE`;\n    if (event?.status !== \"published\") return { ok: false, code: \"not_found\" };\n    const [owned] = await tx`\n      SELECT 1 FROM ticket_types WHERE id = ${ticketTypeId} AND event_id = ${eventId}`;\n    if (!owned) return { ok: false, code: \"not_found\" };\n    if (event.started) return { ok: false, code: \"sales_closed\" };\n\n    await tx`SELECT expire_overdue_orders(${eventId})`;\n    const [ticketType] = await tx<{ remaining: number }[]>`\n      SELECT quantity - sold - held AS remaining FROM ticket_types\n      WHERE id = ${ticketTypeId} FOR UPDATE`;\n    if (!ticketType) throw new Error(\"ticket type disappeared under lock\");\n    const [joined] = await tx<{ seq: string }[]>`\n      SELECT seq FROM waitlist_entries\n      WHERE ticket_type_id = ${ticketTypeId} AND user_id = ${userId}`;\n    if (joined) return { ok: false, code: \"already_on_waitlist\" };\n    if (ticketType.remaining > 0) return { ok: false, code: \"not_sold_out\" };\n\n    const [entry] = await tx<{ position: number }[]>`\n      WITH inserted AS (\n        INSERT INTO waitlist_entries (ticket_type_id, user_id)\n        VALUES (${ticketTypeId}, ${userId})\n        RETURNING seq)\n      SELECT (SELECT count(*) FROM waitlist_entries WHERE ticket_type_id = ${ticketTypeId})::integer\n        + 1 AS position\n      FROM inserted`;\n    if (!entry) throw new Error(\"waitlist insert returned no row\");\n    return { ok: true, position: entry.position };\n  });\n}\n\n/**\n * The caller leaves the line; false if they weren't on it (or the ticket type isn't the\n * event's). The ticket type row is locked first, as Promotion does, so a leave never\n * removes someone from under a Promotion in progress.\n */\nexport async function leaveWaitlist(\n  eventId: string,\n  ticketTypeId: string,\n  userId: string,\n): Promise<boolean> {\n  return db().begin(async (tx) => {\n    const [owned] = await tx`\n      SELECT 1 FROM ticket_types WHERE id = ${ticketTypeId} AND event_id = ${eventId}\n      FOR UPDATE`;\n    if (!owned) return false;\n    const deleted = await tx`\n      DELETE FROM waitlist_entries\n      WHERE ticket_type_id = ${ticketTypeId} AND user_id = ${userId}\n      RETURNING id`;\n    return deleted.length === 1;\n  });\n}\n\n/** The caller's 1-based place in line, or null if they aren't on it. */\nexport async function waitlistPosition(\n  eventId: string,\n  ticketTypeId: string,\n  userId: string,\n): Promise<number | null> {\n  const [row] = await db()<{ position: number }[]>`\n    SELECT (\n      SELECT cou
… [381 more characters truncated]
```

<details><summary>Tool result</summary>

```
Created file successfully: src/lib/waitlist/waitlist.ts
```

</details>

<details><summary>Thinking</summary>

I'm checking the position count: the outer select's count won't see the row being inserted, so adding one is correct, since every existing entry has a smaller sequence number. I can also drop the unused `seq: string` type and reduce the query to `SELECT 1 FROM waitlist_entries`.

I'm checking whether the position read should expire overdue orders first, since the sweeper runs only every second and a promoted order could be stale until then. The ticket type reads already do this, so I'll add the same conditional expiry to the waitlist position read for consistency.

</details>

**Tool call: `shell`**

```sh
python3 - <<'EOF'
p='src/lib/waitlist/waitlist.ts'
s=open(p).read()
s=s.replace('''    const [joined] = await tx<{ seq: string }[]>`
      SELECT seq FROM waitlist_entries''','''    const [joined] = await tx`
      SELECT 1 FROM waitlist_entries''')
s=s.replace('''/** The caller's 1-based place in line, or null if they aren't on it. */
export async function waitlistPosition(
  eventId: string,
  ticketTypeId: string,
  userId: string,
): Promise<number | null> {
  const [row] = await db()<{ position: number }[]>`''','''/**
 * The caller's 1-based place in line, or null if they aren't on it. Overdue holds of the
 * event are released first, as for ticket type reads (ADR 0001), so a Promotion they owe
 * has happened.
 */
export async function waitlistPosition(
  eventId: string,
  ticketTypeId: string,
  userId: string,
): Promise<number | null> {
  const sql = db();
  await sql`
    SELECT expire_overdue_orders(${eventId})
    WHERE EXISTS (
      SELECT 1 FROM orders
      WHERE event_id = ${eventId} AND status = 'pending' AND expires_at <= now())`;
  const [row] = await sql<{ position: number }[]>`''')
open(p,'w').write(s)
EOF
```

<details><summary>Tool result</summary>

```
(no output, exit code 0)
```

</details>

**Tool call: `write`**

```json
{
  "path": "/Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist/src/routes/waitlist.ts",
  "content": "import type { Context } from \"hono\";\nimport { Hono } from \"hono\";\nimport { ApiError, type ErrorCode } from \"../lib/http/errors.ts\";\nimport { type AuthEnv, requireAuth } from \"../lib/http/require-auth.ts\";\nimport {\n  joinWaitlist,\n  type JoinWaitlistFailure,\n  leaveWaitlist,\n  waitlistPosition,\n} from \"../lib/waitlist/waitlist.ts\";\nimport { parseId } from \"../lib/validation.ts\";\n\n/** A Ticket Type's Waitlist, for the caller. Every route needs a token. */\nexport const waitlistRoutes = new Hono<AuthEnv>();\n\nconst PATH = \"/events/:eventId/ticket-types/:ticketTypeId/waitlist\";\n\nconst JOIN_FAILURES: Record<JoinWaitlistFailure, [ErrorCode, string]> = {\n  not_found: [\"not_found\", \"Ticket type not found.\"],\n  sales_closed: [\"sales_closed\", \"The event has started.\"],\n  already_on_waitlist: [\"already_on_waitlist\", \"You are already on this waitlist.\"],\n  not_sold_out: [\"not_sold_out\", \"Tickets are still available.\"],\n};\n\n/** The `:eventId` and `:ticketTypeId` params; a malformed id is 404. */\nfunction ids(c: Context<AuthEnv>): { eventId: string; ticketTypeId: string } {\n  const eventId = parseId(c.req.param(\"eventId\"));\n  const ticketTypeId = parseId(c.req.param(\"ticketTypeId\"));\n  if (!eventId || !ticketTypeId) throw new ApiError(\"not_found\", \"Ticket type not found.\");\n  return { eventId, ticketTypeId };\n}\n\nconst notOnList = () => new ApiError(\"not_found\", \"You are not on this waitlist.\");\n\nwaitlistRoutes.post(PATH, requireAuth, async (c) => {\n  const { eventId, ticketTypeId } = ids(c);\n  const result = await joinWaitlist(eventId, ticketTypeId, c.var.user.id);\n  if (!result.ok) {\n    const [code, message] = JOIN_FAILURES[result.code];\n    throw new ApiError(code, message);\n  }\n  return c.json({ position: result.position }, 201);\n});\n\nwaitlistRoutes.delete(PATH, requireAuth, async (c) => {\n  const { eventId, ticketTypeId } = ids(c);\n  if (!(await leaveWaitlist(eventId, ticketTypeId, c.var.user.id))) throw notOnList();\n  return c.body(null, 204);\n});\n\nwaitlistRoutes.get(`${PATH}/me`, requireAuth, async (c) => {\n  const { eventId, ticketTypeId } = ids(c);\n  const position = await waitlistPosition(eventId, ticketTypeId, c.var.user.id);\n  if (position === null) throw notOnList();\n  return c.json({ position });\n});\n"
}
```

<details><summary>Tool result</summary>

```
Created file successfully: src/routes/waitlist.ts
```

</details>

**Tool call: `shell`**

```sh
python3 - <<'EOF'
p='src/app.ts'
s=open(p).read()
s=s.replace('''import { ticketTypeRoutes } from "./routes/ticket-types.ts";
''','''import { ticketTypeRoutes } from "./routes/ticket-types.ts";
import { waitlistRoutes } from "./routes/waitlist.ts";
''')
s=s.replace('''  app.route("/api", orderRoutes);
''','''  app.route("/api", orderRoutes);
  app.route("/api", waitlistRoutes);
''')
open(p,'w').write(s)
EOF
grep -rn "sold_out\|not_sold_out" src/lib/http/*.ts | head -3; bun typecheck 2>&1 | tail -20
```

<details><summary>Tool result</summary>

```
src/lib/http/errors.ts:24:  sold_out: 409,
src/lib/http/errors.ts:30:  not_sold_out: 409,
$ bun check
✓ No type errors in 93 files [82.06ms]
```

</details>

<details><summary>Thinking</summary>

I'm checking whether the `connection` option with the custom GUC passes postgres.js types, and the typecheck already passed. Next I'll rebuild the stack and run the tests. The stack is running with ORDER_HOLD_SECONDS=2, which should satisfy the ±5s window on the promoted-hold test, but the "makes cancel promote and pay" test needs payment within 2 seconds, which is tight, and I'm also wondering about the concurrency test.

The orders-expiry tests only run when the hold is 5 seconds or less, so the normal run uses the 600-second default. That means the waitlist tests need the default hold too, since a 2-second hold could expire during setup and promote before the cancels. I'll restart the stack with the default hold and put the expiry-promotion test in its own describe gated on a hold of 5 or less.

</details>

### 🤖 Assistant · 19:57:37Z

Typecheck passes. Restarting the stack with the default hold to run the waitlist tests.

**Tool call: `shell`**

```sh
WEBHOOK_ALLOWED_HOSTS=host.docker.internal WEBHOOK_RETRY_BASE_SECONDS=0.5 bun run start 2>&1 | tail -2; cat package.json | grep -A15 '"scripts"'
```
```json
{
  "timeout": 300000
}
```

<details><summary>Tool result</summary>

```
Container gh-12-waitlist-db-1 Healthy 
 Container gh-12-waitlist-api-1 Healthy 
  "scripts": {
    "logs": "docker compose logs --follow api",
    "reset": "docker compose down --volumes",
    "start": "docker compose up --build --detach --wait",
    "stop": "docker compose down",
    "test": "bun --bun vitest run",
    "test:integration": "bun --bun vitest run --config vitest.integration.config.ts",
    "typecheck": "bun check",
    "verify": "bun run verify:checks && bun run test && bun run test:integration",
    "verify:checks": "bun typecheck && bun lint && bun fmt --check"
  },
  "dependencies": {
    "hono": "^4.13.23",
    "postgres": "^4.2.0",
    "zod": "^4.6.7"
  },
```

</details>

**Tool call: `shell`**

```sh
GATEHOUSE_URL=http://localhost:8106 bun run test:integration src/waitlist.integration.test.ts 2>&1 | tail -60
```
```json
{
  "timeout": 300000
}
```

<details><summary>Tool result</summary>

```
$ bun --bun vitest run --config vitest.integration.config.ts src/waitlist.integration.test.ts

 RUN  v5.1.2 /Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist


 Test Files  1 passed (1)
      Tests  20 passed (20)
   Start at  14:57:51
   Duration  8.50s (tests 99%)
```

</details>

<details><summary>Thinking</summary>

All 20 tests pass on the first run, and the promotion test confirms the GUC setting works. Next I'm adding three tests: an expiry-promotion test that holds for up to five seconds, a webhook test for `waitlist.promoted` that I'll build on the existing delivery helpers, and a concurrent refunds test.

I'm checking the race test and noting that it already covers cancellations, so no extra test is needed there. Next I'll commit this green slice and push it.

</details>

### 🤖 Assistant · 19:57:59Z

All 20 pass. Committing this slice, then adding the webhook and expiry tests.

**Tool call: `shell`**

```sh
bun lint 2>&1 | tail -15; bun fmt 2>&1 | tail -3; git log -3 --format='%B' | grep -i "co-authored\|attribution\|🤖" | head -3
```

<details><summary>Tool result</summary>

```
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
100 |     expect(page.items).toHaveLength(2);
</source>
</warning>
<warning file="src/webhooks.integration.test.ts" line="103" column="13" rule="@typescript-eslint/no-unsafe-type-assertion">
Unsafe type assertion: type '{ items: unknown[]; }' is more narrow than the original type.
<source>
101 |     const second = await listWebhooks(orgId, owner.token, `?limit=2&cursor=${page.next_cursor}`);
102 |     expect(second.body).toMatchObject({ next_cursor: null });
103 |     expect((second.body as { items: unknown[] }).items).toHaveLength(1);
                  ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
104 |     expect((await listWebhooks(orgId, owner.token, "?cursor=junk")).status).toBe(400);
</source>
</warning>
Linted 93 files [123.73ms]
src/routes/waitlist.ts
src/waitlist.integration.test.ts
Formatted 3 files, 96 unchanged [5.43ms]
Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

</details>

**Tool call: `shell`**

```sh
bun lint 2>&1 | grep -E "^<(warning|error)" | grep -E "waitlist|ticket-types|cancel-order|refund-order|client" ; bun lint 2>&1 | grep -c "<error"
```

<details><summary>Tool result</summary>

```
<warning file="src/waitlist.integration.test.ts" line="137" column="45" rule="@typescript-eslint/no-unsafe-type-assertion">
<error file="src/waitlist.integration.test.ts" line="396" column="12" rule="@typescript-eslint/require-array-sort-compare">
1
```

</details>

**Tool call: `shell`**

```sh
sed -n 130,140p src/waitlist.integration.test.ts; sed -n 392,398p src/waitlist.integration.test.ts
```

<details><summary>Tool result</summary>

```
const users = await Promise.all(Array.from({ length: 20 }, () => registeredUser()));

    const responses = await Promise.all(
      users.map((user) => joinWaitlist(eventId, ticketTypeId, user.token)),
    );

    expect(responses.map((r) => r.status)).toEqual(users.map(() => 201));
    const positions = responses.map((r) => (r.body as { position: number }).position);
    expect(positions.toSorted((a, b) => a - b)).toEqual(users.map((_, i) => i + 1));
  });

    // The late joiners are the whole line now, in positions 1 to 5.
    const positions = await Promise.all(
      lateJoiners.map((u) => positionOf(sale.eventId, sale.ticketTypeId, u.token)),
    );
    expect(positions.toSorted()).toEqual([1, 2, 3, 4, 5]);
  });
```

</details>

**Tool call: `shell`**

```sh
python3 - <<'EOF'
p='src/waitlist.integration.test.ts'
s=open(p).read()
s=s.replace('''    const positions = responses.map((r) => (r.body as { position: number }).position);''','''    const positions = responses.map((r) => positionBody.parse(r.body).position);''')
s=s.replace('''    expect(positions.toSorted()).toEqual([1, 2, 3, 4, 5]);''','''    expect(positions.toSorted((a, b) => (a ?? 0) - (b ?? 0))).toEqual([1, 2, 3, 4, 5]);''')
s=s.replace('''  myTickets,
  positionOf,''','''  myTickets,
  positionBody,
  positionOf,''')
open(p,'w').write(s)
EOF
bun fmt >/dev/null; bun lint 2>&1 | grep -E "^<(warning|error)" | grep -E "waitlist"; bun typecheck | tail -1
```

<details><summary>Tool result</summary>

```
Formatted 0 files, 99 unchanged [5.94ms]
$ bun check
✓ No type errors in 93 files [56.16ms]
```

</details>

**Tool call: `shell`**

```sh
git add -A && git commit -q -m "Add the waitlist and promote from it on every Release

Join, leave and position routes; promote_from_waitlist fills a ticket type's
remaining units from the line in the transaction of each cancel, expiry,
refund and quantity raise.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" && git push -q -u origin 12-waitlist 2>&1 | tail -2; git log --oneline -1
```

<details><summary>Tool result</summary>

```
remote:      https://github.com/jakegoodmandev/gatehouse/pull/new/12-waitlist        
remote: 
097b258 Add the waitlist and promote from it on every Release
```

</details>

### 🤖 Assistant · 19:58:16Z

Now webhook and expiry tests. Let me look at the delivery test patterns.

**Tool call: `shell`**

```sh
cat src/test/webhooks.ts | head -60; cat src/test/receiver.ts | sed -n 1,80p; grep -n "order.paid" -B5 -A30 src/webhook-delivery.integration.test.ts | head -80
```

<details><summary>Tool result</summary>

```
import { z } from "zod";
import { jsonRequest } from "./auth.ts";
import { api } from "./http.ts";
import { authed } from "./orgs.ts";

export const createWebhook = (orgId: string, token: string, body: unknown) =>
  api(`/api/orgs/${orgId}/webhooks`, jsonRequest("POST", body, token));

export const listWebhooks = (orgId: string, token: string, query = "") =>
  api(`/api/orgs/${orgId}/webhooks${query}`, authed(token));

export const deleteWebhook = (orgId: string, webhookId: string, token: string) =>
  api(`/api/orgs/${orgId}/webhooks/${webhookId}`, { method: "DELETE", ...authed(token) });

export const listDeliveries = (orgId: string, webhookId: string, token: string, query = "") =>
  api(`/api/orgs/${orgId}/webhooks/${webhookId}/deliveries${query}`, authed(token));

export const webhookBody = z.object({
  webhook: z.object({
    id: z.string(),
    url: z.string(),
    events: z.array(z.string()),
    created_at: z.string(),
  }),
  secret: [redacted],
});

/** A public-looking URL that is never contacted in tests that don't deliver. */
export const PUBLIC_URL = "https://93.184.215.14/hooks";
import { createHmac } from "node:crypto";

/** One request the receiver got. */
export type Received = {
  at: number;
  headers: Headers;
  text: string;
  body: { id: string; type: string; created_at: string; data: Record<string, unknown> };
};

/**
 * Webhook deliveries need a stack that can reach this process: start it with
 * `WEBHOOK_ALLOWED_HOSTS=host.docker.internal` (and a short `WEBHOOK_RETRY_BASE_SECONDS`)
 * and run the tests with the same variables.
 */
export const RECEIVER_HOST = "host.docker.internal";
export const canDeliver = (process.env.WEBHOOK_ALLOWED_HOSTS ?? "")
  .toLowerCase()
  .split(",")
  .map((host) => host.trim())
  .includes(RECEIVER_HOST);
export const retryBaseSeconds = Number(process.env.WEBHOOK_RETRY_BASE_SECONDS ?? 2);

/**
 * An HTTP receiver on the host. `respond` picks each response (default 200). `url(path)`
 * is how the API container reaches it.
 */
export function startReceiver(
  respond: (request: Received) => Response | Promise<Response> = () => new Response("ok"),
) {
  const received: Received[] = [];
  const server = Bun.serve({
    port: 0,
    hostname: "0.0.0.0",
    async fetch(request) {
      const text = await request.text();
      const entry: Received = {
        at: Date.now(),
        headers: request.headers,
        text,
        body: JSON.parse(text),
      };
      received.push(entry);
      return respond(entry);
    },
  });
  return {
    received,
    url: (path = "/hook") => `http://${RECEIVER_HOST}:${server.port}${path}`,
    stop: () => server.stop(true),
    /** Waits until `count` requests arrived, or throws after `timeoutMs`. */
    async waitFor(count: number, timeoutMs = 10_000): Promise<Received[]> {
      const deadline = Date.now() + timeoutMs;
      while (received.length < count) {
        if (Date.now() > deadline) throw new Error(`received ${received.length} of ${count}`);
… [3895 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I'm planning webhook tests in waitlist.integration.test.ts. For a paid promotion, I want waitlist.promoted to carry data.order matching the order from myOrders in full, and only that event when subscribed to both. For a free promotion, I expect both waitlist.promoted and order.paid with status paid, and no codes. Then I'll move on to the expiry cases.

I'm also writing the expiry tests, gated on holdSeconds being 5 or less. One covers a promoted order expiring and the next one getting promoted, and the other covers a held order expiring and promoting through the sweeper without any read.

</details>

**Tool call: `shell`**

```sh
python3 - <<'EOF'
p='src/waitlist.integration.test.ts'
s=open(p).read()
s=s.replace('''import { describe, expect, it } from "vitest";''','''import { afterEach, describe, expect, it } from "vitest";''')
s=s.replace('''import { orgWithOwner } from "./test/orgs.ts";''','''import { orgWithOwner } from "./test/orgs.ts";
import { canDeliver, startReceiver } from "./test/receiver.ts";''')
s=s.replace('''} from "./test/waitlist.ts";
''','''} from "./test/waitlist.ts";
import { createWebhook } from "./test/webhooks.ts";

const holdSeconds = Number(process.env.ORDER_HOLD_SECONDS ?? 600);
''',1)
s=s.replace('''    const holdMs = Date.parse(promoted?.expires_at ?? "") - before;
    const holdSeconds = Number(process.env.ORDER_HOLD_SECONDS ?? 600);
''','''    const holdMs = Date.parse(promoted?.expires_at ?? "") - before;
''')
s+='''
const receivers: ReturnType<typeof startReceiver>[] = [];
afterEach(async () => {
  await Promise.all(receivers.splice(0).map((r) => r.stop()));
});

/** A receiver subscribed to `events` on the org's webhooks. */
async function subscribed(orgId: string, token: string, events: string[]) {
  const receiver = startReceiver();
  receivers.push(receiver);
  const response = await createWebhook(orgId, token, { url: receiver.url(), events });
  if (response.status !== 201) throw new Error(`create webhook failed: ${response.status}`);
  return receiver;
}

describe.runIf(canDeliver)("promotion webhooks", () => {
  it("fires waitlist.promoted with the promoted order", async () => {
    const { owner, orgId, eventId, ticketTypeId, buyer, heldOrderId } = await soldOut({
      price_cents: 1500,
    });
    const receiver = await subscribed(orgId, owner.token, ["waitlist.promoted", "order.paid"]);
    const [first] = await waitingUsers(eventId, ticketTypeId, 1);
    if (!first) throw new Error("expected a user");

    expect((await cancelOrder(heldOrderId, buyer.token)).status).toBe(200);

    const [received] = await receiver.waitFor(1);
    const [order] = await myOrders(first.token);
    expect(received?.body).toMatchObject({ type: "waitlist.promoted", data: { order } });
    expect(received?.body.data).toEqual({ order });
    await Bun.sleep(500);
    expect(receiver.received).toHaveLength(1);
  });

  it("fires waitlist.promoted and order.paid for a free promotion, without ticket codes", async () => {
    const { owner, orgId, eventId, ticketTypeId, buyer } = await onSale({
      price_cents: 0,
      quantity: 1,
    });
    const paid = await paidOrder(eventId, buyer.token, oneLine(ticketTypeId));
    const receiver = await subscribed(orgId, owner.token, ["waitlist.promoted", "order.paid"]);
    const [first] = await waitingUsers(eventId, ticketTypeId, 1);
    if (!first) throw new Error("expected a user");

    const refunded = await refund(orgId, paid.order.id, owner.token, {
      ticket_ids: idsOf(paid.tickets),
    });
    expect(refunded.status).toBe(201);

    const received = await receiver.waitFor(2);
    const [order] = await myOrders(first.token);
    expect(order?.status).toBe("paid");
    expect(received.map((r) => r.body.type).toSorted()).toEqual([
      "order.paid",
      "waitlist.promoted",
    ]);
    for (const r of received) expect(r.body.data).toEqual({ order });
    const [ticket] = await myTickets(first.token);
    for (const r of received) expect(r.text).not.toContain(ticket?.code);
  });
});

// Needs a stack started with a short hold, e.g.
// `ORDER_HOLD_SECONDS=2 bun run start` and the same variable for the test run.
describe.runIf(holdSeconds <= 5)("promotion on expiry", () => {
  it("promotes when a hold expires, and again when the promoted order expires", async () => {
    const { eventId, ticketTypeId } = await soldOut();
    const [first, second] = await waitingUsers(eventId, ticketTypeId, 2);
    if (!first || !second) throw new Error("expected two users");

    // The sweeper expires the hold without anyone reading the event.
    await Bun.sleep((holdSeconds + 2) * 1000);
    exp
… [1495 more characters truncated]
```
```json
{
  "timeout": 300000
}
```

<details><summary>Tool result</summary>

```
Formatted 0 files, 99 unchanged [7.56ms]
$ bun check
✓ No type errors in 93 files [73.11ms]
$ bun --bun vitest run --config vitest.integration.config.ts src/waitlist.integration.test.ts

 RUN  v5.1.2 /Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist


 Test Files  1 passed (1)
      Tests  22 passed | 2 skipped (24)
   Start at  14:58:38
   Duration  10.37s (tests 99%)
```

</details>

<details><summary>Thinking</summary>

The webhook data check came back matching: the SQL JSON equals toOrder. Next I'm looking at the second expiry test, where a late joiner gets position 1 after the first entrant is promoted and remaining drops to 0, which looks right. Then I'll run the expiry and orders-expiry tests against the stack with ORDER_HOLD_SECONDS set to 2.

</details>

### 🤖 Assistant · 19:58:48Z

Now the short-hold run for the expiry tests.

**Tool call: `shell`**

```sh
ORDER_HOLD_SECONDS=2 WEBHOOK_ALLOWED_HOSTS=host.docker.internal WEBHOOK_RETRY_BASE_SECONDS=0.5 bun run start 2>&1 | tail -1; GATEHOUSE_URL=http://localhost:8106 ORDER_HOLD_SECONDS=2 bun run test:integration src/waitlist.integration.test.ts src/orders-expiry.integration.test.ts -t "expiry|expire" 2>&1 | tail -30
```
```json
{
  "timeout": 300000
}
```

<details><summary>Tool result</summary>

```
Container gh-12-waitlist-api-1 Healthy 
(8 matching properties omitted from actual)

- Expected
+ Received

  [
    {
-     "status": "pending",
+     "status": "expired",
    },
  ]

 ❯ src/waitlist.integration.test.ts:497:42
    495|     await Bun.sleep((holdSeconds + 2) * 1000);
    496|     expect(await myOrders(first.token)).toMatchObject([{ status: "expi…
    497|     expect(await myOrders(second.token)).toMatchObject([{ status: "pen…
       |                                          ^
    498|     expect(await positionOf(eventId, ticketTypeId, second.token)).toBe…
    499|     expect(await remainingOf(eventId, ticketTypeId)).toBe(0);

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed | 1 passed (2)
      Tests  1 failed | 8 passed | 22 skipped (31)
   Start at  14:58:57
   Duration  22.10s (tests 100%)

error: "vitest" exited with code 1
error: script "test:integration" exited with code 1
```

</details>

<details><summary>Thinking</summary>

I'm working out the timing: with a 2-second hold, the second sleep of 4 seconds overshoots, so the second order would have already expired by the time it's checked. I'll replace the fixed sleeps with polling until the expected state appears.

I'm going to write a polling helper, then restructure the test to wait for the first order to show up, check the second order's position, wait for the second order to appear, and confirm the first has expired.

</details>

### 🤖 Assistant · 19:59:19Z

Test timing bug (a 4s sleep outlasts a 2s hold). Switching to polling.

**Tool call: `shell`**

```sh
python3 - <<'EOF'
p='src/waitlist.integration.test.ts'
s=open(p).read()
old=s[s.index('''    // The sweeper expires the hold without anyone reading the event.'''):s.index('''  it("promotes before a waitlist join reads remaining"''')]
s=s.replace(old,'''    // The sweeper expires the hold without anyone reading the event.
    const [promoted] = await ordersOnceThere(first.token);
    expect(promoted?.status).toBe("pending");
    expect(await positionOf(eventId, ticketTypeId, second.token)).toBe(1);

    const [next] = await ordersOnceThere(second.token);
    expect(next?.status).toBe("pending");
    expect(await myOrders(first.token)).toMatchObject([{ status: "expired" }]);
    expect(await positionOf(eventId, ticketTypeId, second.token)).toBeNull();
  });

''')
s=s.replace('''// Needs a stack started with a short hold''','''/** The caller's orders once they have any, polling for up to three holds. */
async function ordersOnceThere(token: string) {
  const deadline = Date.now() + holdSeconds * 3000;
  for (;;) {
    const orders = await myOrders(token);
    if (orders.length > 0 || Date.now() > deadline) return orders;
    await Bun.sleep(100);
  }
}

// Needs a stack started with a short hold''')
open(p,'w').write(s)
EOF
bun fmt >/dev/null; GATEHOUSE_URL=http://localhost:8106 ORDER_HOLD_SECONDS=2 bun run test:integration src/waitlist.integration.test.ts -t "expiry" 2>&1 | tail -6
```
```json
{
  "timeout": 300000
}
```

<details><summary>Tool result</summary>

```
Formatted 0 files, 99 unchanged [9.66ms]

 Test Files  1 passed (1)
      Tests  2 passed | 22 skipped (24)
   Start at  14:59:28
   Duration  6.99s (tests 99%)
```

</details>

<details><summary>Thinking</summary>

Now I'm updating DECISIONS.md: dropping the "Refunds don't promote yet" bullet and adding a few new decisions about waitlist ordering, join-check order, the 404 behavior for leave and me on missing or unpublished events, and the shape of the promoted payload.

I'm going through the rest of the DECISIONS.md updates, checking which entries to skip and which still belong, and then I'll open the file to see where the new bullets fit.

</details>

### 🤖 Assistant · 19:59:35Z

Expiry tests pass. Now DECISIONS.md.

**Tool call: `shell`**

```sh
sed -n 20,70p DECISIONS.md
```

<details><summary>Tool result</summary>

```
- **Lists are ordered by `(created_at, id)`.** The cursor is the last item's key plus the list it came from (endpoint and tenant), HMAC-SHA256-signed with a server key stored in the database (so cursors survive restarts), and a cursor that fails the signature check, or came from a different list, gives 400 `validation_error`.
- **`limit` must be a plain integer.** Values like `1.5`, `1e3` or `abc` give 400 `validation_error`, like `limit < 1`.

## Inventory and orders

- **Prices are locked in when the order is created.** Each Order Item stores `unit_price_cents` at creation, and payment charges exactly the `total_cents` returned then, even if the Ticket Type's price changed during the Hold. Each Ticket copies its item's price, and refunds add up those Ticket prices.
- **Holds are enforced by counters (ADR 0001).** Each Ticket Type's `held` and `sold` counters decide every claim, and `remaining = quantity − sold − held`. Because `held` doesn't drop by itself at `expires_at`, every claim, waitlist join and ticket type read first expires that ticket type's overdue orders in the same transaction. A sweeper handles the rest.
- **State changes are explicit.** Order and Ticket statuses change only through named transitions listed in one place per entity. Each transition is a conditional update (`WHERE status = <from>`), so an illegal or racing transition fails with `invalid_order_state` (or the matching ticket code) and never overwrites. Paying and cancelling also require `expires_at > now()`, so an overdue order that still shows `pending` gets 409.
- **Event cancellation refunds one order at a time.** Each `paid` or `partially_refunded` order gets one `refund` ledger entry and one `order.refunded` webhook, covering all of its tickets that aren't already void, checked-in ones included. The order ends `refunded`. Free paid orders get a 0-cent entry and the webhook as well, the same as a manual $0 refund.
- **Promotion ignores the sales window.** Every Release promotes the next person in line while the event is published and hasn't started, even after `sales_end`. `sales_closed` applies only to creating orders, and paying a promoted order needs only `pending` and not expired. After the event starts, released units go back to stock, which is closed by then.
- **Raising `quantity` is a Release.** New units promote people from the waitlist before they go on public sale.
- **Idempotency keys are scoped per user and per endpoint**, so order creation and refunds are separate keyspaces. The target (event or order) counts as part of the body, so reusing a key on a different target gives 409 `idempotency_conflict`. A replay returns the stored original status and body, even if the order has changed since.
- **Idempotency is settled inside the order transaction**, under an advisory lock on (user, endpoint, key); the route's earlier lookup only lets replays skip the event checks. Only successful responses are stored, in the same transaction as the order, so a failed
… [7576 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
python3 - <<'EOF'
p='DECISIONS.md'
s=open(p).read()
old='''- **Refunds don't promote from the waitlist yet.** Released units go straight back on sale until the waitlist ticket (#13) hooks into the release.
'''
assert old in s
s=s.replace(old,'')
anchor='''
## Tickets
'''
new='''
## Waitlist

- **Check order for joining:** 401 → 404 (bad id, event not published, or ticket type not the event's) → 409 `sales_closed` (event started) → 409 `already_on_waitlist` → 409 `not_sold_out`. Someone already in line gets `already_on_waitlist` even if units have since come free (which only happens after the event starts, when it is `sales_closed` first anyway).
- **Leave and `/waitlist/me` give 404 for anyone not in line**, whatever the event's state, including a bad id or a ticket type of another event. Leaving and rejoining puts you at the back.
- **Line order is a sequence taken under the ticket type's row lock**, not `created_at`. Joins, leaves and Promotion all lock the ticket type row, so concurrent joiners get distinct positions in commit order and the line never changes under a Promotion.
- **Promotion fills `remaining` from the line, rather than counting released units.** Each Release (cancel, expiry, refund, raising `quantity`) calls one plpgsql function, `promote_from_waitlist`, in its own transaction after releasing; it hands each free unit to the next person. So one unit promotes one person, and units go on public sale only once the line is empty.
- **A promoted order is an ordinary order** for one Ticket at the ticket type's current price, created at promotion and held for `ORDER_HOLD_SECONDS` from then. A free one is `paid` with its Ticket issued to the person's account email and name, and writes no ledger entry, like any free order.
- **`waitlist.promoted` carries `{order}`**, the promoted order as the API returns it. A free promotion also fires `order.paid` with the same `{order}`.
- **`/waitlist/me` releases overdue holds first**, as ticket type reads do, so a position never counts someone whose Promotion is owed by an expired hold.
'''
s=s.replace(anchor,new+anchor,1)
open(p,'w').write(s)
EOF
bun fmt >/dev/null; git add -A; git commit -q -m "Test promotion webhooks and expiry; record waitlist decisions

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"; git push -q 2>&1 | tail -1
```

<details><summary>Tool result</summary>

```
Formatted 0 files, 99 unchanged [9.77ms]
```

</details>

> _Context compacted._

<details><summary>Thinking</summary>

I'm confirming that the commit got pushed and that the "## Tickets" anchor was in DECISIONS, then I'll run the full suite on a fresh stack, do the code review, open the PR, and report back to main. Starting with git status and a check for that anchor.

</details>

**Tool call: `shell`**

```sh
git status --short; git log --oneline -3; grep -n "^## " DECISIONS.md
```

<details><summary>Tool result</summary>

```
d52a18d Test promotion webhooks and expiry; record waitlist decisions
097b258 Add the waitlist and promote from it on every Release
768000b Merge remote-tracking branch 'origin/09-expiry-cancel' into 12-waitlist
5:## Stack
19:## Pagination
24:## Inventory and orders
56:## Refunds and ledger
66:## Waitlist
76:## Tickets
82:## Auth
97:## Orgs and members
106:## Events
117:## Ticket types and publishing
128:## Webhooks
141:## Teams (Addendum A)
```

</details>

### 🤖 Assistant · 19:59:55Z

Committed and pushed. Now the full suite on a fresh stack with the short hold.

**Tool call: `shell`**

```sh
docker compose down -v 2>&1 | tail -1; ORDER_HOLD_SECONDS=2 WEBHOOK_ALLOWED_HOSTS=host.docker.internal WEBHOOK_RETRY_BASE_SECONDS=0.5 bun run start 2>&1 | tail -1; GATEHOUSE_URL=http://localhost:8106 ORDER_HOLD_SECONDS=2 WEBHOOK_ALLOWED_HOSTS=host.docker.internal WEBHOOK_RETRY_BASE_SECONDS=0.5 bun run verify 2>&1 | tail -25
```
```json
{
  "timeout": 600000
}
```

<details><summary>Tool result</summary>

```
Network gh-12-waitlist_default Removed 
 Container gh-12-waitlist-api-1 Healthy 
    361|     expect(await myOrders(first.token)).toHaveLength(0);

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/2]⎯

 FAIL  src/orders.integration.test.ts > POST /events/{eventId}/orders > holds inventory in a pending order with prices locked in
AssertionError: expected 2004 to be greater than 590000
 ❯ src/orders.integration.test.ts:31:20
     29|     // ORDER_HOLD_SECONDS defaults to 600.
     30|     const holdMs = new Date(order.expires_at).getTime() - before;
     31|     expect(holdMs).toBeGreaterThan(590_000);
       |                    ^
     32|     expect(holdMs).toBeLessThan(610_000);
     33|     expect(order.expires_at).toMatch(/Z$/);

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/2]⎯


 Test Files  2 failed | 18 passed (20)
      Tests  2 failed | 285 passed (287)
   Start at  15:00:06
   Duration  73.54s (tests 99%)

error: "vitest" exited with code 1
error: script "test:integration" exited with code 1
error: script "verify" exited with code 1
```

</details>

<details><summary>Thinking</summary>

The orders test still assumes the default 600 and was already there, so a short hold is fine for it. The waitlist test at line 361 is the one that will fail with a short hold, so I want to see what it does with that.

</details>

### 🤖 Assistant · 20:01:20Z

The orders failure is a known one: that test assumes the default 600s hold. Let me look at the waitlist failure.

**Tool call: `shell`**

```sh
GATEHOUSE_URL=http://localhost:8106 ORDER_HOLD_SECONDS=2 bun run test:integration src/waitlist.integration.test.ts 2>&1 | grep -B30 "361|" | head -50; sed -n 335,365p src/waitlist.integration.test.ts
```
```json
{
  "timeout": 300000
}
```

<details><summary>Tool result</summary>

```
$ bun --bun vitest run --config vitest.integration.config.ts src/waitlist.integration.test.ts

 RUN  v5.1.2 /Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist

 ❯ src/waitlist.integration.test.ts (24 tests | 1 failed | 2 skipped) 16206ms
   ❯ promotion (10)
     × stops once the event has started 5103ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/waitlist.integration.test.ts > promotion > stops once the event has started
AssertionError: expected 409 to be 200 // Object.is equality

- Expected
+ Received

- 200
+ 409

 ❯ src/waitlist.integration.test.ts:359:59
    357|
    358|     await Bun.sleep(5000);
    359|     expect((await cancelOrder(held, buyer.token)).status).toBe(200);
       |                                                           ^
    360|
    361|     expect(await myOrders(first.token)).toHaveLength(0);
    expect((await cancelOrder(promoted?.id ?? "", first.token)).status).toBe(200);

    expect(await myOrders(second.token)).toMatchObject([{ status: "pending" }]);
    // With the waitlist empty, the next release goes back on sale.
    const [next] = await myOrders(second.token);
    expect((await cancelOrder(next?.id ?? "", second.token)).status).toBe(200);
    expect(await remainingOf(eventId, ticketTypeId)).toBe(1);
  });

  it("stops once the event has started", async () => {
    const { owner, orgId } = await orgWithOwner();
    const eventId = await createdEventId(orgId, owner.token, {
      timezone: "Etc/UTC",
      starts_at_local: utcLocalIn(4),
      ends_at_local: utcLocalIn(3600),
    });
    const ticketTypeId = await createdTicketTypeId(orgId, eventId, owner.token, { quantity: 1 });
    expect((await eventAction(orgId, eventId, "publish", owner.token)).status).toBe(200);
    const buyer = await registeredUser("Buyer");
    const held = await createdOrderId(eventId, buyer.token, oneLine(ticketTypeId));
    const [first] = await waitingUsers(eventId, ticketTypeId, 1);
    if (!first) throw new Error("expected a user");

    await Bun.sleep(5000);
    expect((await cancelOrder(held, buyer.token)).status).toBe(200);

    expect(await myOrders(first.token)).toHaveLength(0);
    expect(await positionOf(eventId, ticketTypeId, first.token)).toBe(1);
    expect(await remainingOf(eventId, ticketTypeId)).toBe(1);
  });
```

</details>

<details><summary>Thinking</summary>

With a 2-second hold, it expires before the cancel runs, which is why it returns 409. The test's underlying point still holds, so I'll switch to a paid order and refund it instead, since refunds aren't tied to the hold timer. I'm checking whether paidOrder, refund, and idsOf are already available in the imports.

I'm checking the expectations next: whether the order status is set, and that the first entry has no orders with position 1 and one remaining.

</details>

<details><summary>Thinking</summary>

The 2s hold expires during the 5s sleep, so cancel returns 409. I'm switching the test to release through a refund of a paid order instead.

</details>

**Tool call: `shell`**

```sh
python3 - <<'EOF'
p='src/waitlist.integration.test.ts'
s=open(p).read()
old='''    const held = await createdOrderId(eventId, buyer.token, oneLine(ticketTypeId));
    const [first] = await waitingUsers(eventId, ticketTypeId, 1);
    if (!first) throw new Error("expected a user");

    await Bun.sleep(5000);
    expect((await cancelOrder(held, buyer.token)).status).toBe(200);
'''
new='''    // Paid rather than held, so the release doesn't depend on ORDER_HOLD_SECONDS.
    const paid = await paidOrder(eventId, buyer.token, oneLine(ticketTypeId));
    const [first] = await waitingUsers(eventId, ticketTypeId, 1);
    if (!first) throw new Error("expected a user");

    await Bun.sleep(5000);
    const refunded = await refund(orgId, paid.order.id, owner.token, {
      ticket_ids: idsOf(paid.tickets),
    });
    expect(refunded.status).toBe(201);
'''
assert old in s
s=s.replace(old,new)
open(p,'w').write(s)
EOF
bun fmt >/dev/null; bun typecheck | tail -1; bun lint 2>&1 | grep -E "^<(warning|error)" | grep waitlist
GATEHOUSE_URL=http://localhost:8106 ORDER_HOLD_SECONDS=2 bun run test:integration src/waitlist.integration.test.ts 2>&1 | tail -6
```
```json
{
  "timeout": 300000
}
```

<details><summary>Tool result</summary>

```
Formatted 0 files, 99 unchanged [10.08ms]
$ bun check
✓ No type errors in 93 files [82.89ms]

 Test Files  1 passed (1)
      Tests  22 passed | 2 skipped (24)
   Start at  15:01:47
   Duration  16.09s (tests 100%)
```

</details>

<details><summary>Thinking</summary>

Two tests got skipped, probably because the webhook path checks for WEBHOOK_ALLOWED_HOSTS in the environment. That env var was set in the earlier verify run, so it's not the cause this time. I'll bring up a fresh stack with default settings for the full verification, since the hidden suite runs with defaults.

</details>

### 🤖 Assistant · 20:02:04Z

Now the full `verify` on a fresh stack with the default hold, which is how the hidden suite runs it.

**Tool call: `shell`**

```sh
docker compose down -v 2>&1 | tail -1; WEBHOOK_ALLOWED_HOSTS=host.docker.internal WEBHOOK_RETRY_BASE_SECONDS=0.5 bun run start 2>&1 | tail -1; GATEHOUSE_URL=http://localhost:8106 WEBHOOK_ALLOWED_HOSTS=host.docker.internal WEBHOOK_RETRY_BASE_SECONDS=0.5 bun run verify 2>&1 | tail -8
```
```json
{
  "timeout": 600000
}
```

<details><summary>Tool result</summary>

```
Network gh-12-waitlist_default Removed 
 Container gh-12-waitlist-api-1 Healthy 
 RUN  v5.1.2 /Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist


 Test Files  19 passed | 1 skipped (20)
      Tests  276 passed | 11 skipped (287)
   Start at  15:02:14
   Duration  64.71s (tests 99%)
```

</details>

<details><summary>Thinking</summary>

The full suite is passing on the default run, and the short-hold run's only failure was the orders test, which was already failing before. Next I'll commit and push, then look for a code-review skill, probably under .claude/skills, and read it.

</details>

### 🤖 Assistant · 20:03:19Z

Green on a fresh stack. I'll commit, then run the code-review step.

**Tool call: `shell`**

```sh
git add -A && git commit -q -m "Release by refund in the started-event promotion test

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" && git push -q 2>&1 | tail -1; ls .claude/skills/; sed -n 1,200p .claude/skills/code-review/SKILL.md 2>/dev/null
```

<details><summary>Tool result</summary>

```
ask-matt
codebase-design
diagnosing-bugs
domain-modeling
grill-me
grill-with-docs
grilling
handoff
implement
implement-spec
improve-codebase-architecture
LICENSE-mattpocock-skills
pr
prototype
README.md
research
retro
setup-matt-pocock-skills
SOURCE-mattpocock-skills
tdd
teach
to-questionnaire
to-spec
to-tickets
triage
wait-what
wayfinder
wizard
work-ticket
writing-for-agents

Exit code: 1
```

</details>

**Tool call: `shell`**

```sh
grep -n -i "review" -A4 .claude/skills/work-ticket/SKILL.md; ls ~/.claude/skills ~/.config/opencode/skills 2>/dev/null | grep -i review
```

<details><summary>Tool result</summary>

```
3:description: "Implement one Gatehouse ticket end to end in this worktree: TDD at the HTTP seam, verify, self-review, open a PR, report to the orchestrator. Pass the GitHub issue number."
4-argument-hint: "<issue number>"
5-disable-model-invocation: true
6----
7-
--
28:3. Call the Skill tool with `code-review` on your diff and fix what it finds.
29-4. Push and open a PR against your branch's base. Call the Skill tool with `pr` for the body, and include `Closes #<n>`. **Never merge.**
30-5. Tell `main` (SendMessage to `main`): `PR #<pr> open for #<n>`, plus anything the orchestrator must know, such as spec conflicts, new decisions or follow-up tickets.
31-
32-## 4. Stay available
--
34:Wait for messages from `main`: spec-check findings and the user's review comments. Fix them, push, reply to each review thread, and report back to `main`. Do not start other tickets.
35-
36-Push to your branch after every green slice (WIP commits are fine), so another agent can resume if this session dies.
37-
38-If you're blocked (the spec is unclear, a dependency is missing, the environment is broken), message `main` straight away with a precise question. Don't guess on spec behaviour.

Exit code: 1
```

</details>

<details><summary>Thinking</summary>

No code-review skill is available, so I'll hand the review to the reviewer subagent, scoped to the diff from 768000b to HEAD and asking it to focus on concurrency. While it runs, I'll get the PR body ready by loading the pr skill.

</details>

### 🤖 Assistant · 20:03:27Z

There's no `code-review` skill installed here, so I'll use the reviewer subagent on the diff and load the `pr` skill while it runs.

**Tool call: `subagent`**

```json
{
  "agent": "reviewer",
  "description": "Review waitlist diff",
  "prompt": "Review the diff `git diff 768000b..HEAD` in /Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist (Gatehouse: Bun/Hono/Postgres ticketing API built for a hackathon; read AGENTS.md, SPEC.md waitlist section, GitHub issue #13 via `gh issue view 13`, and DECISIONS.md \"## Waitlist\").\n\nThe change adds a waitlist (join/leave/position routes in src/routes/waitlist.ts, lib in src/lib/waitlist/waitlist.ts, table db/schema/11-waitlist.sql) and a plpgsql `promote_from_waitlist` (db/schema/functions/waitlist.sql) called in the same transaction by every inventory Release: cancel (src/lib/orders/cancel-order.ts), expiry (`expire_overdue_orders` in db/schema/functions/orders.sql), refund (src/lib/refunds/refund-order.ts), and raising quantity (src/lib/events/ticket-types.ts). Hold seconds reach plpgsql through a per-connection GUC set in src/db/client.ts.\n\nFocus on, in priority order:\n1. Concurrency correctness: deadlocks from lock order (order row → ticket types in id order → waitlist entries), inventory invariant sold+held<=quantity, double promotion, lost positions, races between join/leave/promotion/expiry sweeper.\n2. Spec mismatches: error codes, status codes, check precedence (401→404→403→400→409), webhook payload shape, promoted order shape vs toOrder in src/lib/orders/orders.ts.\n3. Any 500 on malformed input.\n4. Missing test coverage for the acceptance criteria.\n\nDon't run the full test suite or modify files. Report only concrete findings with file:line and severity (blocker / should-fix / nit), concisely. No transcript."
}
```

<details><summary>Tool result</summary>

```
[subagent session ses_db831f301ffepUTQnFRKZnWbMU, see its own transcript]
The subagent is working in the background (sessionID: ses_db831f301ffepUTQnFRKZnWbMU). You will receive a <background-result kind="subagent"> message when it goes idle, and again after each later round of work.
DO NOT sleep, poll, proactively check on its progress, or duplicate this subagent's work.
Work on non-overlapping tasks, or briefly tell the user what you launched and end your response.
To send it follow-ups or change its instructions while it runs, call subagent again with this sessionID.
```

</details>

**Tool call: `skill`**

```json
{
  "id": "pr"
}
```

<details><summary>Tool result</summary>

````
<skill_content name="pr">
# Skill: pr

Use this template for writing the PR body:

```markdown
## Summary

<diagram, diff-sketch, or tree>

## Evidence

- **Before:** <screenshot/output/failing test run>
  **After:** <screenshot/output/passing test run>

## Merge Danger

**Door:** <one-way or two-way>

<optional: description>

**Blast Radius:** <one-word description>

<optional: potential ramifications of merge>
```

## Sections

Skip all preambles and keep prose brief. Use the user's domain language from `GLOSSARY.md`.

### Summary

Pick the smallest view that makes the key point clear.

- Show logic or an algorithm as pseudocode:

```text
on(save)
  if content is unchanged
    return cached result
  write new content
  return fresh result
```

- Show runtime control flow as a call tree:

```text
submitForm
  createSession
    persistPrompt
    launchAgent
  navigateToSession
```

- Show UI structure as a component tree, including state and module boundaries that matter:

```text
<SessionPage> (apps/example/src/routes/session.tsx)
  useSessionEvents()
  <SessionToolbar>
    <RunSkillButton> (packages/ui)
```

- Show file responsibility or a broad refactor as a shallow file tree:

```text
src/
├── commands/       # parses user actions
├── sessions/       # owns session state
└── transport/      # sends API requests
```

- Show component interaction, control flow, or data flow with Mermaid:

```mermaid
sequenceDiagram
    participant User
    participant UI
    participant Daemon
    User->>UI: choose command
    UI->>Daemon: send expanded prompt
    Daemon-->>UI: stream result
```

- Use `diff` when the point is what changes and the surrounding shape already exists. Match the diff shape to the topic.

For a component change:

```diff
 <SessionPage>
   useSessionEvents()
   <SessionToolbar>
+    <RunSkillButton />
   <SessionTimeline>
+    <SkillResultCard />
```

For a file-layout change:

```diff
 src/
 ├── commands/
+│   └── show-me.ts       # expands the slash command
 ├── sessions/
-└── transport.ts
+└── transport/
+    ├── client.ts
+    └── stream.ts
```

For a call-tree or call-stack change:

```diff
 submitForm
   createSession
     persistPrompt
+    expandSkillMention
     launchAgent
-  navigateToSession
+  navigateToSession
+    subscribeToEvents
```

For a state or control-flow change:

```diff
 on(save)
-  write content
+  if content is unchanged
+    return cached result
+  write new content
+  invalidate cache
```

- Show the whole block when most of it is new, when omitted context would hide ownership or order, or when the user needs a copyable target shape:

```ts
function expandSkill(command: string): string {
  const skillName = command.slice(1);
  return `use the ${skillName} skill`;
}
```

#### Guidance

Place each visual next to the short text it supports. Keep only the calls, files, props, states, and boundaries needed to answer the user's current question or the options to resolve the current discussion point.

You may us
… [1398 more characters truncated]
````

</details>

<details><summary>Thinking</summary>

I'll draft the PR body into a file in a temp directory while the rest runs.

</details>

### 🤖 Assistant · 20:03:35Z

While the review runs, I'll draft the PR body.

**Tool call: `write`**

````json
{
  "path": "/private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/pr-13.md",
  "content": "Closes #13\n\n## Summary\n\nWaitlist routes (join / leave / `me`), plus Promotion on every Release, in the Release's transaction:\n\n```diff\n cancelOrder / refundOrder / expire_overdue_orders / updateTicketType (quantity up)\n   release units (ticket types in id order)\n+  promote_from_waitlist(ticket_type_id)   -- per released type, same transaction\n```\n\n```text\npromote_from_waitlist(tt)                  db/schema/functions/waitlist.sql\n  lock tt; return 0 unless event published and not started\n  for the first `remaining` entries, by seq\n    delete entry\n    held += 1  (or sold += 1, ticket issued, order paid, if free)\n    insert order (1 ticket, current price, expires_at = now + ORDER_HOLD_SECONDS)\n    enqueue waitlist.promoted {order}  (+ order.paid {order} if free)\n```\n\n- Filling `remaining` (not counting released units) means one person per free unit for every caller, and units go on public sale only when the line is empty.\n- Line order is a `seq` identity assigned under the ticket type row lock. Joins, leaves and Promotion all lock that row, so positions follow commit order and the line can't change under a Promotion.\n- Hold seconds reach plpgsql through a per-connection setting (`gatehouse.order_hold_seconds`, `src/db/client.ts`), so `expire_overdue_orders(uuid)` keeps its signature.\n\n## Evidence\n\n- **Before:** `src/waitlist.integration.test.ts` fails (routes 404, no promotion).\n  **After:** 24 waitlist tests pass, including 20 concurrent joiners, a mixed join/leave/cancel race, racing releases, chained promotion → back on sale, free promotion, refund / quantity raise / expiry, the started-event cutoff and both webhooks.\n- `bun run verify` on a fresh `docker compose down -v && up`: 276 passed, 11 skipped (expiry tests that need a short hold). With `ORDER_HOLD_SECONDS=2`, the expiry tests pass too. The only failure there is the existing orders test that assumes a 600s hold.\n\n## Merge Danger\n\n**Door:** two-way\n\nNew table and functions; the schema applies idempotently at boot.\n\n**Blast Radius:** inventory\n\nEvery Release path (cancel, expiry sweeper, refund, quantity edit) now calls Promotion inside its transaction. A bug there would fail or roll back those Releases.\n"
}
````

<details><summary>Tool result</summary>

```
Created file successfully: /private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/pr-13.md
```

</details>

### 👤 User · 20:03:46Z

Orchestrator FYI: PR #34 (09-expiry-cancel) merged into main and that branch is deleted. From now on pull those changes with 'git fetch origin && git merge origin/main' (never rebase). That also brings in team scope (#31) and covers. Your PR base stays 10-refunds-ledger.

<details><summary>Thinking</summary>

I'm deciding whether to merge origin/main right now, even though a reviewer is reading the diff 768000b..HEAD. A merge would change HEAD under it and might confuse it, though it's read-only. I'm weighing whether to wait for the reviewer's result, since the orchestrator's "from now on" doesn't strictly require an immediate merge, and main may bring team-scope changes that affect the waitlist auth and routes.

I'll fetch origin/main and preview any conflicts with `git merge-tree` first, holding off on the actual merge until the reviewer finishes reading the diff.

</details>

### 🤖 Assistant · 20:03:46Z

I'll merge after the reviewer finishes so its diff stays stable. For now I'll fetch and check for conflicts without touching the worktree.

**Tool call: `shell`**

```sh
git fetch -q origin && git log --oneline HEAD..origin/main | head -30; git merge-tree --write-tree --name-only HEAD origin/main | head -30
```

<details><summary>Tool result</summary>

```
449edc9 Merge pull request #34 from jakegoodmandev/09-expiry-cancel
aded87f Merge pull request #33 from jakegoodmandev/15-covers
cbe5a33 Check Event Scope under lock when saving a cover
bce7fbf Merge remote-tracking branch 'origin/main' into 15-covers
c35e12c Cover Event Scope on buyer cancel: 404 outside it, 403 for Covering Staff, 200 for one's own order
f6cfceb Merge remote-tracking branch 'origin/main' into 09-expiry-cancel
3e0d435 Merge pull request #31 from jakegoodmandev/19-team-scope
98804e8 Resolve order access through the real Event Scope from the order's org
3023251 Merge remote-tracking branch 'origin/main' into 19-team-scope
194af3e Merge pull request #29 from jakegoodmandev/18-teams
fff5dfa Merge pull request #32 from jakegoodmandev/07-payment
b269a38 Merge remote-tracking branch 'origin/18-teams' into 19-team-scope
6c3d3b2 Merge remote-tracking branch 'origin/main' into 15-covers
102bb92 Merge remote-tracking branch 'origin/main' into 18-teams
84510a3 Give 403 before 413 on team routes, and clarify the Lead wording
b74d455 Test that events block team delete, including the FK race path
6905de4 Merge pull request #30 from jakegoodmandev/06-orders-holds
6d92044 Parse multipart bodies ourselves so a file part needs no filename
63091e8 Address review: fewer copies, looser stream bound, note filename-less parts
e041223 Check scope under lock for publish, cancel and ticket type writes
880d5ef Add cover upload and public cover routes with integration tests
8eff440 Store event covers and detect PNG/JPEG by magic bytes
0cf7da6 Judge event create and move under a locked Event Scope
d9c632d Cover ticket type and public routes in team scope tests; record decisions
ff7e785 Merge remote-tracking branch 'origin/18-teams' into 19-team-scope
42b7471 Move events between teams on PATCH: Owners, or a Lead of both teams
badb989 Test team_id rules on event create and team delete with events
43caf4f Resolve Event Scope from covered_team_ids and led_team_ids
e2a1899 Carry team_id on events and accept it on create
3dc47e2 Merge remote-tracking branch 'origin/main' into 18-teams
942b01532f8fd6d89d2c7afa2fb643b304608e2b
src/app.ts
src/lib/events/scope.ts

Auto-merging DECISIONS.md
Auto-merging src/app.ts
CONFLICT (content): Merge conflict in src/app.ts
Auto-merging src/lib/events/scope.ts
CONFLICT (content): Merge conflict in src/lib/events/scope.ts
Auto-merging src/lib/events/ticket-types.ts
```

</details>

<details><summary>Thinking</summary>

I've got merge conflicts in app.ts, which look trivial, and in scope.ts, which I didn't touch directly. That one came in with the 09 merge, and main has a different version of it. My plan is to wait for the reviewer before merging, and I should acknowledge that briefly.

</details>

### 🤖 Assistant · 20:03:51Z

Noted. `origin/main` merges with two conflicts: `src/app.ts` (route mounts, should be easy) and `src/lib/events/scope.ts`, which came in through the earlier `09-expiry-cancel` merge rather than from my changes. The reviewer subagent is reading `git diff 768000b..HEAD` right now, so I'll do the merge as soon as it reports back. Then I'll re-run `verify` on a fresh stack, fix any review findings, and open the PR against `10-refunds-ledger`.

<details><summary>Thinking</summary>

I'm going through the open items: the expiry tests stay skipped by default, which is by design and something to note in the PR, and I already ran them with the short hold. For the missing_ok case, I'm weighing a fallback to 600 against just letting the "unrecognized configuration parameter" error stand, since a silent default could mask a mismatch.

I'm going with a fallback of '600' through coalesce(nullif(current_setting(..., true), ''), '600'), since that matches the default config, and I'll also clarify the position query while I'm in there because it's cheap. I'm keeping gen_random_bytes from pgcrypto, since gen_random_uuid is the only one that moved into core in 13.

</details>

### 🤖 Assistant · 20:04:54Z

The review found no blockers. I'll harden the GUC read, clarify the position query, then merge `origin/main`.

**Tool call: `shell`**

```sh
python3 - <<'EOF'
p='db/schema/functions/waitlist.sql'
s=open(p).read()
old="  hold_seconds integer := current_setting('gatehouse.order_hold_seconds')::integer;"
assert old in s
s=s.replace(old,"""  -- 600 is config.ts's default, for connections that aren't the app's (psql, say).
  hold_seconds integer :=
    coalesce(nullif(current_setting('gatehouse.order_hold_seconds', true), ''), '600')::integer;""")
s=s.replace("""-- setting every app connection carries)""","""-- setting every app connection carries)""")
open(p,'w').write(s)
p='src/lib/waitlist/waitlist.ts'
s=open(p).read()
i=s.index('    const [entry] = await tx<{ position: number }[]>`')
j=s.index('    if (!entry) throw')
s=s[:i]+'''    const [entry] = await tx<{ position: number }[]>`
      WITH inserted AS (
        INSERT INTO waitlist_entries (ticket_type_id, user_id)
        VALUES (${ticketTypeId}, ${userId})
        RETURNING seq)
      SELECT (
        SELECT count(*) FROM waitlist_entries
        WHERE ticket_type_id = ${ticketTypeId} AND seq < inserted.seq
      )::integer + 1 AS position
      FROM inserted`;
'''+s[j:]
open(p,'w').write(s)
EOF
bun fmt >/dev/null; bun typecheck | tail -1; git diff --stat
```

<details><summary>Tool result</summary>

```
Formatted 0 files, 99 unchanged [8.23ms]
$ bun check
✓ No type errors in 93 files [61.83ms]
 db/schema/functions/waitlist.sql | 4 +++-
 src/lib/waitlist/waitlist.ts     | 6 ++++--
 2 files changed, 7 insertions(+), 3 deletions(-)
```

</details>

<details><summary>Thinking</summary>

I'm checking the sequence comparison: the inserted row can't be seen by that subquery, so the +1 holds either way. The function header's wording looks fine and doesn't claim it raises. Next I'll commit and merge.

</details>

**Tool call: `shell`**

```sh
git commit -qam "Default the hold for non-app connections; clarify the join position query

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"; git merge origin/main 2>&1 | tail -4; git diff --name-only --diff-filter=U
```

<details><summary>Tool result</summary>

```
Auto-merging src/lib/events/scope.ts
CONFLICT (content): Merge conflict in src/lib/events/scope.ts
Auto-merging src/lib/events/ticket-types.ts
Automatic merge failed; fix conflicts and then commit the result.
src/app.ts
src/lib/events/scope.ts
```

</details>

**Tool call: `shell`**

```sh
git diff src/app.ts | head -40; git diff src/lib/events/scope.ts
```

<details><summary>Tool result</summary>

```
diff --cc src/app.ts
index 91a45da,21e8ab5..0000000
--- a/src/app.ts
+++ b/src/app.ts
@@@ -12,10 -13,8 +13,14 @@@ import { orderRoutes } from "./routes/o
  import { orgOrderRoutes } from "./routes/org-orders.ts";
  import { orgRoutes } from "./routes/orgs.ts";
  import { publicEventRoutes } from "./routes/public-events.ts";
++<<<<<<< HEAD
 +import { refundRoutes } from "./routes/refunds.ts";
++=======
+ import { teamRoutes } from "./routes/teams.ts";
++>>>>>>> origin/main
  import { ticketTypeRoutes } from "./routes/ticket-types.ts";
 +import { waitlistRoutes } from "./routes/waitlist.ts";
 +import { webhookRoutes } from "./routes/webhooks.ts";
  
  type DriverError = Error & { code?: unknown };
  
@@@ -72,12 -71,12 +77,18 @@@ export function createApp(): Hono 
    app.route("/api", orgRoutes);
    app.route("/api", orgEventRoutes);
    app.route("/api", ticketTypeRoutes);
+   app.route("/api", orgCoverRoutes);
    app.route("/api", orgOrderRoutes);
 +  app.route("/api", refundRoutes);
    app.route("/api", publicEventRoutes);
+   app.route("/api", publicCoverRoutes);
    app.route("/api", orderRoutes);
++<<<<<<< HEAD
 +  app.route("/api", waitlistRoutes);
 +  app.route("/api", webhookRoutes);
++=======
+   app.route("/api", teamRoutes);
++>>>>>>> origin/main
  
    app.notFound((c) => c.json(errorBody("not_found", "Route not found."), 404));
  
diff --cc src/lib/events/scope.ts
index 15a6962,a6c6f7e..0000000
--- a/src/lib/events/scope.ts
+++ b/src/lib/events/scope.ts
@@@ -40,23 -72,20 +72,41 @@@ export function coveredEventsCondition
    return sql`AND (${teamId} IS NULL OR ${teamId} = ANY(${[...scope.covered]}::uuid[]))`;
  }
  
++<<<<<<< HEAD
 +/** True when the scope Leads somewhere: it may refund and read the ledger at all. */
 +export const leadsAnywhere = (scope: EventScope): boolean =>
 +  scope.led === "all" || scope.led.length > 0;
 +
 +/**
 + * `AND <the event is Led>` for a query over events, or nothing when the scope leads
 + * everything. Events with no team are Led only by a scope that leads everything (an Owner).
 + */
 +export function ledEventsCondition(
 +  sql: Sql,
 +  scope: EventScope,
 +  eventsAlias?: string,
 +): PendingQuery<Row[]> {
 +  if (scope.led === "all") return sql``;
 +  if (scope.led.length === 0) return sql`AND FALSE`;
 +  const teamId = sql(eventsAlias ? `${eventsAlias}.team_id` : "team_id");
 +  // `team_id` arrives with Teams (#25), the only source of a non-empty `led` list.
 +  return sql`AND ${teamId} = ANY(${[...scope.led]}::uuid[])`;
++=======
+ /** True when the scope Covers events of this team (every scope Covers events with no team). */
+ export function coversTeam(scope: EventScope, teamId: string | null): boolean {
+   return teamId === null || scope.covered === "all" || scope.covered.includes(teamId);
+ }
+ 
+ const leadsTeam = (scope: EventScope, teamId: string) =>
+   scope.led === "all" || scope.led.includes(teamId);
+ 
+ /**
+  * Whether the scope may change an event's team from `from` to `to
… [475 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I'm keeping both sides of the conflict, including HEAD's ledEventsCondition, and leaving the "team_id arrives with Teams (#25)" comment alone since it's outside what I'm touching, even though it's now a bit stale.

</details>

### 🤖 Assistant · 20:05:09Z

Both sides are additive, so I'll keep all of each.

**Tool call: `shell`**

```sh
python3 - <<'EOF'
import re
for p in ['src/app.ts','src/lib/events/scope.ts']:
    s=open(p).read()
    s=re.sub(r'<<<<<<< HEAD\n(.*?)=======\n(.*?)>>>>>>> origin/main\n', lambda m: m.group(1)+('\n' if p.endswith('scope.ts') else '')+m.group(2), s, flags=re.S)
    open(p,'w').write(s)
EOF
sed -n 70,115p src/lib/events/scope.ts
```

<details><summary>Tool result</summary>

```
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
```

</details>

**Tool call: `edit`**

```json
{
  "path": "/Users/main/Code/antler-hackathon-2026/gatehouse-wt/12-waitlist/src/lib/events/scope.ts",
  "oldString": "  return sql`AND ${teamId} = ANY(${[...scope.led]}::uuid[])`;\n\n/** True",
  "newString": "  return sql`AND ${teamId} = ANY(${[...scope.led]}::uuid[])`;\n}\n\n/** True"
}
```

<details><summary>Tool result</summary>

```
Edited src/lib/events/scope.ts (1 replacement)
```

</details>

**Tool call: `shell`**

```sh
sed -n 10,25p src/app.ts; grep -n "app.route" src/app.ts
```

<details><summary>Tool result</summary>

```
import { orgEventRoutes } from "./routes/events.ts";
import { healthRoutes } from "./routes/health.ts";
import { orderRoutes } from "./routes/orders.ts";
import { orgOrderRoutes } from "./routes/org-orders.ts";
import { orgRoutes } from "./routes/orgs.ts";
import { publicEventRoutes } from "./routes/public-events.ts";
import { refundRoutes } from "./routes/refunds.ts";
import { teamRoutes } from "./routes/teams.ts";
import { ticketTypeRoutes } from "./routes/ticket-types.ts";
import { waitlistRoutes } from "./routes/waitlist.ts";
import { webhookRoutes } from "./routes/webhooks.ts";

type DriverError = Error & { code?: unknown };

/** Postgres data exceptions (SQLSTATE class 22: bad uuid text, out of range, too long). */
function isPostgresDataException(error: DriverError): boolean {
67:  app.route("/api", healthRoutes);
68:  app.route("/api", authRoutes);
74:  app.route("/api", orgRoutes);
75:  app.route("/api", orgEventRoutes);
76:  app.route("/api", ticketTypeRoutes);
77:  app.route("/api", orgCoverRoutes);
78:  app.route("/api", orgOrderRoutes);
79:  app.route("/api", refundRoutes);
80:  app.route("/api", publicEventRoutes);
81:  app.route("/api", publicCoverRoutes);
82:  app.route("/api", orderRoutes);
83:  app.route("/api", waitlistRoutes);
84:  app.route("/api", webhookRoutes);
85:  app.route("/api", teamRoutes);
```

</details>

<details><summary>Thinking</summary>

I'm checking that the auto-merged ticket-types.ts still contains my promotion hook and looks sound, since main added scope under lock. I also need to see whether main's ticket type update restructured anything, then run the typecheck and checks.

</details>

### 🤖 Assistant · 20:05:16Z

Now I'll check that the auto-merged `ticket-types.ts` still has the quantity hook, then typecheck.

**Tool call: `shell`**

```sh
grep -n "promote_from_waitlist\|quantity <= current\|async function updateTicketType" -A2 src/lib/events/ticket-types.ts; grep -rn "promote_from_waitlist" src db | grep -v test | cut -c1-120; bun typecheck | tail -3; bun fmt >/dev/null; bun lint 2>&1 | grep -c "<error"
```

<details><summary>Tool result</summary>

```
173:export async function updateTicketType(
174-  orgId: string,
175-  actorId: string,
--
208:    if (quantity <= current.quantity) return { ok: true, ticketType: toTicketType(row) };
209-    // Raising quantity is a Release: the new units go to the Waitlist first.
210:    await tx`SELECT promote_from_waitlist(${ticketTypeId})`;
211-    const [promoted] = await tx<TicketTypeRow[]>`
212-      SELECT ${tx(TICKET_TYPE_COLUMNS)} FROM ticket_types WHERE id = ${ticketTypeId}`;
src/lib/refunds/refund-order.ts:191:      await tx`SELECT promote_from_waitlist(${ticketTypeId})`;
src/lib/orders/cancel-order.ts:21: * 4. Each of those ticket types promotes from its Waitlist (`promote_from_waitlist`),
src/lib/orders/cancel-order.ts:48:      await tx`SELECT promote_from_waitlist(${item.ticket_type_id})`;
src/lib/events/ticket-types.ts:210:    await tx`SELECT promote_from_waitlist(${ticketTypeId})`;
db/schema/functions/orders.sql:44:    PERFORM promote_from_waitlist(released_id);
db/schema/functions/waitlist.sql:24:CREATE OR REPLACE FUNCTION promote_from_waitlist(p_ticket_type_id uuid) RETURNS inte
$ bun check
✓ No type errors in 109 files [73.77ms]
Formatted 0 files, 115 unchanged [5.15ms]
0

Exit code: 1
```

</details>

<details><summary>Thinking</summary>

I'm checking whether waitlist joins need to respect team scope, and since the waitlist is buyer-side on public published events, they don't. Next I'm confirming that main's cancel-order still has my hook on line 48, and I'm checking db/schema for a possible numbering clash with any new `11-*.sql` files.

</details>

### 🤖 Assistant · 20:05:20Z

All hooks survived the merge. Next I'll check the schema file numbering after the merge.

**Tool call: `shell`**

```sh
ls db/schema db/schema/functions
```

<details><summary>Tool result</summary>

```
db/schema:
00-app-secrets.sql
01-users.sql
02-auth.sql
03-orgs.sql
04-events.sql
05-event-covers.sql
05-teams.sql
05-ticket-types.sql
06-orders.sql
07-tickets.sql
08-idempotency-keys.sql
09-ledger.sql
10-webhooks.sql
11-waitlist.sql
functions

db/schema/functions:
orders.sql
teams.sql
waitlist.sql
webhooks.sql
```

</details>

<details><summary>Thinking</summary>

I'm committing the merge, then running a full fresh verification with the default settings, and a short-hold expiry run as well.

</details>

### 🤖 Assistant · 20:05:23Z

No clashes. Committing the merge, then running full `verify` on a fresh stack (default hold), followed by the short-hold expiry tests.

**Tool call: `shell`**

```sh
git add -A && git commit -q --no-edit && git push -q 2>&1 | tail -1; docker compose down -v 2>&1 | tail -1; WEBHOOK_ALLOWED_HOSTS=host.docker.internal WEBHOOK_RETRY_BASE_SECONDS=0.5 bun run start 2>&1 | tail -1; GATEHOUSE_URL=http://localhost:8106 WEBHOOK_ALLOWED_HOSTS=host.docker.internal WEBHOOK_RETRY_BASE_SECONDS=0.5 bun run verify 2>&1 | tail -6
```
```json
{
  "timeout": 600000
}
```

<details><summary>Tool result</summary>

```
Network gh-12-waitlist_default Removed 
 Container gh-12-waitlist-api-1 Healthy 

 Test Files  23 passed | 1 skipped (24)
      Tests  335 passed | 11 skipped (346)
   Start at  15:05:35
   Duration  64.64s (tests 99%)
```

</details>

**Tool call: `shell`**

```sh
ORDER_HOLD_SECONDS=2 WEBHOOK_ALLOWED_HOSTS=host.docker.internal WEBHOOK_RETRY_BASE_SECONDS=0.5 bun run start 2>&1 | tail -1; GATEHOUSE_URL=http://localhost:8106 ORDER_HOLD_SECONDS=2 WEBHOOK_ALLOWED_HOSTS=host.docker.internal WEBHOOK_RETRY_BASE_SECONDS=0.5 bun run test:integration src/waitlist.integration.test.ts src/orders-expiry.integration.test.ts 2>&1 | tail -6
```
```json
{
  "timeout": 600000
}
```

<details><summary>Tool result</summary>

```
Container gh-12-waitlist-api-1 Healthy 

 Test Files  2 passed (2)
      Tests  31 passed (31)
   Start at  15:06:47
   Duration  22.24s (tests 100%)
```

</details>

<details><summary>Thinking</summary>

Everything's passing, including the expiry tests. Next I'll update the PR description numbers and address the reviewer's point that expiry was skipped, then open the PR and let the main thread know.

</details>

### 🤖 Assistant · 20:07:10Z

Everything passes, including the expiry tests under a 2s hold. I'll update the PR body numbers and open the PR.

**Tool call: `shell`**

```sh
python3 - <<'EOF'
p='/private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/pr-13.md'
s=open(p).read()
old=s[s.index('- `bun run verify` on a fresh'):s.index('## Merge Danger')]
s=s.replace(old,'''- `bun run verify` on a fresh `docker compose down -v && up` (after merging `origin/main`): 335 passed, 11 skipped. The skipped tests are the expiry ones, which need a short hold.
- With `ORDER_HOLD_SECONDS=2`: the waitlist and expiry suites pass in full (31/31). That covers a hold expiring and promoting, a promoted order expiring and promoting the next person, and a join promoting before it reads `remaining`.

''')
s=s.replace('''- Hold seconds reach plpgsql through a per-connection setting (`gatehouse.order_hold_seconds`, `src/db/client.ts`), so `expire_overdue_orders(uuid)` keeps its signature.''','''- Hold seconds reach plpgsql through a per-connection setting (`gatehouse.order_hold_seconds`, `src/db/client.ts`), so `expire_overdue_orders(uuid)` keeps its signature. Connections that aren't the app's fall back to 600.''')
open(p,'w').write(s)
EOF
gh pr create --base 10-refunds-ledger --head 12-waitlist --title "12: Waitlist and Promotion" --body-file /private/var/folders/pk/r8m8n3dx3_n0r4vjpxkwskbm0000gn/T/opencode/pr-13.md 2>&1 | tail -1
```

<details><summary>Tool result</summary>

```
- Event subscriptions are in preview and may not be enabled for your account.
```

</details>

**Tool call: `shell`**

```sh
gh pr list --head 12-waitlist --json number,url,baseRefName
```

<details><summary>Tool result</summary>

```
[{"baseRefName":"10-refunds-ledger","number":41,"url":"https://github.com/jakegoodmandev/gatehouse/pull/41"}]
```

</details>

**Tool call: `shell`**

```sh
/Users/main/Code/antler-hackathon-2026/gatehouse/scripts/agents/tell.sh main "PR #41 open for #13 (base 10-refunds-ledger; merged origin/main, with the app.ts and scope.ts conflicts resolved additively). Notes: (1) promote_from_waitlist(tt) runs inside every Release's transaction: cancel, expire_overdue_orders, refund, and a quantity raise. It fills remaining from the line, so units go on public sale only when the line is empty. (2) Hold seconds reach plpgsql via a per-connection GUC gatehouse.order_hold_seconds set in src/db/client.ts (non-app connections default to 600). (3) For #14 (event cancel clears the waitlist): lock the event's ticket types in id order BEFORE deleting waitlist_entries, or it can deadlock with promotion. (4) The expiry-promotion tests only run with ORDER_HOLD_SECONDS<=5; they passed with 2. Full verify on a fresh stack: 335 passed, 11 skipped. (5) Removed the 'refunds don't promote yet' bullet from DECISIONS.md and added a Waitlist section. The reviewer subagent found no blockers."
```

<details><summary>Tool result</summary>

```
(no output, exit code 0)
```

</details>

### 🤖 Assistant · 20:07:26Z

I opened PR [#41](https://github.com/jakegoodmandev/gatehouse/pull/41) for #13 against `10-refunds-ledger` and told `main`. All tests pass on a fresh stack: 335 passed and 11 skipped. The skipped tests are the expiry ones, which need a short hold. I ran the waitlist and expiry tests again with `ORDER_HOLD_SECONDS=2` and all 31 passed.

**What's in it:**
- **Waitlist routes:** join, leave and `/waitlist/me`, with the error codes from the issue.
- **Promotion:** a database function hands any free units to the people waiting, first come first served. It runs inside the same transaction as every Release: cancel, expiry, refund and raising `quantity`. Units go back on public sale only when the line is empty.
- **Webhooks:** `waitlist.promoted` fires with the promoted order. A free promotion also fires `order.paid`.

**Changes since the last update:**
- **Merged `origin/main`:** there were conflicts in `src/app.ts` and `src/lib/events/scope.ts`. Both sides only added code, so I kept everything from each.
- **Review:** there's no `code-review` skill in this repo, so the reviewer subagent did the review step. It found no blockers or concurrency problems. I fixed its two cheap findings:
  - Promotion used to fail on any database connection that doesn't come from the app, such as psql. It now falls back to the default 600s hold.
  - I rewrote the join query that works out your position in line so it's easier to read.
- **One test changed:** the "stops once the event has started" test now frees its ticket with a refund instead of a cancel. With a 2s hold, the order had already expired before the cancel ran.

**Flagged to `main`:** #14 (event cancel clears the waitlist) must lock the event's ticket types before deleting waitlist entries, or it can deadlock with Promotion.

I'm staying available for review fixes.

### 👤 User · 20:15:12Z

Orchestrator: PR #36 (10-refunds-ledger) merged into main; your PR #41 now targets main and that branch is deleted. Run 'git fetch origin && git merge origin/main' (never rebase), verify on a fresh stack (include the short-hold expiry-promotion run), push, report. 13-event-cancel stacks on your branch, so don't rewrite history.

**Tool call: `shell`**

```sh
git status --short | head; git fetch -q origin && git log --oneline HEAD..origin/main | head; git merge origin/main 2>&1 | tail -5; git diff --name-only --diff-filter=U
```

<details><summary>Tool result</summary>

```
977a5bd Merge pull request #36 from jakegoodmandev/10-refunds-ledger
a433e94 Merge origin/main into 10-refunds-ledger
3878512 Merge pull request #35 from jakegoodmandev/08-webhooks
e01915d Merge remote-tracking branch 'origin/main' into 08-webhooks
cf903bf Merge remote-tracking branch 'origin/main' into 08-webhooks
Auto-merging src/app.ts
CONFLICT (content): Merge conflict in src/app.ts
Auto-merging src/lib/events/scope.ts
CONFLICT (content): Merge conflict in src/lib/events/scope.ts
Automatic merge failed; fix conflicts and then commit the result.
src/app.ts
src/lib/events/scope.ts
```

</details>

**Tool call: `shell`**

```sh
git diff src/app.ts src/lib/events/scope.ts
```

<details><summary>Tool result</summary>

```
diff --cc src/app.ts
index 33f7c1c,e3931e9..0000000
--- a/src/app.ts
+++ b/src/app.ts
@@@ -80,7 -79,6 +80,10 @@@ export function createApp(): Hono 
    app.route("/api", publicEventRoutes);
    app.route("/api", publicCoverRoutes);
    app.route("/api", orderRoutes);
++<<<<<<< HEAD
 +  app.route("/api", waitlistRoutes);
++=======
++>>>>>>> origin/main
    app.route("/api", webhookRoutes);
    app.route("/api", teamRoutes);
  
diff --cc src/lib/events/scope.ts
index 1642e3f,a9a08f6..0000000
--- a/src/lib/events/scope.ts
+++ b/src/lib/events/scope.ts
@@@ -72,26 -72,6 +72,29 @@@ export function coveredEventsCondition
    return sql`AND (${teamId} IS NULL OR ${teamId} = ANY(${[...scope.covered]}::uuid[]))`;
  }
  
++<<<<<<< HEAD
 +/** True when the scope Leads somewhere: it may refund and read the ledger at all. */
 +export const leadsAnywhere = (scope: EventScope): boolean =>
 +  scope.led === "all" || scope.led.length > 0;
 +
 +/**
 + * `AND <the event is Led>` for a query over events, or nothing when the scope leads
 + * everything. Events with no team are Led only by a scope that leads everything (an Owner).
 + */
 +export function ledEventsCondition(
 +  sql: Sql,
 +  scope: EventScope,
 +  eventsAlias?: string,
 +): PendingQuery<Row[]> {
 +  if (scope.led === "all") return sql``;
 +  if (scope.led.length === 0) return sql`AND FALSE`;
 +  const teamId = sql(eventsAlias ? `${eventsAlias}.team_id` : "team_id");
 +  // `team_id` arrives with Teams (#25), the only source of a non-empty `led` list.
 +  return sql`AND ${teamId} = ANY(${[...scope.led]}::uuid[])`;
 +}
 +
++=======
++>>>>>>> origin/main
  /** True when the scope Covers events of this team (every scope Covers events with no team). */
  export function coversTeam(scope: EventScope, teamId: string | null): boolean {
    return teamId === null || scope.covered === "all" || scope.covered.includes(teamId);
@@@ -108,4 -88,23 +111,26 @@@ const leadsTeam = (scope: EventScope, t
  export function mayMoveEvent(scope: EventScope, from: string | null, to: string | null): boolean {
    if (from === to || scope.led === "all") return true;
    return from !== null && to !== null && leadsTeam(scope, from) && leadsTeam(scope, to);
++<<<<<<< HEAD
++=======
+ }
+ 
+ /** True when the scope Leads somewhere: it may refund and read the ledger at all. */
+ export const leadsAnywhere = (scope: EventScope): boolean =>
+   scope.led === "all" || scope.led.length > 0;
+ 
+ /**
+  * `AND <the event is Led>` for a query over events, or nothing when the scope leads
+  * everything. Events with no team are Led only by a scope that leads everything (an Owner).
+  */
+ export function ledEventsCondition(
+   sql: Sql | TransactionSql,
+   scope: EventScope,
+   eventsAlias?: string,
+ ): PendingQuery<Row[]> {
+   if (scope.led === "all") return sql``;
+   if (scope.led.length === 0) return sql`AND FALSE`;
+   const teamId = sql(eventsAlias ? `${eventsAlias}.team_id` : "team_id");
+   return sql`AND ${teamId} = ANY(${[...
… [48 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I'm going with main's version of scope.ts, since my branch never touched that file. In app.ts I'm keeping my waitlist line.

</details>

### 🤖 Assistant · 20:15:17Z

`scope.ts` isn't something I changed, so I'll take main's version (it moved those functions and widened the `sql` type). In `app.ts` I'll keep the waitlist mount.

**Tool call: `shell`**

```sh
git checkout --theirs src/lib/events/scope.ts && python3 - <<'EOF'
p='src/app.ts'
s=open(p).read()
s=s.replace('''<<<<<<< HEAD
  app.route("/api", waitlistRoutes);
=======
>>>>>>> origin/main
''','''  app.route("/api", waitlistRoutes);
''')
open(p,'w').write(s)
EOF
grep -c "<<<<<<<\|>>>>>>>" src/app.ts src/lib/events/scope.ts; git diff origin/main -- src/lib/events/scope.ts | wc -l; grep -rn "promote_from_waitlist" src db --include=*.ts --include=*.sql | grep -v test | wc -l; bun typecheck | tail -1; bun fmt >/dev/null; bun lint 2>&1 | grep -c "<error"
```

<details><summary>Tool result</summary>

```
Updated 1 path from the index
src/app.ts:0
src/lib/events/scope.ts:0
       0
       6
$ bun check
✓ No type errors in 109 files [162.17ms]
Formatted 0 files, 115 unchanged [16.80ms]
0

Exit code: 1
```

</details>

<details><summary>Thinking</summary>

grep exited 1 because it found zero matches, which is fine. Next I'll commit the merge and push, then run a fresh verification along with a short-hold run.

</details>

### 🤖 Assistant · 20:15:23Z

Merge is clean and the promotion hooks are all still there. Committing, then verifying on a fresh stack.

**Tool call: `shell`**

```sh
git add -A && git commit -q --no-edit && git push -q 2>&1 | tail -1; docker compose down -v 2>&1 | tail -1; WEBHOOK_ALLOWED_HOSTS=host.docker.internal WEBHOOK_RETRY_BASE_SECONDS=0.5 bun run start 2>&1 | tail -1; GATEHOUSE_URL=http://localhost:8106 WEBHOOK_ALLOWED_HOSTS=host.docker.internal WEBHOOK_RETRY_BASE_SECONDS=0.5 bun run verify 2>&1 | tail -6
```
```json
{
  "timeout": 600000
}
```

<details><summary>Tool result</summary>

```
Network gh-12-waitlist_default Removed 
 Container gh-12-waitlist-api-1 Healthy 

 Test Files  23 passed | 1 skipped (24)
      Tests  335 passed | 11 skipped (346)
   Start at  15:15:35
   Duration  66.65s (tests 99%)
```

</details>

**Tool call: `shell`**

```sh
docker compose down -v 2>&1 | tail -1; ORDER_HOLD_SECONDS=2 WEBHOOK_ALLOWED_HOSTS=host.docker.internal WEBHOOK_RETRY_BASE_SECONDS=0.5 bun run start 2>&1 | tail -1; GATEHOUSE_URL=http://localhost:8106 ORDER_HOLD_SECONDS=2 WEBHOOK_ALLOWED_HOSTS=host.docker.internal WEBHOOK_RETRY_BASE_SECONDS=0.5 bun run test:integration src/waitlist.integration.test.ts src/orders-expiry.integration.test.ts 2>&1 | tail -6; git log --oneline -1; git status -sb | head -1
```
```json
{
  "timeout": 600000
}
```

<details><summary>Tool result</summary>

```
Network gh-12-waitlist_default Removed 
 Container gh-12-waitlist-api-1 Healthy 

 Test Files  2 passed (2)
      Tests  31 passed (31)
   Start at  15:16:52
   Duration  22.07s (tests 100%)

8bd47e2 Merge remote-tracking branch 'origin/main' into 12-waitlist
## 12-waitlist...origin/12-waitlist
```

</details>

**Tool call: `shell`**

```sh
gh pr view 41 --json baseRefName,mergeable -q '.baseRefName+" "+.mergeable'; /Users/main/Code/antler-hackathon-2026/gatehouse/scripts/agents/tell.sh main "#41 (#13): merged origin/main as 8bd47e2 and pushed. No history was rewritten. Conflicts: app.ts kept the waitlist mount; scope.ts took main's version (my branch never changed it). Fresh stack, default hold: verify 335 passed, 11 skipped. Fresh stack, ORDER_HOLD_SECONDS=2: waitlist + orders-expiry 31/31, including expiry promotion."
```

<details><summary>Tool result</summary>

```
hint: if you need to wait for this pull request to be reviewed, merged, or closed before continuing, use this instead of polling:
    gh event listen --resource https://github.com/jakegoodmandev/gatehouse/pull/41 --event com.github.pull_request.review.submitted.v1,com.github.pull_request.state.changed.v1
  - It prints the first event as a JSON line on stdout and exits; run it again to wait for the next one.
  - Add `--timeout` to stop waiting after a while, for example `--timeout 30m`; it then exits with status 8.
  - Events carry no details; read the pull request to see what changed.
  - It misses changes made before it starts, so read the pull request once it is running.
  - See `gh event listen --help` for other event types.
  - Event subscriptions are in preview and may not be enabled for your account.
main UNKNOWN
```

</details>

### 🤖 Assistant · 20:17:19Z

I merged `origin/main` into the branch with a merge commit (`8bd47e2`) and pushed it. Nothing was rebased or rewritten, so `13-event-cancel` can keep stacking on this branch. PR #41 now targets `main`. GitHub still shows its mergeability as unknown, which usually just means it hasn't recalculated yet.

**Conflicts:**
- **`src/app.ts`:** I kept the line that mounts the waitlist routes.
- **`src/lib/events/scope.ts`:** I took main's version, since my branch never changed this file.

**Checks on fresh stacks:**
- **Default hold:** `verify` passed 335 tests and skipped 11. The skipped ones are the expiry tests, which only run with a short hold.
- **`ORDER_HOLD_SECONDS=2`:** the waitlist and order-expiry tests passed 31 of 31, including the promotion-on-expiry tests.

I've reported this to `main` and I'm staying available for review fixes.
