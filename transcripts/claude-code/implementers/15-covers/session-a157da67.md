# Claude Code · 15-covers · session-a157da67

### 👤 User · 18:47:29Z

<command-message>work-ticket</command-message>
<command-name>/work-ticket</command-name>
<command-args>16 (orchestrator session: gatehouse-26)</command-args>

**Tool call: `Bash`**

```sh
gh issue view 16 --json number,title,body; git log --oneline -5; git status; git branch -vv | head; ls; cat DECISIONS.md GLOSSARY.md | head -200; ls docs/adr
```

<details><summary>Tool result</summary>

```
{"body":"## Parent\n\nGatehouse API (SPEC.md) #1\n\n## What to build\n\nStaff upload a PNG or JPEG cover, checked by content, and anyone can fetch a published Event's cover.\n\n## Acceptance criteria\n\n- [ ] `PUT /cover` takes multipart `file`; the type is detected from magic bytes, and anything else gives 400 `unsupported_media_type`\n- [ ] Over 5,242,880 bytes gives 413 `payload_too_large`, enforced while streaming, not after buffering everything\n- [ ] A new upload replaces the old one; the event's `cover_url` is set\n- [ ] `GET /api/events/{id}/cover` serves the bytes with the right `Content-Type` for published events only, otherwise 404\n\nTerms follow `GLOSSARY.md`; decisions in `DECISIONS.md` and `docs/adr/` apply.\n\n## Addendum A changes\n\n- [ ] Use `findEventInScope`: cover upload for an event outside scope gives 404.\n\nSpec: `SPEC-ADDENDUM-A.md`. Terms: GLOSSARY \"Teams\"; decisions: DECISIONS \"Teams (Addendum A)\" and ADR 0003 (PR #23).\n\n## Addendum A changes (revised)\n\n- [ ] Use the Event Scope seam from #6 (no longer blocked by #25)\n\n(Correction after review of Addendum A. See PR #23 commit ede1bfe: DECISIONS \"Teams (Addendum A)\", docs/adr/0003-event-scope.md, GLOSSARY \"Event Scope\".)\n","number":16,"title":"15: Cover images"}
f304278 Merge pull request #28 from jakegoodmandev/05-ticket-types
43198ee Add the Event Scope seam and route event lookups through it
09c231f Merge pull request #23 from jakegoodmandev/addendum-a
b94af89 Handoff: update live state after Addendum A revision
ede1bfe Addendum A: fold in review findings
On branch 15-covers
Your branch is up to date with 'origin/main'.

nothing to commit, working tree clean
+ 06-orders-holds 361b006 (/Users/main/Code/antler-hackathon-2026/gatehouse-wt/06-orders-holds) [origin/06-orders-holds] Say where idempotency is settled
+ 07-payment      edfeae4 (/Users/main/Code/antler-hackathon-2026/gatehouse-wt/07-payment) [origin/06-orders-holds: ahead 7] Show overdue pending orders as expired in every view
* 15-covers       f304278 [origin/main] Merge pull request #28 from jakegoodmandev/05-ticket-types
+ 18-teams        3dc47e2 (/Users/main/Code/antler-hackathon-2026/gatehouse-wt/18-teams) [origin/18-teams] Merge remote-tracking branch 'origin/main' into 18-teams
+ 19-team-scope   0cf7da6 (/Users/main/Code/antler-hackathon-2026/gatehouse-wt/19-team-scope) [origin/19-team-scope] Judge event create and move under a locked Event Scope
+ main            f304278 (/Users/main/Code/antler-hackathon-2026/gatehouse) [origin/main] Merge pull request #28 from jakegoodmandev/05-ticket-types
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
# Decisions

Judgment calls where the spec is silent. Vocabulary follows `GLOSSARY.md`.

## Stack

- Architecture decisions with real trade-offs are recorded as ADRs in `docs/
… [23704 more characters truncated]
```

</details>

**Tool call: `Bash`**

```sh
grep -n -i -B2 -A12 "cover" SPEC.md SPEC-ADDENDUM-A.md | head -150; cat docs/adr/0003-event-scope.md | head -60
```

<details><summary>Tool result</summary>

```
SPEC-ADDENDUM-A.md-22-
SPEC-ADDENDUM-A.md-23-- A team's **subtree** is the team itself plus all of its descendants.
SPEC-ADDENDUM-A.md:24:- A user **covers** an event if the event has no team, or if its team is in the subtree of any team the user belongs to.
SPEC-ADDENDUM-A.md-25-- A user **leads** an event if its team is in the subtree of a team where they are `lead`. Nobody leads an event that has no team.
SPEC-ADDENDUM-A.md-26-
SPEC-ADDENDUM-A.md-27-## Permission rules
SPEC-ADDENDUM-A.md-28-
SPEC-ADDENDUM-A.md-29-1. A user must already be an org member to join a team. Otherwise 404.
SPEC-ADDENDUM-A.md-30-2. Org owners keep full access to everything, as before. Owners can also belong to teams, which changes nothing for them.
SPEC-ADDENDUM-A.md-31-3. Org staff who belong to **no** team keep their current access to every event in the org.
SPEC-ADDENDUM-A.md:32:4. Org staff who belong to **at least one** team can only see and manage events they cover.
SPEC-ADDENDUM-A.md-33-5. A team `lead` can additionally issue refunds, view the ledger and manage webhooks, but only for events they lead (see "Leads" below).
SPEC-ADDENDUM-A.md-34-6. A team `member` has the same event access as org staff, limited by rule 4.
SPEC-ADDENDUM-A.md-35-7. Access never flows up or sideways. A member of `Toronto > Music` cannot see events owned by `Toronto` or `Toronto > Sports`.
SPEC-ADDENDUM-A.md:36:8. Events a staff member can't see are 404 for them, not 403, on every route that takes an event or something inside it (orders, tickets, check-in, attendees, CSV, covers). Event lists, attendee lists, order lists, the ledger and CSV exports are all filtered by the same rule.
SPEC-ADDENDUM-A.md-37-9. Public routes, and buyers' access to their own orders and tickets, are not affected by teams.
SPEC-ADDENDUM-A.md-38-
SPEC-ADDENDUM-A.md-39-## Managing teams
SPEC-ADDENDUM-A.md-40-
SPEC-ADDENDUM-A.md-41-- Only org owners can create root teams (no `parent_team_id`). The lead of a team, or of any of its ancestors, can create child teams under it.
SPEC-ADDENDUM-A.md-42-- Org owners can add and remove team members anywhere. A lead can add and remove members and leads in any team in their subtree, with one limit: a lead can only add users who are already in a team of that subtree. Only an org owner can add a user to their first team, or remove a user from their last team. A lead who tries either gets 403. This applies to leads removing themselves too.
SPEC-ADDENDUM-A.md-43-- A user can belong to several teams, with one role in each. Adding someone already in that team returns 409 `already_member`, whatever the role. Removing someone who isn't in it returns 404.
SPEC-ADDENDUM-A.md-44-- Removing a user from the org removes them from all its teams. Deleting a team removes its memberships.
SPEC-ADDENDUM-A.md-45-- When a staff member leaves their last team, rule 3 applies again and they can see every event in the org. This is intended, which is why only an org owner can make it happen. Removi
… [13428 more characters truncated]
```

</details>

**Tool call: `Bash`**

```sh
sed -n 296,330p SPEC.md; ls -R src db | head -100; cat package.json docker-compose.yml
```

<details><summary>Tool result</summary>

```
- `?q=` matches a case-insensitive substring of the holder's name or email. `%` and `_` are matched literally.

**CSV import**

- Columns are `email`, `name`, `ticket_type`, with a header row. `ticket_type` is a ticket type name for this event. The file is UTF-8.  
- Each valid row issues one complimentary ticket (price 0, no order, no ledger entry) with that holder.  
- Invalid rows are skipped and reported as `errors: [{row, reason}]`, where `row` counts data rows from 1\. Valid rows are still imported.  
- If the valid rows need more tickets than `remaining` for any ticket type, the whole import is rejected with 409 `sold_out` and nothing is created.  
- A file over 1 MB (1,048,576 bytes) or with more than 1,000 data rows returns 413 `payload_too_large`.

**CSV export**

- Columns are `ticket_id`, `email`, `name`, `ticket_type`, `status`, `checked_in_at`, with every ticket of the event in every status.  
- The file must be safe to open in Excel or Google Sheets, whatever attendees typed as their name.

**Cover images**

- PNG and JPEG only, detected from the file contents, not the filename or `Content-Type`. Anything else returns 400 `unsupported_media_type`.  
- A file over 5 MB (5,242,880 bytes) returns 413 `payload_too_large`.  
- Served with the correct `Content-Type`. A new upload replaces the old one.  
- Event objects include `cover_url`, which is null when there is no cover.

## Webhooks

| Method and path | Who | Body | Success |
| :---- | :---- | :---- | :---- |
| `POST /api/orgs/{orgId}/webhooks` | Owner | `url`, `events: [...]` | `201 {webhook, secret}`. The secret is shown only here. |
| `GET /api/orgs/{orgId}/webhooks` | Owner | (none) | `200` paginated list, without secrets |
| `DELETE /api/orgs/{orgId}/webhooks/{webhookId}` | Owner | (none) | `204` |
| `GET /api/orgs/{orgId}/webhooks/{webhookId}/deliveries` | Owner | (none) | `200` paginated list of attempts, each with `status_code` (null if there was no response) and `created_at` |

**Event types:** `order.paid`, `order.refunded`, `ticket.checked_in`, `waitlist.promoted`, `event.cancelled`.

**Delivery**
db:
schema

db/schema:
00-app-secrets.sql
01-users.sql
02-auth.sql
03-orgs.sql
04-events.sql
05-ticket-types.sql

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
lib
login-rate-limit.integration.test.ts
members.integration.test.ts
orgs.integration.test.ts
publishing.integration.test.ts
routes
test
ticket-types.integration.test.ts

src/db:
app-secrets.ts
client.ts
migrate.ts
pagination.ts
schema-files.test.ts
schema-files.ts

src/lib:
auth
events
http
orgs
pagination.test.ts
pagination.ts
validation.test.ts
validation.ts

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

src/lib/o
… [3195 more characters truncated]
```

</details>

**Tool call: `Bash`**

```sh
cat src/app.ts src/routes/events.ts src/routes/public-events.ts src/lib/http/body.ts src/lib/http/errors.ts db/schema/04-events.sql
```

**Tool call: `Bash`**

```sh
cat src/lib/events/events.ts src/lib/events/scope.ts | grep -n "" | sed -n 1,400p
```

**Tool call: `Bash`**

```sh
cat src/test/http.ts src/test/events.ts src/test/orgs.ts src/test/auth.ts; sed -n 1,80p src/publishing.integration.test.ts; cat vitest.integration.config.ts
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
import { orgRoutes } from "./routes/orgs.ts";
import { publicEventRoutes } from "./routes/public-events.ts";
import { ticketTypeRoutes } from "./routes/ticket-types.ts";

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
  app.route("/api", publicEventRoutes);

  app.notFound((c) => c.json(errorBody("not_found", "Route not found."), 404));

  app.onError((error: DriverError, c) => {
    if (error instanceof ApiError) {
      return c.json(errorBody(error.code, error.message), error.status);
    }
    // Client errors raised by Hono itself (body limits, body parsing, auth middleware).
    if (error instanceof HTTPException && error.status >= 400 && error.status < 500) {
      const code = codeForHonoStatu
… [10437 more characters truncated]
```

</details>

<details><summary>Tool result</summary>

```
/** Base URL of the stack under test, the same seam the hidden suite uses. */
export const baseUrl = (process.env.GATEHOUSE_URL ?? "http://localhost:8080").replace(/\/$/, "");

export type ApiResponse = { status: number; headers: Headers; body: unknown };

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
  return { status: response.status, headers: response.headers, body };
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

export const eventAction = (
  orgId: string,
  eventId: string,
  action: "publish" | "can
… [7537 more characters truncated]
```

</details>

<details><summary>Tool result</summary>

```
1:import { db } from "../../db/client.ts";
2:import { afterCursor, sortKey } from "../../db/pagination.ts";
3:import { buildPage, type Page, type PageRequest } from "../pagination.ts";
4:import { toUtc } from "./local-time.ts";
5:import { coveredEventsCondition, type EventScope } from "./scope.ts";
6:
7:export type EventStatus = "draft" | "published" | "cancelled";
8:
9:/** An Event as returned by the API. Local times are in `timezone`; the others are UTC. */
10:export type Event = {
11:  id: string;
12:  org_id: string;
13:  title: string;
14:  description: string;
15:  timezone: string;
16:  starts_at_local: string;
17:  ends_at_local: string;
18:  starts_at: string;
19:  ends_at: string;
20:  status: EventStatus;
21:  cover_url: string | null;
22:  created_at: string;
23:};
24:
25:type EventRow = {
26:  id: string;
27:  org_id: string;
28:  title: string;
29:  description: string;
30:  timezone: string;
31:  starts_at_local: string;
32:  ends_at_local: string;
33:  starts_at: Date;
34:  ends_at: Date;
35:  status: EventStatus;
36:  created_at: Date;
37:};
38:
39:const EVENT_COLUMNS = [
40:  "id",
41:  "org_id",
42:  "title",
43:  "description",
44:  "timezone",
45:  "starts_at_local",
46:  "ends_at_local",
47:  "starts_at",
48:  "ends_at",
49:  "status",
50:  "created_at",
51:] as const;
52:
53:function toEvent(row: EventRow): Event {
54:  return {
55:    id: row.id,
56:    org_id: row.org_id,
57:    title: row.title,
58:    description: row.description,
59:    timezone: row.timezone,
60:    starts_at_local: row.starts_at_local,
61:    ends_at_local: row.ends_at_local,
62:    starts_at: row.starts_at.toISOString(),
63:    ends_at: row.ends_at.toISOString(),
64:    status: row.status,
65:    cover_url: null,
66:    created_at: row.created_at.toISOString(),
67:  };
68:}
69:
70:/** The schedule fields, already parsed: a canonical zone name and normalized local times. */
71:export type Schedule = { timezone: string; starts_at_local: string; ends_at_local: string };
72:
73:export type ScheduleFailure = "invalid_local_time" | "validation_error";
74:
75:type ResolvedSchedule = Schedule & { starts_at: string; ends_at: string };
76:
77:/** Converts a Schedule to UTC and checks that it ends after it starts. */
78:function resolveSchedule(
79:  schedule: Schedule,
80:): { ok: true; schedule: ResolvedSchedule } | { ok: false; code: ScheduleFailure } {
81:  const starts = toUtc(schedule.starts_at_local, schedule.timezone);
82:  if (!starts.ok) return starts;
83:  const ends = toUtc(schedule.ends_at_local, schedule.timezone);
84:  if (!ends.ok) return ends;
85:  if (Date.parse(ends.utc) <= Date.parse(starts.utc))
86:    return { ok: false, code: "validation_error" };
87:  return { ok: true, schedule: { ...schedule, starts_at: starts.utc, ends_at: ends.utc } };
88:}
89:
90:export type CreateEventInput = Schedule & { title: string; description: string };
91:
92:export type CreateEventResult = { ok: true; event: Event } | { ok: false; code: ScheduleFailure };

… [10137 more characters truncated]
```

</details>

**Tool call: `Bash`**

```sh
git fetch -q; git diff origin/main origin/19-team-scope --stat | tail -30; git diff origin/main origin/19-team-scope -- db/schema/04-events.sql | head -40; git diff origin/main origin/06-orders-holds -- src/lib/events/events.ts | head -60
```

<details><summary>Tool result</summary>

```
DECISIONS.md                         |   5 +
 db/schema/05-teams.sql               |  51 +++++
 db/schema/functions/teams.sql        |  45 +++++
 src/app.ts                           |   2 +
 src/event-scope.integration.test.ts  | 360 +++++++++++++++++++++++++++++++++++
 src/events.integration.test.ts       |   1 +
 src/lib/events/events.ts             | 157 ++++++++++-----
 src/lib/events/scope.test.ts         |  14 --
 src/lib/events/scope.ts              |  69 ++++++-
 src/lib/http/body.ts                 |  11 ++
 src/lib/http/errors.ts               |   3 +
 src/lib/http/require-member.ts       |   2 +-
 src/lib/teams/members.ts             | 168 ++++++++++++++++
 src/lib/teams/teams.ts               | 270 ++++++++++++++++++++++++++
 src/routes/events.ts                 |  64 ++++++-
 src/routes/teams.ts                  | 193 +++++++++++++++++++
 src/team-members.integration.test.ts | 217 +++++++++++++++++++++
 src/teams.integration.test.ts        | 227 ++++++++++++++++++++++
 src/test/teams.ts                    |  48 +++++
 19 files changed, 1828 insertions(+), 79 deletions(-)
```

</details>

### 🤖 Assistant · 18:48:03Z

Orienting done: ticket #16 is "Cover images". Checking how sibling branches extend the events table, then writing tests.

**Tool call: `Bash`**

```sh
cat db/schema/05-teams.sql 2>/dev/null; git show origin/19-team-scope:db/schema/05-teams.sql | tail -15; git show origin/19-team-scope:src/lib/events/events.ts | sed -n 1,80p
```

<details><summary>Tool result</summary>

```
CREATE INDEX IF NOT EXISTS team_members_user_idx ON team_members (org_id, user_id);

-- An event's team: none, or a team of the same org. A team with events can't be deleted.
ALTER TABLE events ADD COLUMN IF NOT EXISTS team_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'events_team_fkey') THEN
    ALTER TABLE events ADD CONSTRAINT events_team_fkey FOREIGN KEY (org_id, team_id)
      REFERENCES teams (org_id, id) ON DELETE RESTRICT;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS events_team_idx ON events (team_id);
import { db } from "../../db/client.ts";
import { afterCursor, sortKey } from "../../db/pagination.ts";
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
    cover_url: null,
    created_at: row.created_at.toISOString(),
  };
}

/** The schedule fields, already parsed: a canonical zone name and normalized local times. */
```

</details>

**Tool call: `Bash`**

```sh
cat src/index.ts; cat src/lib/http/require-member.ts | head -50; echo $GATEHOUSE_PORT $COMPOSE_PROJECT_NAME; docker compose ps
```

<details><summary>Tool result</summary>

```
import { join } from "node:path";
import { createApp } from "./app.ts";
import { config } from "./config.ts";
import { loadAppSecret } from "./db/app-secrets.ts";
import { db } from "./db/client.ts";
import { applySchema, waitForDatabase } from "./db/migrate.ts";
import { purgeStaleAuthRows } from "./lib/auth/login.ts";
import { warmDummyHash } from "./lib/auth/passwords.ts";
import { setCursorKey } from "./lib/pagination.ts";

const env = config();
const sql = db();
await waitForDatabase(sql);
await applySchema(sql, join(import.meta.dir, "..", "db", "schema"));
setCursorKey(await loadAppSecret(sql, "pagination_cursor_key"));
await warmDummyHash();

const purgeTimer = setInterval(() => {
  purgeStaleAuthRows().catch((error: unknown) => {
    const name = error instanceof Error ? error.name : typeof error;
    console.error(JSON.stringify({ level: "error", msg: "auth_purge_failed", error: name }));
  });
}, 60_000);

const app = createApp();
const server = Bun.serve({ port: env.PORT, fetch: app.fetch });
console.log(JSON.stringify({ level: "info", msg: "listening", port: server.port }));

async function shutdown(): Promise<void> {
  clearInterval(purgeTimer);
  await server.stop();
  await sql.end({ timeout: 5 });
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown());
process.on("SIGINT", () => void shutdown());
import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import type { AuthEnv } from "./require-auth.ts";
import { type EventScope, resolveEventScope } from "../events/scope.ts";
import { findRole, type Role } from "../orgs/orgs.ts";
import { parseId } from "../validation.ts";
import { ApiError } from "./errors.ts";

export type MemberEnv = AuthEnv & {
  Variables: { orgId: string; role: Role; eventScope: EventScope };
};

/**
 * The shared tenant access check for every route under `/api/orgs/:orgId`, mounted once in
 * `src/app.ts` after `requireAuth`. A missing org and a non-Member get the same 404, so nobody learns that
 * another tenant's org exists. Handlers read `c.var.orgId`, `c.var.role` and `c.var.eventScope`.
 */
export const requireMember = createMiddleware<MemberEnv>(async (c, next) => {
  const orgId = parseId(c.req.param("orgId"));
  const role = orgId ? await findRole(orgId, c.var.user.id) : null;
  if (!orgId || !role) throw new ApiError("not_found", "Organization not found.");
  c.set("orgId", orgId);
  c.set("role", role);
  // Resolved once per request (ADR 0003); event lookups and lists apply it.
  c.set("eventScope", resolveEventScope(role));
  await next();
});

/**
 * 403 `forbidden` unless the caller is an Owner. Call it inside the handler after any 404
 * for path resources and before reading the body, to keep 404 → 403 → 400.
 */
export function assertOwner(c: Context<MemberEnv>): void {
  if (c.var.role !== "owner") {
    throw new ApiError("forbidden", "Only owners can do this.");
  }
}
8090 gh-15-covers
NAME      IMAGE     COMMAND   SERVICE   CREATED   STATUS    PORTS
```

</details>

**Tool call: `Bash`**

```sh
echo "URL=$GATEHOUSE_URL"; bun install >/dev/null 2>&1; bun run start 2>&1 | tail -3
```
```json
{
  "timeout": 300000
}
```

<details><summary>Tool result</summary>

```
URL=http://localhost:8090
 Container gh-15-covers-db-1 Healthy 
 Container gh-15-covers-secrets-1 Exited 
 Container gh-15-covers-api-1 Healthy
```

</details>

### 🤖 Assistant · 18:48:27Z

Now the tests (red first).

**Tool call: `Write`**

```json
{
  "file_path": "/Users/main/Code/antler-hackathon-2026/gatehouse-wt/15-covers/src/test/covers.ts",
  "content": "import { baseUrl } from \"./http.ts\";\nimport { api } from \"./http.ts\";\n\n/** Largest cover accepted: 5 MB (5,242,880 bytes). */\nexport const MAX_COVER_BYTES = 5_242_880;\n\nconst PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];\nconst JPEG_SIGNATURE = [0xff, 0xd8, 0xff, 0xe0];\n\n/** Bytes that start with `signature` and are padded to `size` with a repeating pattern. */\nfunction imageBytes(signature: number[], size: number): Uint8Array {\n  const bytes = new Uint8Array(size);\n  for (let i = 0; i < size; i++) bytes[i] = i % 251;\n  bytes.set(signature.slice(0, size));\n  return bytes;\n}\n\nexport const pngBytes = (size = 64) => imageBytes(PNG_SIGNATURE, size);\nexport const jpegBytes = (size = 64) => imageBytes(JPEG_SIGNATURE, size);\n\n/** A multipart upload of `bytes` as the `file` field (or another field name). */\nexport function coverForm(\n  bytes: Uint8Array,\n  { filename = \"cover.png\", type = \"image/png\", field = \"file\" } = {},\n): FormData {\n  const form = new FormData();\n  form.append(field, new File([bytes], filename, { type }));\n  return form;\n}\n\nexport const coverPath = (orgId: string, eventId: string) =>\n  `/api/orgs/${orgId}/events/${eventId}/cover`;\n\nexport const uploadCover = (orgId: string, eventId: string, token: string, body: BodyInit) =>\n  api(coverPath(orgId, eventId), {\n    method: \"PUT\",\n    headers: token ? { authorization: `Bearer ${token}` } : {},\n    body,\n  });\n\n/** Fetches the public cover as raw bytes. */\nexport async function fetchCover(eventId: string) {\n  const response = await fetch(`${baseUrl}/api/events/${eventId}/cover`);\n  return {\n    status: response.status,\n    contentType: response.headers.get(\"content-type\"),\n    bytes: new Uint8Array(await response.arrayBuffer()),\n  };\n}\n"
}
```

**Tool call: `Write`**

```json
{
  "file_path": "/Users/main/Code/antler-hackathon-2026/gatehouse-wt/15-covers/src/covers.integration.test.ts",
  "content": "import { randomUUID } from \"node:crypto\";\nimport { describe, expect, it } from \"vitest\";\nimport { registeredUser } from \"./test/auth.ts\";\nimport {\n  coverForm,\n  coverPath,\n  fetchCover,\n  jpegBytes,\n  MAX_COVER_BYTES,\n  pngBytes,\n  uploadCover,\n} from \"./test/covers.ts\";\nimport { createdEventId, eventAction, publishedEvent } from \"./test/events.ts\";\nimport { api, baseUrl } from \"./test/http.ts\";\nimport { authed, orgWithMember, orgWithOwner } from \"./test/orgs.ts\";\n\nconst coverUrl = (eventId: string) => `/api/events/${eventId}/cover`;\n\ndescribe(\"PUT /api/orgs/{orgId}/events/{eventId}/cover\", () => {\n  it(\"lets staff upload a PNG, sets cover_url, and serves it once published\", async () => {\n    const { orgId, owner, member } = await orgWithMember(\"staff\");\n    const { eventId } = await publishedEvent(orgId, owner.token);\n    const png = pngBytes(1000);\n\n    const response = await uploadCover(orgId, eventId, member.token, coverForm(png));\n    expect(response.status).toBe(200);\n    expect(response.body).toEqual({ cover_url: coverUrl(eventId) });\n\n    const orgView = await api(`/api/orgs/${orgId}/events/${eventId}`, authed(owner.token));\n    expect(orgView.body).toMatchObject({ event: { cover_url: coverUrl(eventId) } });\n    const publicView = await api(`/api/events/${eventId}`);\n    expect(publicView.body).toMatchObject({ event: { cover_url: coverUrl(eventId) } });\n\n    const served = await fetchCover(eventId);\n    expect(served.status).toBe(200);\n    expect(served.contentType).toBe(\"image/png\");\n    expect(served.bytes).toEqual(png);\n  });\n\n  it(\"detects the type from the bytes, not the filename or Content-Type\", async () => {\n    const { orgId, owner } = await orgWithOwner();\n    const { eventId } = await publishedEvent(orgId, owner.token);\n    const jpeg = jpegBytes(500);\n    const form = coverForm(jpeg, { filename: \"cover.png\", type: \"image/png\" });\n\n    expect((await uploadCover(orgId, eventId, owner.token, form)).status).toBe(200);\n    const served = await fetchCover(eventId);\n    expect(served.contentType).toBe(\"image/jpeg\");\n    expect(served.bytes).toEqual(jpeg);\n  });\n\n  it(\"gives 400 unsupported_media_type for anything that isn't PNG or JPEG\", async () => {\n    const { orgId, owner } = await orgWithOwner();\n    const eventId = await createdEventId(orgId, owner.token);\n    const gif = new TextEncoder().encode(\"GIF89a........\");\n    const svg = new TextEncoder().encode(\"<svg xmlns='http://www.w3.org/2000/svg'/>\");\n    for (const bytes of [gif, svg, new Uint8Array(0), pngBytes(7)]) {\n      const form = coverForm(bytes, { filename: \"cover.png\", type: \"image/png\" });\n      const response = await uploadCover(orgId, eventId, owner.token, form);\n      expect(response.status).toBe(400);\n      expect(response.body).toMatchObject({ error: { code: \"unsupported_media_type\" } });\n    }\n    const event = await api(`/api/orgs/${orgId}/events/${eventId}`, authed(owner.token));\n    expect(event.body).toMatchObject({ event: { cover_url: null } });\n  });\n\n  it(\"accepts exactly 5,242,880 bytes and gives 413 for one more\", async () => {\n    const { orgId, owner } = await orgWithOwner();\n    const { eventId } = await publishedEvent(orgId, owner.token);\n    const atLimit = pngBytes(MAX_COVER_BYTES);\n    expect((await uploadCover(orgId, eventId, owner.token, coverForm(atLimit))).status).toBe(200);\n    expect((await fetchCover(eventId)).bytes.byteLength).toBe(MAX_COVER_BYTES);\n\n    const over = await uploadCover(\n      orgId,\n      eventId,\n      owner.token,\n      coverForm(pngBytes(MAX_COVER_BYTES + 1)),\n    );\n    expect(over.status).toBe(413);\n    expect(over.body).toMatchObject({ error: { code: \"payload_too_large\" } });\n    expect((await fetchCover(eventId)).bytes.byteLength).toBe(MAX_COVER
… [5342 more characters truncated]
```

<details><summary>Tool result</summary>

```
File created successfully at: /Users/main/Code/antler-hackathon-2026/gatehouse-wt/15-covers/src/test/covers.ts (file state is current in your context — no need to Read it back)
```

</details>

<details><summary>Tool result</summary>

```
File created successfully at: /Users/main/Code/antler-hackathon-2026/gatehouse-wt/15-covers/src/covers.integration.test.ts (file state is current in your context — no need to Read it back)
```

</details>

**Tool call: `Bash`**

```sh
bun --bun vitest run --config vitest.integration.config.ts src/covers.integration.test.ts 2>&1 | grep -E "✓|×|FAIL|Tests" | head -20
```
```json
{
  "timeout": 180000
}
```

<details><summary>Tool result</summary>

```
× lets staff upload a PNG, sets cover_url, and serves it once published 166ms
     × detects the type from the bytes, not the filename or Content-Type 43ms
     × gives 400 unsupported_media_type for anything that isn't PNG or JPEG 43ms
     × accepts exactly 5,242,880 bytes and gives 413 for one more 50ms
     × gives 413 to a streamed body with no Content-Length once it passes the limit 80ms
     × replaces the previous cover 43ms
     × gives 400 validation_error without a multipart body or a file field 51ms
     × gives 409 event_cancelled for a cancelled event, after checking the file 41ms
     × gives 404 for drafts, cancelled and unknown events, and events without a cover 53ms
⎯⎯⎯⎯⎯⎯⎯ Failed Tests 9 ⎯⎯⎯⎯⎯⎯⎯
 FAIL  src/covers.integration.test.ts > PUT /api/orgs/{orgId}/events/{eventId}/cover > lets staff upload a PNG, sets cover_url, and serves it once published
 FAIL  src/covers.integration.test.ts > PUT /api/orgs/{orgId}/events/{eventId}/cover > detects the type from the bytes, not the filename or Content-Type
 FAIL  src/covers.integration.test.ts > PUT /api/orgs/{orgId}/events/{eventId}/cover > gives 400 unsupported_media_type for anything that isn't PNG or JPEG
 FAIL  src/covers.integration.test.ts > PUT /api/orgs/{orgId}/events/{eventId}/cover > accepts exactly 5,242,880 bytes and gives 413 for one more
 FAIL  src/covers.integration.test.ts > PUT /api/orgs/{orgId}/events/{eventId}/cover > gives 413 to a streamed body with no Content-Length once it passes the limit
 FAIL  src/covers.integration.test.ts > PUT /api/orgs/{orgId}/events/{eventId}/cover > replaces the previous cover
 FAIL  src/covers.integration.test.ts > PUT /api/orgs/{orgId}/events/{eventId}/cover > gives 400 validation_error without a multipart body or a file field
 FAIL  src/covers.integration.test.ts > PUT /api/orgs/{orgId}/events/{eventId}/cover > gives 409 event_cancelled for a cancelled event, after checking the file
 FAIL  src/covers.integration.test.ts > GET /api/events/{eventId}/cover > gives 404 for drafts, cancelled and unknown events, and events without a cover
      Tests  9 failed | 1 passed (10)
```

</details>

### 🤖 Assistant · 18:49:04Z

Red as expected. Now the implementation: schema, image-type helper, upload reader, lib, routes.

**Tool call: `Bash`**

```sh
cat > db/schema/05-event-covers.sql <<'EOF'
-- An Event's cover image: at most one per event, replaced by each upload. The bytes live
-- here, apart from the events row, so event reads never load them.
CREATE TABLE IF NOT EXISTS event_covers (
  event_id uuid PRIMARY KEY REFERENCES events (id) ON DELETE CASCADE,
  content_type text NOT NULL CHECK (content_type IN ('image/png', 'image/jpeg')),
  bytes bytea NOT NULL CHECK (octet_length(bytes) <= 5242880),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Whether the event has a cover, so event objects can show `cover_url` without a join.
ALTER TABLE events ADD COLUMN IF NOT EXISTS has_cover boolean NOT NULL DEFAULT false;
EOF
cat src/lib/validation.test.ts | head -15; cat src/db/schema-files.test.ts | head -30
```

<details><summary>Tool result</summary>

```
import { describe, expect, it } from "vitest";
import { parseId, utcTimestampSchema } from "./validation.ts";

describe("parseId", () => {
  it("accepts a UUID", () => {
    expect(parseId("6f1c9a5e-3b2d-4c8e-9f7a-1d2e3f4a5b6c")).toBe(
      "6f1c9a5e-3b2d-4c8e-9f7a-1d2e3f4a5b6c",
    );
  });

  it("lowercases an uppercase UUID", () => {
    expect(parseId("6F1C9A5E-3B2D-4C8E-9F7A-1D2E3F4A5B6C")).toBe(
      "6f1c9a5e-3b2d-4c8e-9f7a-1d2e3f4a5b6c",
    );
  });
import { describe, expect, it } from "vitest";
import { orderSchemaFiles } from "./schema-files.ts";

describe("orderSchemaFiles", () => {
  it("applies numbered table files in order, then functions", () => {
    expect(
      orderSchemaFiles([
        "functions/orders/pay.sql",
        "10-orders.sql",
        "02-users.sql",
        "functions/events/publish.sql",
        "README.md",
        "00-app-secrets.sql",
        "functions/orders",
      ]),
    ).toEqual([
      "00-app-secrets.sql",
      "02-users.sql",
      "10-orders.sql",
      "functions/events/publish.sql",
      "functions/orders/pay.sql",
    ]);
  });

  it("refuses .sql files in other folders rather than skipping them", () => {
    expect(() => orderSchemaFiles(["01-users.sql", "views/totals.sql"])).toThrow(/views/);
  });
});
```

</details>

**Tool call: `Bash`**

```sh
mkdir -p src/lib/covers
cat > src/lib/covers/image-type.ts <<'EOF'
/** The cover image types the spec allows. */
export type CoverContentType = "image/png" | "image/jpeg";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];

function startsWith(bytes: Uint8Array, signature: readonly number[]): boolean {
  return bytes.length >= signature.length && signature.every((byte, i) => bytes[i] === byte);
}

/**
 * The image type named by a file's leading magic bytes, or null when it is neither PNG nor
 * JPEG. The filename and declared Content-Type are never consulted.
 */
export function detectImageType(bytes: Uint8Array): CoverContentType | null {
  if (startsWith(bytes, PNG_SIGNATURE)) return "image/png";
  if (startsWith(bytes, JPEG_SIGNATURE)) return "image/jpeg";
  return null;
}
EOF
cat > src/lib/covers/image-type.test.ts <<'EOF'
import { describe, expect, it } from "vitest";
import { detectImageType } from "./image-type.ts";

const bytes = (...values: number[]) => new Uint8Array(values);

describe("detectImageType", () => {
  it("recognises the PNG signature", () => {
    expect(detectImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))).toBe(
      "image/png",
    );
  });

  it("recognises the JPEG start-of-image marker", () => {
    expect(detectImageType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(detectImageType(bytes(0xff, 0xd8, 0xff, 0xdb))).toBe("image/jpeg");
  });

  it("rejects truncated signatures, empty files and other formats", () => {
    expect(detectImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a))).toBeNull();
    expect(detectImageType(bytes(0xff, 0xd8))).toBeNull();
    expect(detectImageType(bytes())).toBeNull();
    expect(detectImageType(new TextEncoder().encode("GIF89a"))).toBeNull();
    expect(detectImageType(bytes(0x52, 0x49, 0x46, 0x46))).toBeNull();
  });
});
EOF
bun --bun vitest run src/lib/covers 2>&1 | tail -3
```

<details><summary>Tool result</summary>

```
Start at  13:49:16
   Duration  114ms (transform 58%, import 19%, tests 16%, worker 8%)
```

</details>

**Tool call: `Write`**

```json
{
  "file_path": "/Users/main/Code/antler-hackathon-2026/gatehouse-wt/15-covers/src/lib/http/upload.ts",
  "content": "import { ApiError } from \"./errors.ts\";\n\n/**\n * Room for the multipart framing around the file: boundaries, part headers and any small\n * extra fields. A body can exceed the file limit by this much before reading stops.\n */\nconst MULTIPART_OVERHEAD_BYTES = 64 * 1024;\n\nfunction tooLarge(): ApiError {\n  return new ApiError(\"payload_too_large\", \"The file is too large.\");\n}\n\n/** Reads a body, stopping with 413 as soon as it passes `maxBytes`. */\nasync function readCapped(request: Request, maxBytes: number): Promise<Uint8Array> {\n  const declared = Number(request.headers.get(\"content-length\") ?? 0);\n  if (declared > maxBytes) throw tooLarge();\n  if (!request.body) return new Uint8Array(0);\n  const chunks: Uint8Array[] = [];\n  let size = 0;\n  // Bun types request bodies as ReadableStream<any>; they always yield bytes.\n  const reader = (request.body as ReadableStream<Uint8Array>).getReader();\n  for (;;) {\n    const { done, value } = await reader.read();\n    if (done) break;\n    size += value.byteLength;\n    if (size > maxBytes) {\n      // Stop reading: the rest of the body is never buffered.\n      void reader.cancel().catch(() => {});\n      throw tooLarge();\n    }\n    chunks.push(value);\n  }\n  return Buffer.concat(chunks);\n}\n\n/**\n * The bytes of the `field` file in a `multipart/form-data` body. The body is read as a\n * stream and abandoned with 413 `payload_too_large` once it can't hold a file of at most\n * `maxFileBytes`, so an oversized upload is never buffered whole. A body that isn't\n * multipart, can't be parsed, or has no file in `field` is 400 `validation_error`. Call it\n * only after auth and access checks.\n */\nexport async function readUploadedFile(\n  request: Request,\n  field: string,\n  maxFileBytes: number,\n): Promise<Uint8Array> {\n  const contentType = request.headers.get(\"content-type\") ?? \"\";\n  if (!/^multipart\\/form-data\\s*;.*boundary=/i.test(contentType)) {\n    throw new ApiError(\"validation_error\", \"Send the file as multipart/form-data.\");\n  }\n  const body = await readCapped(request, maxFileBytes + MULTIPART_OVERHEAD_BYTES);\n  let form: FormData;\n  try {\n    form = await new Response(body, { headers: { \"content-type\": contentType } }).formData();\n  } catch {\n    throw new ApiError(\"validation_error\", \"The multipart body is malformed.\");\n  }\n  const file = form.get(field);\n  if (!(file instanceof Blob)) {\n    throw new ApiError(\"validation_error\", `${field}: a file is required.`);\n  }\n  if (file.size > maxFileBytes) throw tooLarge();\n  return new Uint8Array(await file.arrayBuffer());\n}\n"
}
```

<details><summary>Tool result</summary>

```
File created successfully at: /Users/main/Code/antler-hackathon-2026/gatehouse-wt/15-covers/src/lib/http/upload.ts (file state is current in your context — no need to Read it back)
```

</details>

**Tool call: `Bash`**

```sh
cat > src/lib/covers/covers.ts <<'EOF'
import { db } from "../../db/client.ts";
import type { CoverContentType } from "./image-type.ts";

/** Largest cover accepted: 5 MB (5,242,880 bytes). */
export const MAX_COVER_BYTES = 5_242_880;

/** Where anyone can fetch an Event's cover once it is published. */
export function coverUrl(eventId: string): string {
  return `/api/events/${eventId}/cover`;
}

export type SaveCoverResult =
  { ok: true; cover_url: string } | { ok: false; code: "not_found" | "event_cancelled" };

/**
 * Stores an Event's cover, replacing any earlier one. The event row is locked, so the
 * upload can't interleave with cancellation: a cancelled Event's cover is frozen.
 */
export async function saveCover(
  orgId: string,
  eventId: string,
  contentType: CoverContentType,
  bytes: Uint8Array,
): Promise<SaveCoverResult> {
  return db().begin(async (tx): Promise<SaveCoverResult> => {
    const [event] = await tx<{ status: string }[]>`
      SELECT status FROM events WHERE id = ${eventId} AND org_id = ${orgId} FOR UPDATE`;
    if (!event) return { ok: false, code: "not_found" };
    if (event.status === "cancelled") return { ok: false, code: "event_cancelled" };
    await tx`
      INSERT INTO event_covers (event_id, content_type, bytes)
      VALUES (${eventId}, ${contentType}, ${Buffer.from(bytes)})
      ON CONFLICT (event_id) DO UPDATE
        SET content_type = EXCLUDED.content_type, bytes = EXCLUDED.bytes, updated_at = now()`;
    await tx`UPDATE events SET has_cover = true, updated_at = now() WHERE id = ${eventId}`;
    return { ok: true, cover_url: coverUrl(eventId) };
  });
}

export type Cover = { contentType: CoverContentType; bytes: Uint8Array };

/** A published Event's cover, or null for drafts, cancelled and unknown Events. */
export async function getPublishedCover(eventId: string): Promise<Cover | null> {
  const [row] = await db()<{ content_type: CoverContentType; bytes: Buffer }[]>`
    SELECT c.content_type, c.bytes
    FROM event_covers c JOIN events e ON e.id = c.event_id
    WHERE c.event_id = ${eventId} AND e.status = 'published'`;
  return row ? { contentType: row.content_type, bytes: new Uint8Array(row.bytes) } : null;
}
EOF
python3 - <<'EOF'
p='src/lib/events/events.ts'
s=open(p).read()
s=s.replace('import { buildPage','import { coverUrl } from "../covers/covers.ts";\nimport { buildPage',1)
s=s.replace('  status: EventStatus;\n  created_at: Date;\n};','  status: EventStatus;\n  has_cover: boolean;\n  created_at: Date;\n};',1)
s=s.replace('  "status",\n  "created_at",\n] as const;','  "status",\n  "has_cover",\n  "created_at",\n] as const;',1)
s=s.replace('    cover_url: null,','    cover_url: row.has_cover ? coverUrl(row.id) : null,',1)
open(p,'w').write(s)
EOF
git diff --stat
```

<details><summary>Tool result</summary>

```
src/lib/events/events.ts | 5 ++++-
 1 file changed, 4 insertions(+), 1 deletion(-)
```

</details>

**Tool call: `Bash`**

```sh
cat > src/routes/covers.ts <<'EOF'
import { Hono } from "hono";
import { getPublishedCover, MAX_COVER_BYTES, saveCover } from "../lib/covers/covers.ts";
import { detectImageType } from "../lib/covers/image-type.ts";
import { ApiError } from "../lib/http/errors.ts";
import type { MemberEnv } from "../lib/http/require-member.ts";
import { readUploadedFile } from "../lib/http/upload.ts";
import { parseId } from "../lib/validation.ts";
import { orgEvent } from "./events.ts";

/** Uploading an Event's cover (Owners and Staff). Auth and membership come from src/app.ts. */
export const orgCoverRoutes = new Hono<MemberEnv>();

orgCoverRoutes.put("/orgs/:orgId/events/:eventId/cover", async (c) => {
  const event = await orgEvent(c);
  const bytes = await readUploadedFile(c.req.raw, "file", MAX_COVER_BYTES);
  const contentType = detectImageType(bytes);
  if (!contentType) {
    throw new ApiError("unsupported_media_type", "Covers must be PNG or JPEG images.");
  }
  const result = await saveCover(c.var.orgId, event.id, contentType, bytes);
  if (!result.ok) {
    if (result.code === "not_found") throw new ApiError("not_found", "Event not found.");
    throw new ApiError("event_cancelled", "This event is cancelled.");
  }
  return c.json({ cover_url: result.cover_url });
});

/** Serving a published Event's cover to anyone. Tokens are ignored. */
export const publicCoverRoutes = new Hono();

publicCoverRoutes.get("/events/:eventId/cover", async (c) => {
  const eventId = parseId(c.req.param("eventId"));
  const cover = eventId ? await getPublishedCover(eventId) : null;
  if (!cover) throw new ApiError("not_found", "Cover not found.");
  return c.body(cover.bytes, 200, {
    "content-type": cover.contentType,
    "x-content-type-options": "nosniff",
    "cache-control": "no-cache",
  });
});
EOF
python3 - <<'EOF'
p='src/app.ts'
s=open(p).read()
s=s.replace('import { orgEventRoutes }','import { orgCoverRoutes, publicCoverRoutes } from "./routes/covers.ts";\nimport { orgEventRoutes }',1)
s=s.replace('  app.route("/api", ticketTypeRoutes);\n','  app.route("/api", ticketTypeRoutes);\n  app.route("/api", orgCoverRoutes);\n',1)
s=s.replace('  app.route("/api", publicEventRoutes);\n','  app.route("/api", publicEventRoutes);\n  app.route("/api", publicCoverRoutes);\n',1)
open(p,'w').write(s)
EOF
bun typecheck 2>&1 | tail -5 && bun run start 2>&1 | tail -1 && bun --bun vitest run --config vitest.integration.config.ts src/covers.integration.test.ts 2>&1 | grep -E "✓|×|Tests|Error|expected" | head -30
```
```json
{
  "timeout": 400000
}
```

<details><summary>Tool result</summary>

```
1  src/covers.integration.test.ts:133
  1  src/lib/http/upload.ts:55
  1  src/routes/covers.ts:35
  1  src/test/covers.ts:34
error: script "typecheck" exited with code 1
 Container gh-15-covers-api-1 Healthy 
      Tests  10 passed (10)
```

</details>

**Tool call: `Bash`**

```sh
bun typecheck 2>&1 | grep -B2 -A6 "error" | head -60
```

<details><summary>Tool result</summary>

```
$ bun check
<error file="src/covers.integration.test.ts" line="133" column="19" code="TS2304">
Cannot find name 'BodyInit'.
<source>
130 |     const eventId = await createdEventId(orgId, owner.token);
131 |     const noFile = new FormData();
132 |     noFile.append("file", "not a file");
133 |     const bodies: BodyInit[] = [
--
135 |       coverForm(pngBytes(), { field: "image" }),
</source>
</error>
<error file="src/lib/http/upload.ts" line="55" column="5" code="TS2322">
Type 'import("/Users/main/Code/antler-hackathon-2026/gatehouse-wt/15-covers/node_modules/undici-types/formdata").FormData' is not assignable to type 'FormData'.
  The types returned by 'values().next(...)' are incompatible between these types.
    Type 'IteratorResult<FormDataEntryValue, undefined>' is not assignable to type 'IteratorResult<string, any>'.
      Type 'IteratorYieldResult<FormDataEntryValue>' is not assignable to type 'IteratorResult<string, any>'.
        Type 'IteratorYieldResult<FormDataEntryValue>' is not assignable to type 'IteratorYieldResult<string>'.
          Type 'FormDataEntryValue' is not assignable to type 'string'.
--
         ^^^^
56 |   } catch {
57 |     throw new ApiError("validation_error", "The multipart body is malformed.");
</source>
</error>
<error file="src/routes/covers.ts" line="35" column="17" code="TS2769">
No overload matches this call.
  The last overload gave the following error.
    Argument of type 'Uint8Array<ArrayBufferLike>' is not assignable to parameter of type 'null'.
<source>
32 |   const eventId = parseId(c.req.param("eventId"));
33 |   const cover = eventId ? await getPublishedCover(eventId) : null;
34 |   if (!cover) throw new ApiError("not_found", "Cover not found.");
35 |   return c.body(cover.bytes, 200, {
--
</source>
<related file="node_modules/hono/dist/types/context.d.ts" line="95" column="3">The last overload is declared here.</related>
</error>
<error file="src/test/covers.ts" line="34" column="82" code="TS2304">
Cannot find name 'BodyInit'.
<source>
31 | export const coverPath = (orgId: string, eventId: string) =>
32 |   `/api/orgs/${orgId}/events/${eventId}/cover`;
33 | 
34 | export const uploadCover = (orgId: string, eventId: string, token: string, body: BodyInit) =>
--
36 |     method: "PUT",
</source>
</error>
Found 4 errors in 4 files, checked 60 files [67.59ms]

  1  src/covers.integration.test.ts:133
  1  src/lib/http/upload.ts:55
  1  src/routes/covers.ts:35
  1  src/test/covers.ts:34
error: script "typecheck" exited with code 1
```

</details>

### 🤖 Assistant · 18:49:53Z

All 10 cover tests pass; fixing four type errors now.

**Tool call: `Bash`**

```sh
python3 - <<'EOF'
import re
for p in ['src/covers.integration.test.ts','src/test/covers.ts']:
    s=open(p).read(); s=s.replace('BodyInit','RequestInit["body"]'); open(p,'w').write(s)
p='src/lib/http/upload.ts'; s=open(p).read()
s=s.replace('  let form: FormData;\n','  let form: Awaited<ReturnType<Response["formData"]>>;\n'); open(p,'w').write(s)
p='src/routes/covers.ts'; s=open(p).read()
s=s.replace('c.body(cover.bytes,','c.body(cover.bytes.buffer as ArrayBuffer,'); open(p,'w').write(s)
EOF
bun typecheck 2>&1 | grep -A8 "<error" | head -30
```

<details><summary>Tool result</summary>

```
(Bash completed with no output)
```

</details>

**Tool call: `Bash`**

```sh
python3 - <<'EOF'
p='DECISIONS.md'; s=open(p).read()
add='''
## Cover images

- **Covers are stored in Postgres** (`event_covers`, one row per Event, `bytea`), so they persist across restarts and `down -v` clears them with everything else. The events row only carries `has_cover`.
- **`cover_url` is the relative path `/api/events/{id}/cover`**, the same for every upload. It is set as soon as a cover is uploaded, even on a draft, but the image is served only while the Event is published; otherwise it is 404. Responses carry `Cache-Control: no-cache` so a replaced cover is never served stale.
- **The 5 MB limit applies to the file, not the request.** The body is read as a stream and abandoned with 413 once it passes 5,242,880 bytes plus 64 KiB of multipart framing, or at once when `Content-Length` already says so. A file of exactly 5,242,880 bytes is accepted.
- **Type detection reads magic bytes only**: PNG's 8-byte signature or JPEG's `FF D8 FF`. An empty file or anything else is 400 `unsupported_media_type`. A body that isn't `multipart/form-data`, can't be parsed, or has no file in `file` is 400 `validation_error`.
- **Uploads check 404 → 413/400 → 409.** A cancelled Event's cover is frozen: a valid upload gets 409 `event_cancelled`, like PATCH. The upload locks the event row, so it can't race cancellation.
'''
s=s.replace('\n## Webhooks', add+'\n## Webhooks',1); open(p,'w').write(s)
EOF
bun lint 2>&1 | tail -5; bun fmt >/dev/null 2>&1; git status --short
```

<details><summary>Tool result</summary>

```
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
36 |     "content-type": cover.contentType,
</source>
</warning>
Linted 60 files [118.59ms]
 M DECISIONS.md
 M src/app.ts
 M src/lib/events/events.ts
?? db/schema/05-event-covers.sql
?? src/covers.integration.test.ts
?? src/lib/covers/
?? src/lib/http/upload.ts
?? src/routes/covers.ts
?? src/test/covers.ts
```

</details>

**Tool call: `Bash`**

```sh
bun lint 2>&1 | grep -B3 -A12 "<warning" | head -40
```

<details><summary>Tool result</summary>

```
<warning file="src/covers.integration.test.ts" line="103" column="76" rule="@typescript-eslint/no-unnecessary-type-assertion" fixable="true">
This assertion is unnecessary since the receiver accepts the original type of the expression.
<source>
101 |       },
102 |     });
103 |     const response = await fetch(`${baseUrl}${coverPath(orgId, eventId)}`, {
                                                                                 ^
104 |       method: "PUT",
</source>
</warning>
<warning file="src/covers.integration.test.ts" line="151" column="11" rule="unicorn/consistent-function-scoping">
Function `form` does not capture any variables from its parent scope
<source>
149 |     const theirEvent = await createdEventId(theirs.orgId, theirs.owner.token);
150 |     const stranger = await registeredUser();
151 |     const form = () => coverForm(pngBytes());
                ^^^^
</source>
<help>Move `form` to the outer scope to avoid recreating it on every call.</help>
</warning>
<warning file="src/routes/covers.ts" line="35" column="17" rule="@typescript-eslint/no-unsafe-type-assertion">
Unsafe type assertion: type 'ArrayBuffer' is more narrow than the original type.
<source>
33 |   const cover = eventId ? await getPublishedCover(eventId) : null;
34 |   if (!cover) throw new ApiError("not_found", "Cover not found.");
35 |   return c.body(cover.bytes.buffer as ArrayBuffer, 200, {
                     ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
36 |     "content-type": cover.contentType,
</source>
</warning>
Linted 60 files [71.96ms]
```

</details>

**Tool call: `Bash`**

```sh
python3 - <<'EOF'
p='src/routes/covers.ts'; s=open(p).read()
s=s.replace('cover.bytes.buffer as ArrayBuffer,','cover.bytes,'); open(p,'w').write(s)
p='src/lib/covers/covers.ts'; s=open(p).read()
s=s.replace('export type Cover = { contentType: CoverContentType; bytes: Uint8Array };','export type Cover = { contentType: CoverContentType; bytes: Uint8Array<ArrayBuffer> };'); open(p,'w').write(s)
p='src/covers.integration.test.ts'; s=open(p).read()
s=s.replace('      duplex: "half",\n    } as RequestInit);','      duplex: "half",\n    });')
s=s.replace('    const form = () => coverForm(pngBytes());\n','')
s=s.replace('form())','pngForm())')
s=s.replace('const coverUrl = (eventId: string) => `/api/events/${eventId}/cover`;','const coverUrl = (eventId: string) => `/api/events/${eventId}/cover`;\nconst pngForm = () => coverForm(pngBytes());')
open(p,'w').write(s)
EOF
bun fmt >/dev/null; bun typecheck 2>&1 | grep -A6 "<error"; bun lint 2>&1 | grep -A6 "<warning"
```

<details><summary>Tool result</summary>

```
Formatted 1 file, 65 unchanged [7.02ms]
```

</details>

### 🤖 Assistant · 18:50:11Z

Clean. Full verify against a fresh stack:

**Tool call: `Bash`**

```sh
docker compose down -v >/dev/null 2>&1; bun run start 2>&1 | tail -1; bun run verify 2>&1 | grep -E "Tests|FAIL|×" | head -20
```
```json
{
  "timeout": 600000
}
```

<details><summary>Tool result</summary>

```
Container gh-15-covers-api-1 Healthy 
      Tests  94 passed (94)
      Tests  155 passed (155)
```

</details>

**Tool call: `Bash`**

```sh
git add db/schema/05-event-covers.sql src/lib/covers src/lib/http/upload.ts src/lib/events/events.ts && git commit -qm "Store event covers and detect PNG/JPEG by magic bytes

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" && git add -A && git commit -qm "Add cover upload and public cover routes with integration tests

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" && git push -qu origin 15-covers 2>&1 | tail -2; git log --oneline -3
```

<details><summary>Tool result</summary>

```
remote:      https://github.com/jakegoodmandev/gatehouse/pull/new/15-covers        
remote: 
880d5ef Add cover upload and public cover routes with integration tests
8eff440 Store event covers and detect PNG/JPEG by magic bytes
f304278 Merge pull request #28 from jakegoodmandev/05-ticket-types
```

</details>

**Tool call: `Skill`**

```json
{
  "skill": "code-review",
  "args": "medium origin/main...HEAD"
}
```

<details><summary>Tool result</summary>

```
Skill "code-review" launched (forked execution, running in the background).

Running in the background as @code-review
```

</details>

**Tool call: `Yield`**

```json
{}
```

<details><summary>Tool result</summary>

```
The wait has ended. The line after this result says why.
```

</details>

**Tool call: `Bash`**

```sh
cd /private/tmp/claude-501/s/028418680151/scratchpad && cat > big.mjs <<'EOF'
const base = process.env.GATEHOUSE_URL;
const r = await fetch(base + "/api/auth/register", {method:"POST", headers:{"content-type":"application/json"}, body: JSON.stringify({email:`n${Date.now()}@ex.com`, password:"correct horse battery", name:"N"})});
const {token} = await r.json();
const o = await (await fetch(base+"/api/orgs",{method:"POST",headers:{"content-type":"application/json",authorization:`Bearer ${token}`},body:JSON.stringify({name:"A",slug:`s-${Date.now()}`})})).json();
const e = await (await fetch(base+`/api/orgs/${o.org.id}/events`,{method:"POST",headers:{"content-type":"application/json",authorization:`Bearer ${token}`},body:JSON.stringify({title:"T",timezone:"UTC",starts_at_local:"2027-01-01T10:00",ends_at_local:"2027-01-01T11:00"})})).json();
for (const size of [6_000_000, 20_000_000]) {
  const buf = new Uint8Array(size); buf.set([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]);
  const fd = new FormData(); fd.append("file", new Blob([buf]), "a.png");
  try { const res = await fetch(base+`/api/orgs/${o.org.id}/events/${e.event.id}/cover`,{method:"PUT",headers:{authorization:`Bearer ${token}`},body:fd}); console.log(size, res.status, await res.text()); }
  catch (err) { console.log(size, "ERR", err.cause?.code ?? err.message); }
}
console.log(process.env.TOKEN_OUT ? token : "");
EOF
for i in 1 2 3; do node big.mjs; done; head -c 7000000 /dev/zero > big.bin; curl -s -o /dev/null -w "curl %{http_code}\n" -X PUT -H "authorization: Bearer x" -F file=@big.bin $GATEHOUSE_URL/api/orgs/00000000-0000-0000-0000-000000000000/events/x/cover
```

<details><summary>Tool result</summary>

```
mise ERROR No version is set for shim: node
Set a global default version with one of the following:
mise use -g node@24.22.2
mise ERROR Version: 2026.10.17 macos-arm64 (2026-10-20)
mise ERROR Run with --verbose or MISE_VERBOSE=1 for more information
mise ERROR No version is set for shim: node
Set a global default version with one of the following:
mise use -g node@24.22.2
mise ERROR Version: 2026.10.17 macos-arm64 (2026-10-20)
mise ERROR Run with --verbose or MISE_VERBOSE=1 for more information
mise ERROR No version is set for shim: node
Set a global default version with one of the following:
mise use -g node@24.22.2
mise ERROR Version: 2026.10.17 macos-arm64 (2026-10-20)
mise ERROR Run with --verbose or MISE_VERBOSE=1 for more information
curl 401
Shell cwd was reset to /Users/main/Code/antler-hackathon-2026/gatehouse-wt/15-covers
```

</details>

**Tool call: `Bash`**

```sh
cd /private/tmp/claude-501/s/028418680151/scratchpad && N=$(mise which node --tool node@24 2>/dev/null || ls ~/.local/share/mise/installs/node/*/bin/node 2>/dev/null | head -1); echo "node=$N"; for i in 1 2 3; do $N big.mjs; done
```

<details><summary>Tool result</summary>

```
node=/Users/main/.local/share/mise/installs/node/24/bin/node
6000000 413 {"error":{"code":"payload_too_large","message":"The file is too large."}}
20000000 413 {"error":{"code":"payload_too_large","message":"The file is too large."}}

6000000 413 {"error":{"code":"payload_too_large","message":"The file is too large."}}
20000000 413 {"error":{"code":"payload_too_large","message":"The file is too large."}}

6000000 413 {"error":{"code":"payload_too_large","message":"The file is too large."}}
20000000 413 {"error":{"code":"payload_too_large","message":"The file is too large."}}
Shell cwd was reset to /Users/main/Code/antler-hackathon-2026/gatehouse-wt/15-covers
```

</details>

### 🤖 Assistant · 18:52:48Z

Node's fetch gets clean 413s for 6 MB and 20 MB uploads, so the connection-reset finding doesn't reproduce. Applying the smaller fixes now.

**Tool call: `Bash`**

```sh
python3 - <<'EOF'
p='src/covers.integration.test.ts'; s=open(p).read()
s=s.replace('expect(sent).toBeLessThan(50);','// Well short of the whole 200 MB, whatever the client buffers ahead.\n    expect(sent).toBeLessThan(150);'); open(p,'w').write(s)
p='src/lib/covers/covers.ts'; s=open(p).read()
s=s.replace('${Buffer.from(bytes)}','${Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)}'); open(p,'w').write(s)
p='DECISIONS.md'; s=open(p).read()
s=s.replace("has no file in `file` is 400 `validation_error`.","has no file in `file` is 400 `validation_error`. A `file` part without a `filename` is a text field to the multipart parser, so it is 400 `validation_error` too."); open(p,'w').write(s)
EOF
bun fmt >/dev/null; bun run verify:checks 2>&1 | tail -1; bun run start 2>&1 | tail -1; bun --bun vitest run --config vitest.integration.config.ts src/covers.integration.test.ts 2>&1 | grep Tests
```
```json
{
  "timeout": 400000
}
```

<details><summary>Tool result</summary>

```
Formatted 0 files, 66 unchanged [8.37ms]
All 66 files are formatted.
 Container gh-15-covers-api-1 Healthy 
      Tests  10 passed (10)
```

</details>

**Tool call: `Bash`**

```sh
git commit -qam "Address review: fewer copies, looser stream bound, note filename-less parts

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" && git push -q 2>&1 | tail -1; git diff origin/main --stat
```

<details><summary>Tool result</summary>

```
DECISIONS.md                      |   8 ++
 db/schema/05-event-covers.sql     |  11 +++
 src/app.ts                        |   3 +
 src/covers.integration.test.ts    | 202 ++++++++++++++++++++++++++++++++++++++
 src/lib/covers/covers.ts          |  49 +++++++++
 src/lib/covers/image-type.test.ts |  25 +++++
 src/lib/covers/image-type.ts      |  19 ++++
 src/lib/events/events.ts          |   5 +-
 src/lib/http/upload.ts            |  65 ++++++++++++
 src/routes/covers.ts              |  40 ++++++++
 src/test/covers.ts                |  53 ++++++++++
 11 files changed, 479 insertions(+), 1 deletion(-)
```

</details>

**Tool call: `Skill`**

```json
{
  "skill": "pr"
}
```

<details><summary>Tool result</summary>

```
Launching skill: pr
```

</details>

**Tool call: `Bash`**

````sh
cat > /private/tmp/claude-501/s/028418680151/scratchpad/pr.md <<'EOF'
Closes #16

## Summary

Staff and Owners upload a PNG or JPEG cover. Anyone can fetch a published Event's cover.

```text
PUT /api/orgs/{orgId}/events/{eventId}/cover
  requireAuth → requireMember → orgEvent (findEventInScope)  # 401 → 404
  readUploadedFile("file", 5,242,880)    # streams; 413 once body > 5 MB + 64 KiB framing
  detectImageType(bytes)                 # magic bytes only → 400 unsupported_media_type
  saveCover                              # locks event row; cancelled → 409; upsert event_covers, has_cover = true
  → 200 {cover_url: "/api/events/{id}/cover"}

GET /api/events/{eventId}/cover
  getPublishedCover   # published only, else 404 (drafts, cancelled, no cover, unknown)
  → bytes, Content-Type image/png | image/jpeg, nosniff, no-cache
```

```diff
 db/schema/
+├── 05-event-covers.sql      # event_covers (bytea) + events.has_cover
 src/
 ├── lib/
+│   ├── covers/              # image-type.ts (pure, unit-tested), covers.ts (SQL)
 │   └── http/
+│       └── upload.ts        # capped streaming multipart reader
 └── routes/
+    └── covers.ts
```

New DECISIONS section "Cover images": Postgres storage, relative `cover_url` (set even on drafts but served only while published), the limit applies to the file, 409 for cancelled Events (like PATCH), and a `file` part with no filename is a 400.

## Evidence

- **Before:** `src/covers.integration.test.ts` had 9 of 10 tests failing (no route).
  **After:** `bun run verify` passed: 94 unit and 155 integration tests against a fresh `down -v && up`.

Covered: PNG upload by Staff then served once published; a JPEG named `cover.png` is served as `image/jpeg`; GIF, SVG, an empty file and a truncated PNG signature each give 400; exactly 5,242,880 bytes gives 200 and one more byte gives 413 (the old cover is kept); an endless streamed body with no Content-Length gives 413 before most of it is sent; a new upload replaces the old one; 401 and 404 ordering, including another org's event; 409 for cancelled Events.

A separate check with Node 24 `fetch` (undici): 6 MB and 20 MB uploads with Content-Length get a clean 413, not a connection reset (3 runs).

## Merge Danger

**Door:** two-way

Additive table and column (`ADD COLUMN IF NOT EXISTS`). Reverting leaves an unused table.

**Blast Radius:** small

`EVENT_COLUMNS` gains `has_cover`, so every event object now shows a real `cover_url`. Branches that edit `EVENT_COLUMNS` (teams, orders) will hit a trivial merge conflict.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
gh pr create --base main --head 15-covers --title "15: Cover images" --body-file /private/tmp/claude-501/s/028418680151/scratchpad/pr.md
````

<details><summary>Tool result</summary>

```
https://github.com/jakegoodmandev/gatehouse/pull/33
hint: if you need to wait for this pull request to be reviewed, merged, or closed before continuing, use this instead of polling:
    gh event listen --resource https://github.com/jakegoodmandev/gatehouse/pull/33 --event com.github.pull_request.review.submitted.v1,com.github.pull_request.state.changed.v1
  - It prints the first event as a JSON line on stdout and exits; run it again to wait for the next one.
  - Add `--timeout` to stop waiting after a while, for example `--timeout 30m`; it then exits with status 8.
  - Events carry no details; read the pull request to see what changed.
  - It misses changes made before it starts, so read the pull request once it is running.
  - See `gh event listen --help` for other event types.
  - Event subscriptions are in preview and may not be enabled for your account.
```

</details>

**Tool call: `ToolSearch`**

```json
{
  "query": "select:SendMessage"
}
```

<details><summary>Tool result</summary>

```
{"type": "tool_reference", "tool_name": "SendMessage"}
```

</details>

**Tool call: `SendMessage`**

```json
{
  "to": "gatehouse-26",
  "summary": "Report PR 33 open for ticket 16",
  "message": "PR #33 open for #16 (Cover images). Branch 15-covers, base main.\n- Verify passed on a fresh down -v && up: 94 unit and 155 integration tests.\n- Uploads go through orgEvent → findEventInScope, so an event outside scope is 404.\n- Schema: new db/schema/05-event-covers.sql adds the event_covers table (bytea), plus `ALTER TABLE events ADD COLUMN has_cover`. EVENT_COLUMNS/EventRow gain `has_cover`, so expect a small conflict with 19-team-scope (it adds team_id in the same spots).\n- New DECISIONS section \"Cover images\": Postgres storage; cover_url is the relative /api/events/{id}/cover, set even on drafts but served only while published; the 5 MB limit applies to the file (body capped at 5 MB + 64 KiB framing while streaming); cancelled event → 409 event_cancelled after file validation (like PATCH); a `file` part without a filename → 400 validation_error.\n- No spec conflicts found.",
  "type": "message",
  "recipient": "gatehouse-26",
  "recipient_kind": "name",
  "content": "PR #33 open for #16 (Cover images). Branch 15-cov…"
}
```

<details><summary>Tool result</summary>

```
{"success":true,"message":"“Report PR 33 open for ticket 16” → gatehouse-26 (another Claude session on this machine; in that session's inbox, not yet read by its Claude — a [Cross-session delivery notice] follows if that session holds it (usually a different permission mode) or refuses it)","msg_id":"24419f15-8d75-45f4-8b34-3953804ac0ce"}
```

</details>

### 🤖 Assistant · 18:53:27Z

I opened PR #33 for #16 (Cover images) and told the orchestrator. `bun run verify` passes on a fresh `docker compose down -v && up`: 94 unit and 155 integration tests.

**What it does**
- **Upload:** `PUT /api/orgs/{orgId}/events/{eventId}/cover` takes a multipart `file`. It finds the event through `findEventInScope`, so an event outside the caller's scope gives 404.
- **Type check:** PNG or JPEG is detected from the first bytes of the file; anything else gives 400 `unsupported_media_type`.
- **Size limit:** the body is read as a stream. It stops with 413 `payload_too_large` once the body passes 5,242,880 bytes plus 64 KiB for the multipart wrapping, or at once if `Content-Length` is already too big. A file of exactly 5,242,880 bytes is accepted.
- **Storage:** covers live in a new Postgres table, one per event, and a new upload replaces the old one. Event objects show `cover_url`.
- **Serving:** `GET /api/events/{id}/cover` returns the image with the right `Content-Type`, for published events only. Drafts, cancelled events, events without a cover and unknown ids all get 404.

**Judgment calls (new "Cover images" section in `DECISIONS.md`)**
- `cover_url` is the relative path `/api/events/{id}/cover`. It's set as soon as a cover is uploaded, even on a draft, but the image is only served while the event is published.
- Uploading to a cancelled event gives 409 `event_cancelled`, after the file itself is checked, the same as editing a cancelled event.
- A `file` part sent without a filename gives 400 `validation_error`. The form parser treats it as text, so its bytes can't be checked reliably.

**Review fixes**
- The reviewer worried that a too-large upload could reset the connection instead of returning 413. Node's `fetch` got a clean 413 for 6 MB and 20 MB uploads in three runs, so I left that code as it is.
- I fixed two smaller findings: fewer copies of the image in memory per upload, and a looser limit in the streaming test so it doesn't fail on a fast machine.

**Merge conflict to expect:** this PR adds a `has_cover` field in the same places in `src/lib/events/events.ts` where the `19-team-scope` branch adds `team_id`. The conflict is small. I didn't find any conflicts with the spec.

I'm waiting for spec-check results and review comments from the orchestrator.

### 🤖 Assistant · 18:56:22Z

On it: replacing Bun's `formData()` with a small byte-level multipart parser, test first.

**Tool call: `Bash`**

```sh
python3 - <<'EOF'
p='src/covers.integration.test.ts'; s=open(p).read()
anchor='  it("replaces the previous cover", async () => {'
add='''  it("accepts a file part without a filename, keeping its bytes intact", async () => {
    const { orgId, owner } = await orgWithOwner();
    const { eventId } = await publishedEvent(orgId, owner.token);
    // Every byte value, so any text decoding would corrupt it.
    const png = pngBytes(2048);
    const boundary = "----no-filename";
    const body = Buffer.concat([
      Buffer.from(
        `--${boundary}\\r\\nContent-Disposition: form-data; name="note"\\r\\n\\r\\nhello\\r\\n` +
          `--${boundary}\\r\\nContent-Disposition: form-data; name="file"\\r\\n\\r\\n`,
      ),
      png,
      Buffer.from(`\\r\\n--${boundary}--\\r\\n`),
    ]);
    const response = await api(coverPath(orgId, eventId), {
      method: "PUT",
      headers: {
        authorization: `Bearer ${owner.token}`,
        "content-type": `multipart/form-data; boundary="${boundary}"`,
      },
      body,
    });
    expect(response.status).toBe(200);
    const served = await fetchCover(eventId);
    expect(served.contentType).toBe("image/png");
    expect(served.bytes).toEqual(png);
  });

'''
s=s.replace(anchor, add+anchor,1); open(p,'w').write(s)
EOF
bun --bun vitest run --config vitest.integration.config.ts src/covers.integration.test.ts -t "without a filename" 2>&1 | grep -E "Tests|expected" | head
```
```json
{
  "timeout": 120000
}
```

<details><summary>Tool result</summary>

```
⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯
AssertionError: expected 400 to be 200 // Object.is equality
      Tests  1 failed | 10 skipped (11)
```

</details>

### 🤖 Assistant · 18:56:28Z

Red. Now the parser:

**Tool call: `Bash`**

```sh
cat > src/lib/http/multipart.ts <<'EOF'
/** One part of a `multipart/form-data` body, with its bytes exactly as sent. */
export type MultipartPart = {
  name: string;
  filename: string | null;
  contentType: string | null;
  data: Uint8Array;
};

/** The `boundary` parameter of a `multipart/form-data` Content-Type, or null. */
export function multipartBoundary(contentType: string): string | null {
  const [mediaType, ...params] = contentType.split(";");
  if (mediaType?.trim().toLowerCase() !== "multipart/form-data") return null;
  for (const param of params) {
    const match = /^\s*boundary\s*=\s*(?:"([^"]+)"|([^\s";]+))\s*$/i.exec(param);
    const boundary = match?.[1] ?? match?.[2];
    if (boundary && boundary.length <= 70) return boundary;
  }
  return null;
}

/** A header parameter such as `name="file"` from a Content-Disposition value. */
function headerParam(value: string, param: string): string | null {
  const match = new RegExp(`;\\s*${param}\\s*=\\s*(?:"((?:[^"\\\\]|\\\\.)*)"|([^;\\s]+))`, "i").exec(
    value,
  );
  if (!match) return null;
  return match[1] === undefined ? (match[2] ?? null) : match[1].replace(/\\(.)/g, "$1");
}

/**
 * Splits a buffered `multipart/form-data` body into its parts (RFC 7578), keeping each
 * part's bytes raw: a file part is binary whether or not it has a `filename`. Returns null
 * for a malformed body: no opening or closing delimiter, a part without headers, or a
 * part without a `form-data` name.
 */
export function parseMultipart(body: Uint8Array, boundary: string): MultipartPart[] | null {
  const buffer = Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  const delimiter = Buffer.from(`--${boundary}`);
  const nextDelimiter = Buffer.from(`\r\n--${boundary}`);
  const headerEnd = Buffer.from("\r\n\r\n");

  // The preamble before the first delimiter is ignored.
  let at = buffer.indexOf(delimiter);
  if (at === -1) return null;
  at += delimiter.length;
  const parts: MultipartPart[] = [];
  for (;;) {
    // After a delimiter: `--` closes the body, otherwise a line break starts a part.
    if (buffer.subarray(at, at + 2).toString("latin1") === "--") return parts;
    // Transport padding (spaces and tabs) may follow a delimiter.
    while (buffer[at] === 0x20 || buffer[at] === 0x09) at++;
    if (buffer.subarray(at, at + 2).toString("latin1") !== "\r\n") return null;
    at += 2;

    const headersEnd = buffer.indexOf(headerEnd, at);
    if (headersEnd === -1) return null;
    const end = buffer.indexOf(nextDelimiter, headersEnd + headerEnd.length);
    if (end === -1) return null;

    let disposition: string | null = null;
    let contentType: string | null = null;
    // Header values are read as UTF-8, which is how browsers send non-ASCII filenames.
    for (const line of buffer.subarray(at, headersEnd).toString("utf8").split("\r\n")) {
      const colon = line.indexOf(":");
      if (colon === -1) continue;
      const header = line.slice(0, colon).trim().toLowerCase();
      const value = line.slice(colon + 1).trim();
      if (header === "content-disposition") disposition = value;
      if (header === "content-type") contentType = value;
    }
    if (!disposition?.toLowerCase().startsWith("form-data")) return null;
    const name = headerParam(disposition, "name");
    if (name === null) return null;

    parts.push({
      name,
      filename: headerParam(disposition, "filename"),
      contentType,
      data: new Uint8Array(buffer.subarray(headersEnd + headerEnd.length, end)),
    });
    at = end + nextDelimiter.length;
  }
}
EOF
cat > src/lib/http/multipart.test.ts <<'EOF'
import { describe, expect, it } from "vitest";
import { multipartBoundary, parseMultipart } from "./multipart.ts";

const body = (...pieces: (string | Uint8Array)[]) =>
  new Uint8Array(Buffer.concat(pieces.map((p) => (typeof p === "string" ? Buffer.from(p) : p))));

describe("multipartBoundary", () => {
  it("reads plain and quoted boundaries", () => {
    expect(multipartBoun
… [2455 more characters truncated]
```

<details><summary>Tool result</summary>

```
Tests  6 passed (6)
```

</details>

### 🤖 Assistant · 18:56:50Z

Unit tests pass. Wiring it into `upload.ts`:

**Tool call: `Bash`**

```sh
python3 - <<'EOF'
p='src/lib/http/upload.ts'; s=open(p).read()
start=s.index('/**\n * The bytes of the `field` file')
s=s[:start]+'''/**
 * Reads a `multipart/form-data` body as a stream and splits it into parts with their raw
 * bytes. Reading stops with 413 `payload_too_large` once the body passes `maxBytes`, so an
 * oversized upload is never buffered whole. A body that isn't multipart or can't be parsed
 * is 400 `validation_error`. Call it only after auth and access checks.
 */
export async function readMultipart(request: Request, maxBytes: number): Promise<MultipartPart[]> {
  const boundary = multipartBoundary(request.headers.get("content-type") ?? "");
  if (!boundary) {
    throw new ApiError("validation_error", "Send the file as multipart/form-data.");
  }
  const parts = parseMultipart(await readCapped(request, maxBytes), boundary);
  if (!parts) throw new ApiError("validation_error", "The multipart body is malformed.");
  return parts;
}

/**
 * The bytes of the `field` part of a `multipart/form-data` upload, with or without a
 * `filename`. The body may exceed `maxFileBytes` only by the multipart framing; a larger
 * file is 413 `payload_too_large`. No `field` part is 400 `validation_error`.
 */
export async function readUploadedFile(
  request: Request,
  field: string,
  maxFileBytes: number,
): Promise<Uint8Array> {
  const parts = await readMultipart(request, maxFileBytes + MULTIPART_OVERHEAD_BYTES);
  const file = parts.find((part) => part.name === field);
  if (!file) throw new ApiError("validation_error", `${field}: a file is required.`);
  if (file.data.byteLength > maxFileBytes) throw tooLarge();
  return file.data;
}
'''
s=s.replace('import { ApiError } from "./errors.ts";','import { ApiError } from "./errors.ts";\nimport { type MultipartPart, multipartBoundary, parseMultipart } from "./multipart.ts";')
open(p,'w').write(s)
p='DECISIONS.md'; s=open(p).read()
s=s.replace("or has no file in `file` is 400 `validation_error`. A `file` part without a `filename` is a text field to the multipart parser, so it is 400 `validation_error` too.","or has no `file` part is 400 `validation_error`. The part named `file` is the file whether or not it has a `filename`: our own multipart parser (`src/lib/http/multipart.ts`) keeps every part's raw bytes, because the runtime's `formData()` turns a part without a filename into text and corrupts binary data.")
open(p,'w').write(s)
EOF
grep -n "filename" DECISIONS.md | head -3
```

<details><summary>Tool result</summary>

```
94:- **Type detection reads magic bytes only**: PNG's 8-byte signature or JPEG's `FF D8 FF`. An empty file or anything else is 400 `unsupported_media_type`. A body that isn't `multipart/form-data`, can't be parsed, or has no `file` part is 400 `validation_error`. The part named `file` is the file whether or not it has a `filename`: our own multipart parser (`src/lib/http/multipart.ts`) keeps every part's raw bytes, because the runtime's `formData()` turns a part without a filename into text and corrupts binary data.
```

</details>

<details><summary>Thinking</summary>

The existing test sends `file` as a plain text field and expects `validation_error`, but under the new rule that's non-image bytes, so I'm updating it to expect `unsupported_media_type`.

</details>

**Tool call: `Bash`**

```sh
python3 - <<'EOF'
p='src/covers.integration.test.ts'; s=open(p).read()
s=s.replace('''    const noFile = new FormData();
    noFile.append("file", "not a file");
''','')
s=s.replace('''      noFile,
      coverForm(pngBytes(), { field: "image" }),''','''      coverForm(pngBytes(), { field: "image" }),''')
s=s.replace('''    const event = await api(`/api/orgs/${orgId}/events/${eventId}`, authed(owner.token));
    expect(event.body).toMatchObject({ event: { cover_url: null } });''','''    // A text field named `file` is the file too, and its bytes aren't an image.
    const textField = new FormData();
    textField.append("file", "not a file");
    const text = await uploadCover(orgId, eventId, owner.token, textField);
    expect(text.body).toMatchObject({ error: { code: "unsupported_media_type" } });
    const event = await api(`/api/orgs/${orgId}/events/${eventId}`, authed(owner.token));
    expect(event.body).toMatchObject({ event: { cover_url: null } });''')
open(p,'w').write(s)
EOF
bun fmt >/dev/null; bun run verify:checks 2>&1 | grep -E "error|warning|formatted" | head; docker compose down -v >/dev/null 2>&1; bun run start 2>&1 | tail -1; bun run verify 2>&1 | grep -E "Tests|FAIL|×" | head
```
```json
{
  "timeout": 600000
}
```

<details><summary>Tool result</summary>

```
Formatted 3 files, 65 unchanged [6.68ms]
✓ No type errors in 62 files [62.50ms]
All 68 files are formatted.
 Container gh-15-covers-api-1 Healthy 
      Tests  100 passed (100)
      Tests  156 passed (156)
```

</details>

**Tool call: `Bash`**

```sh
bun lint 2>&1 | grep -c "<warning"; git add -A && git commit -qm "Parse multipart bodies ourselves so a file part needs no filename

Bun's formData() turns a part without a filename into a string, corrupting
binary uploads from clients like supertest .attach() or Node form-data.
parseMultipart keeps every part's raw bytes; readMultipart is generic so
CSV import can reuse it.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" && git push -q 2>&1 | tail -1; git log --oneline -1
```

<details><summary>Tool result</summary>

```
0
6d92044 Parse multipart bodies ourselves so a file part needs no filename
```

</details>

**Tool call: `Bash`**

```sh
gh pr comment 33 --body "Fixed in 6d92044. A new dependency-free parser, \`src/lib/http/multipart.ts\` (\`parseMultipart\`, \`multipartBoundary\`), splits the buffered body on the boundary and keeps raw bytes. The part named \`file\` is the file whether or not it has a \`filename\`. \`readMultipart(request, maxBytes)\` in \`upload.ts\` is generic, so CSV import (#14) can reuse it, and \`readUploadedFile\` builds on it. Added an integration test that sends a raw body with no filename and checks the bytes come back unchanged, plus unit tests for the parser. Updated the DECISIONS bullet. One behaviour change: a text field named \`file\` is now judged as a file, so it gets 400 \`unsupported_media_type\` instead of \`validation_error\`. Verify passed on a fresh stack: 100 unit and 156 integration tests." >/dev/null && echo ok
```

<details><summary>Tool result</summary>

```
ok
```

</details>

**Tool call: `SendMessage`**

```json
{
  "to": "gatehouse-26",
  "summary": "Report filename-less multipart fix pushed",
  "message": "PR #33: should-fix done in 6d92044 (new commit, pushed, and replied on the PR).\n- Added src/lib/http/multipart.ts: parseMultipart(body, boundary) → [{name, filename, contentType, data}] with raw bytes, and multipartBoundary(contentType). No dependencies; unit-tested.\n- In upload.ts, readMultipart(request, maxBytes) is the generic helper for #14 CSV import: a capped stream read, then 400 validation_error for a body that isn't multipart or is malformed. readUploadedFile(request, field, maxFileBytes) builds on it.\n- The part named `file` is the file with or without a filename. A new integration test sends a raw body with no filename and checks the bytes round-trip unchanged.\n- Behaviour change: a text field named `file` now gets 400 unsupported_media_type instead of validation_error, because it's judged as a file.\n- Updated the DECISIONS bullet.\n- Verify passed on a fresh down -v && up: 100 unit and 156 integration tests.",
  "type": "message",
  "recipient": "gatehouse-26",
  "recipient_kind": "name",
  "content": "PR #33: should-fix done in 6d92044 (new commit, p…"
}
```

<details><summary>Tool result</summary>

```
{"success":true,"message":"“Report filename-less multipart fix pushed” → gatehouse-26 (another Claude session on this machine; in that session's inbox, not yet read by its Claude — a [Cross-session delivery notice] follows if that session holds it (usually a different permission mode) or refuses it)","msg_id":"c01043bf-5976-4294-9e98-25a87088069c"}
```

</details>

### 🤖 Assistant · 18:58:33Z

I fixed the orchestrator's should-fix on PR #33: a `file` part sent without a filename is now accepted, and its bytes are stored unchanged. Verify passes on a fresh stack (100 unit and 156 integration tests). It's pushed as a new commit, 6d92044.

- **Parser:** a new dependency-free parser in `src/lib/http/multipart.ts` replaces Bun's `formData()`. It splits the body on the boundary and keeps each part's raw bytes, so the part named `file` is the upload with or without a filename.
- **Reusable for CSV import:** `readMultipart` in `src/lib/http/upload.ts` is generic, so ticket 14 can reuse it. It reads the body as a stream, stops with 413 past the size limit, and gives 400 `validation_error` for a body that isn't multipart or is malformed.
- **Tests:** a new integration test sends a raw multipart body with no filename and checks the image comes back byte for byte. Unit tests cover the parser.
- **Behaviour change:** a plain text field named `file` now gets 400 `unsupported_media_type` instead of `validation_error`, since it's treated as a file whose bytes aren't an image. I updated the existing test and the bullet in `DECISIONS.md`.

I replied on the PR and reported back to the orchestrator. I'm waiting for any further review comments.
