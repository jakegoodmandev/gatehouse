# OpenCode · Implement GitHub issue #18

- Model: `claude-opus-5-5`
- Directory: `/Users/main/Code/antler-hackathon-2026/gatehouse-wt/17-docs`

### 👤 User · 20:09:52Z

Use the work-ticket skill to implement GitHub issue #18. The orchestrator is Rex session 'main'; report to it with: /Users/main/Code/antler-hackathon-2026/gatehouse/scripts/agents/tell.sh main "<message>".

<details><summary>Thinking</summary>

I'm looking for the work-ticket skill, since it isn't in the list of available skills. It could be under `.claude/skills/` or `.claude/commands/`, so I'll check there.

</details>

**Tool call: `glob`**

```json
{
  "pattern": "**/*work-ticket*",
  "hidden": true
}
```

<details><summary>Tool result</summary>

```
No files found
```

</details>

**Tool call: `shell`**

```sh
gh issue view 18 --repo jakegoodmandev/gatehouse; git status; git log --oneline -5; git branch --show-current
```

<details><summary>Tool result</summary>

```
title:	17: Submission docs
state:	OPEN
author:	jakegoodmandev
labels:	ready-for-agent
comments:	0
assignees:	
projects:	
milestone:	
issue-type:	
parent:	jakegoodmandev/gatehouse#1
sub-issues:	
sub-issues-completed:	
blocked-by:	jakegoodmandev/gatehouse#17
blocking:	
number:	18
--
## Parent

Gatehouse API (SPEC.md) #1

## What to build

README.md, HARNESS.md and DECISIONS.md are complete for judging.

## Acceptance criteria

- [ ] README covers architecture, how to run the tests, and known limitations
- [ ] HARNESS.md describes the agent setup and lists the harness files (`CLAUDE.md`, `.claude/skills/`, `docs/agents/`, memory notes)
- [ ] DECISIONS.md is complete; GLOSSARY.md and the ADRs match the code

Terms follow `GLOSSARY.md`; decisions in `DECISIONS.md` and `docs/adr/` apply.

## Addendum A changes

- [ ] README and HARNESS mention Addendum A.

Spec: `SPEC-ADDENDUM-A.md`. Terms: GLOSSARY "Teams"; decisions: DECISIONS "Teams (Addendum A)" and ADR 0003 (PR #23).

On branch 17-docs
Your branch is up to date with 'origin/main'.

nothing to commit, working tree clean
3878512 Merge pull request #35 from jakegoodmandev/08-webhooks
e01915d Merge remote-tracking branch 'origin/main' into 08-webhooks
cf903bf Merge remote-tracking branch 'origin/main' into 08-webhooks
449edc9 Merge pull request #34 from jakegoodmandev/09-expiry-cancel
aded87f Merge pull request #33 from jakegoodmandev/15-covers
17-docs
```

</details>

**Tool call: `shell`**

```sh
ls -a; ls -a .claude .claude/* docs docs/*; cat docs/agents/orchestration.md; grep -rl "work-ticket" . --include=*.md 2>/dev/null | head
```

<details><summary>Tool result</summary>

```
.
..
.agents
.claude
.dockerignore
.git
.gitignore
.vscode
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
.claude/settings.json

.claude:
.
..
settings.json
skills

.claude/skills:
.
..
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

docs:
.
..
adr
agents

docs/adr:
.
..
0001-inventory-enforced-by-database.md
0002-webhook-queue-table.md
0003-event-scope.md

docs/agents:
.
..
domain.md
handoff-opencode.md
issue-tracker.md
orchestration.md
triage-labels.md
# Orchestration

How tickets get built. Based on Matt Pocock's `implement-spec` flow, with Rex sessions as implementers and per-ticket PRs that the user reviews and merges.

## Roles

- **Orchestrator:** the Claude session that started the implementers (today `gatehouse-26`; the spawn script passes its name). It tracks the ticket frontier (`gh api repos/{owner}/{repo}/issues/1/sub_issues`), starts implementers, runs spec checks, relays review comments, triages spec addenda into tickets (`/triage`), and cleans up. It never writes app code and never reads whole diffs.
- **Implementer:** one Claude Code session per ticket, in its own Rex session (`t-<slug>`) and git worktree (`../gatehouse-wt/<slug>`), running `/work-ticket <issue>`. It builds with `/tdd`, opens a PR and reports to `main`.
- **Spec checker:** a fresh read-only subagent started by `main` for each new PR. It checks the diff against the ticket's acceptance criteria, `SPEC.md`, `DECISIONS.md` and the ADRs, and posts its findings as a PR comment. It runs on Opus, or Fable for the money tickets (06, 07, 10, 12 and 13).
- **The user:** reviews and merges every PR. Nothing reaches `main` without their merge.

## Rules

- **At most 3 implementers at once.**
- **Stacked PRs.** When a ticket's only blocker has an open PR, the next ticket branches from that PR's branch and targets it as its base. Merge with merge commits (not squash) so GitHub retargets stacked PRs to `main` cleanly.
- **Isolated stacks.** Each implementer gets its own `GATEHOUSE_PORT` (8081 and up), `GATEHOUSE_URL` and `COMPOSE_PROJECT_NAME`. Port 8080 stays free for runs on `main`.
- **Messages are context pointers** (issue, PR or commit numbers), not copied content.

## Loop

1. Pick tickets from the frontier: every blocker closed, or the only open blocker has a PR (stack on it).
2. Start an implementer with `scripts/agents/spawn-ticket.sh <issue> <slug> <port> [base-branch]`.
3. When an implementer reports `PR #x open`, start `gh event listen --follow` on that PR (state ch
… [668 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
cat .claude/skills/work-ticket/SKILL.md; ls .claude/skills/work-ticket; cat docs/agents/handoff-opencode.md; echo; env | grep -i gatehouse; env | grep COMPOSE
```

<details><summary>Tool result</summary>

```
---
name: work-ticket
description: "Implement one Gatehouse ticket end to end in this worktree: TDD at the HTTP seam, verify, self-review, open a PR, report to the orchestrator. Pass the GitHub issue number."
argument-hint: "<issue number>"
disable-model-invocation: true
---

You are an **implementer**. The orchestrator is named in your prompt; "`main`" below means that session. **To message it:** use SendMessage if your agent has it (Claude Code). Otherwise run `scripts/agents/tell.sh <orchestrator-rex-session> "<message>"` (OpenCode, or any agent), which types the message into the orchestrator's Rex session. Messages from the orchestrator arrive the same way, typed into your session. You own exactly one ticket, the GitHub issue passed as the argument, in this worktree and on its current branch.

## 1. Orient

- `gh issue view <n> --json number,title,body`. State its title.
- Read `CLAUDE.md`, `GLOSSARY.md`, `DECISIONS.md`, `docs/adr/`, and the parts of `SPEC.md` that the ticket touches. The spec wins over everything; if a doc contradicts it, follow the spec and tell `main`.
- `git log --oneline -5` and `git status`. Your branch may be stacked on the previous ticket's branch; that's intended. Don't rebase onto `main` unless `main` asks you to.

## 2. Build with TDD

Call the Skill tool with `tdd`. **The seams are already agreed; don't ask the user to confirm them.** The main seam is the HTTP API (integration tests against `docker compose`, base URL from `GATEHOUSE_URL`). Unit tests are only for pure helpers. Work one vertical slice at a time, red then green, through the ticket's acceptance criteria.

- Run this worktree's stack with its own port and project: `GATEHOUSE_PORT` and `COMPOSE_PROJECT_NAME` are already set in your environment. Never stop or reuse another worktree's containers.
- Concurrency criteria get real concurrent tests (for example, many parallel requests with `Promise.all`).
- Use glossary terms in names. Every judgment call the spec leaves open gets one bullet in `DECISIONS.md`.

## 3. Finish

1. `bun run verify` passes, and the full integration suite passes against a fresh `docker compose down -v && up`.
2. Commit in small, meaningful commits, ending each message with the attribution line from your system context.
3. Call the Skill tool with `code-review` on your diff and fix what it finds.
4. Push and open a PR against your branch's base. Call the Skill tool with `pr` for the body, and include `Closes #<n>`. **Never merge.**
5. Tell `main` (SendMessage to `main`): `PR #<pr> open for #<n>`, plus anything the orchestrator must know, such as spec conflicts, new decisions or follow-up tickets.

## 4. Stay available

Wait for messages from `main`: spec-check findings and the user's review comments. Fix them, push, reply to each review thread, and report back to `main`. Do not start other tickets.

Push to your branch after every green slice (WIP commits are fine), so another agent can resume if this session dies.

If you're block
… [9169 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

This is a docs ticket, and it's blocked by #17 on hardening, so I'll check that ticket's state first. Next I'm looking through the existing documentation: there's no README.md in the listing, and HARNESS.md is missing too, so I'll check what DECISIONS.md, GLOSSARY.md, the ADRs, and CLAUDE.md actually contain, along with the code layout.

</details>

**Tool call: `shell`**

```sh
gh issue view 17 --json state,title -q '.state+" "+.title'; gh pr list --json number,title,headRefName,baseRefName; gh api repos/jakegoodmandev/gatehouse/issues/1/sub_issues --paginate --jq '.[] | "#\(.number) \(.state) \(.title)"'; gh issue view 18 --comments | tail -20; date
```

<details><summary>Tool result</summary>

```
OPEN 16: Load and security hardening
[{"baseRefName":"10-refunds-ledger","headRefName":"12-waitlist","number":41,"title":"12: Waitlist and Promotion"},{"baseRefName":"main","headRefName":"21-lead-webhooks","number":40,"title":"21: Lead Webhooks"},{"baseRefName":"10-refunds-ledger","headRefName":"20-lead-refunds","number":39,"title":"20: Lead refunds and ledger"},{"baseRefName":"11-checkin-attendees","headRefName":"14-csv","number":38,"title":"Attendee CSV import and export"},{"baseRefName":"main","headRefName":"11-checkin-attendees","number":37,"title":"11: Check-in and attendee list"},{"baseRefName":"main","headRefName":"10-refunds-ledger","number":36,"title":"10: Refunds and ledger"}]
#2 closed 01: Walking skeleton: compose, health, errors, pagination
#3 closed 02: Auth: register, login, logout, me
#4 closed 03: Orgs and members, with tenant access rules
#5 closed 04: Events with time zones
#6 closed 05: Ticket types, publishing and public browsing
#7 closed 06: Orders: Holds and idempotency
#8 closed 07: Payment, tickets and order views
#9 closed 08: Webhooks: registration, queue table, signed delivery
#10 closed 09: Order expiry and buyer cancel
#11 open 10: Refunds and ledger
#12 open 11: Check-in and attendee list
#13 open 12: Waitlist and Promotion
#14 open 13: Event cancellation cascade
#15 open 14: Attendee CSV import and export
#16 closed 15: Cover images
#17 open 16: Load and security hardening
#18 open 17: Submission docs
#24 closed 18: Teams and Team Memberships
#25 closed 19: Team scope on Events
#26 open 20: Lead refunds and ledger
#27 open 21: Lead Webhooks
Sat  5 Dec 2026 15:10:03 EST
```

</details>

<details><summary>Thinking</summary>

Many tickets are still open, and the docs have to be written against main now and revised later. I'll start by reading the existing documentation and the relevant files.

</details>

**Tool call: `shell`**

```sh
cat CLAUDE.md DECISIONS.md GLOSSARY.md; ls -la AGENTS.md CLAUDE.md .agents; ls docs/adr; wc -l SPEC.md SPEC-ADDENDUM-A.md
```

<details><summary>Tool result</summary>

```
# Gatehouse

Backend API for multi-tenant event ticketing. Built for a timed hackathon: `SPEC.md` is the contract and the hidden test suite is the judge. Spec addenda land during the day and live verbatim beside it as `SPEC-ADDENDUM-<X>.md` (Addendum A: Teams); read them together with `SPEC.md`.

Style baseline: the author's fillthemat repo (Bun, TypeScript, Postgres, Zod, Vitest). Follow it unless this file says otherwise.

## Stack

- **Runtime:** Bun + TypeScript (strict, `noUncheckedIndexedAccess`), HTTP via Hono.
- **Database:** Postgres 17, accessed with the `postgres` (porsager) driver. No ORM.
- **Validation:** Zod 4. Shared schemas live in `src/lib/validation.ts`.
- **Tests:** Vitest. `*.test.ts` for unit tests and `*.integration.test.ts` for HTTP tests run against `docker compose`.
- **Run:** `docker compose up` starts everything on `:8080`. There are no other setup steps.

## Where code belongs

- `src/routes/<area>.ts`: HTTP adapters only. They parse and validate input, check auth, call `src/lib`, and shape responses. **Routes never import `src/db`.**
- `src/lib/<area>/`: business logic by domain (`auth`, `orgs`, `events`, `orders`, `refunds`, `waitlist`, `checkin`, `webhooks`, ...). It owns its SQL.
- `src/db/`: connection, migrator, row types.
- `db/schema/NN-<table>.sql`: declarative schema, applied in order at boot. `db/schema/functions/` holds plpgsql functions grouped by primary table.
- `src/test/`: shared test helpers and fixtures.

## Correctness rules (the expensive ones)

- **Race-prone read-then-write work** (holding inventory, paying, refunding, check-in, last-owner checks, idempotency) runs in a single transaction with row locks (`FOR UPDATE`), conditional `UPDATE ... WHERE` guards or advisory locks. Keep it inside one lib function or one plpgsql function. Never pass a transaction between TypeScript modules.
- Inventory invariant: `sold + held <= quantity`, enforced in the database, never only in app code.
- Ledger rows are append-only: never `UPDATE` or `DELETE` them.
- Expected failures return typed results such as `{ ok: false, code: "sold_out" }`. The spec's error codes are the only codes. Unexpected errors are rethrown, never reported as success.
- Cross-tenant access is always 404. Check precedence: 401 → 404 → 403 → 400 → 409.

## Security

- Never log or return passwords, tokens, webhook secrets or full card numbers. Store tokens hashed.
- Log unexpected errors as one line: `console.error(JSON.stringify({...}))`. Leave out request bodies.
- Malformed input of any kind gets a 4xx, never a 500.
- Config comes from env vars set in `docker-compose.yml`. No hardcoded credentials.

## Style

- Lowercase, hyphenated file names (`create-order.ts`). PascalCase for types, camelCase for functions and variables.
- Keep changes proportionate. Export types from the file that defines the work.
- JSON responses use snake_case fields, as in the spec. Timestamps are UTC ISO with `Z`. Money is integer cents.

## Workflow

- Before 
… [17021 more characters truncated]
```

</details>

### 👤 User · 20:10:05Z

Orchestrator: you're starting early on purpose (blocked by #17 on paper) so docs land well before the 7:00 PM ET hard cutoff. Scope now: README.md (architecture, how to run and test, known limitations, Addendum A) and HARNESS.md (agent setup: Claude Code + OpenCode orchestrator/implementer/spec-checker loop, Rex sessions, worktrees, and harness files: AGENTS.md/CLAUDE.md, .claude/skills/, docs/agents/, scripts/agents/, memory notes; mention Addendum A). Base them on main plus open PRs #36-#41 (gh pr view/diff) for features not yet merged. Don't edit DECISIONS.md/GLOSSARY/ADRs yet; other PRs are still adding DECISIONS bullets. Open a PR against main by ~4:30 PM ET. I'll ping you near the end for a final pass to reconcile DECISIONS/GLOSSARY/ADRs with the code.

<details><summary>Thinking</summary>

Scope is set: I need the code layout, scripts, package.json, docker-compose, tests, ADRs, spec endpoints, and summaries of open PRs. It's about 15:10 with a 16:30 deadline. Next I'll look at the rest of the decisions doc, package.json, docker-compose, the src and scripts trees, the ADR titles, the spec headings, and the open PR titles and descriptions.

</details>

**Tool call: `shell`**

```sh
cat package.json docker-compose.yml Dockerfile vitest*.ts mise.toml; ls scripts scripts/*; find src db -type f | sort; head -30 docs/adr/*.md
```

<details><summary>Tool result</summary>

```
{
  "name": "gatehouse",
  "version": "0.1.0",
  "private": true,
  "type": "module",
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
  "devDependencies": {
    "@types/bun": "^1.4.5",
    "typescript": "^7.0.2",
    "vitest": "^5.1.2"
  }
}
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
          
… [11052 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
grep -n "^#" SPEC.md SPEC-ADDENDUM-A.md DECISIONS.md
```

<details><summary>Tool result</summary>

```
SPEC.md:1:# Harness Hackathon — Build Spec
SPEC.md:5:## Overview
SPEC.md:28:## Runtime contract
SPEC.md:88:## Domain model and roles
SPEC.md:127:## API: auth, orgs and members
SPEC.md:155:## API: events and ticket types
SPEC.md:191:## API: orders and payments
SPEC.md:243:## API: refunds, ledger and waitlist
SPEC.md:278:## API: check-in, attendees, CSV and cover images
SPEC.md:319:## Webhooks
SPEC.md:345:## Non-functional requirements and scoring
SPEC-ADDENDUM-A.md:1:# Addendum A: Teams
SPEC-ADDENDUM-A.md:7:## New endpoints
SPEC-ADDENDUM-A.md:21:## Words used below
SPEC-ADDENDUM-A.md:27:## Permission rules
SPEC-ADDENDUM-A.md:39:## Managing teams
SPEC-ADDENDUM-A.md:48:## Events and teams
SPEC-ADDENDUM-A.md:57:## Leads
SPEC-ADDENDUM-A.md:64:## Constraints
SPEC-ADDENDUM-A.md:70:## New error codes
DECISIONS.md:1:# Decisions
DECISIONS.md:5:## Stack
DECISIONS.md:19:## Pagination
DECISIONS.md:24:## Inventory and orders
DECISIONS.md:57:## Tickets
DECISIONS.md:63:## Auth
DECISIONS.md:78:## Orgs and members
DECISIONS.md:87:## Events
DECISIONS.md:98:## Ticket types and publishing
DECISIONS.md:109:## Cover images
DECISIONS.md:117:## Webhooks
DECISIONS.md:130:## Teams (Addendum A)
```

</details>

**Tool call: `read`**

```json
{
  "path": "SPEC.md",
  "offset": 1,
  "limit": 90
}
```

<details><summary>Tool result</summary>

```
Read file SPEC.md, lines 1-90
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
38: - Authenticated requests send `Authorization: Bearer <token>`.
39: 
40: **Environment variables your app must read
… [2681 more characters truncated]
```

</details>

**Tool call: `read`**

```json
{
  "path": "SPEC.md",
  "offset": 340
}
```

<details><summary>Tool result</summary>

```
Read file SPEC.md, lines 340-364
340: 
341: - Only `http` and `https` URLs are accepted.  
342: - URLs whose host resolves to any loopback, private, link-local or cloud metadata address are rejected with 400, both when registering and at delivery time.  
343: - The one exception is hostnames listed in `WEBHOOK_ALLOWED_HOSTS`, matched exactly and ignoring case. The test suite sets this to point at its own receiver.
344: 
345: ## Non-functional requirements and scoring
346: 
347: **Requirements**
348: 
349: - Under 50 concurrent clients, p95 latency stays under 500 ms on reads and order creation. It is measured on an org with 100 events, 10,000 tickets and 5,000 ledger entries, against these routes: the public event list and detail, order detail, the org's order list, the attendee list, the ledger, and order creation. List routes are called with their default `limit`.  
350: - No secrets (passwords, tokens, webhook secrets, card numbers) appear in logs or API responses where they don't belong.  
351: - No hardcoded credentials in the repo. Config comes from environment variables in `docker-compose.yml`.  
352: - The app must survive malformed input (bad JSON, wrong types, huge strings, unexpected fields) with a 4xx, never a 500 or a crash.
353: 
354: **Scoring** (out of 100\)
355: 
356: | Category | Points | How it's measured |
357: | :---- | :---- | :---- |
358: | Hidden test suite | 40 | Percentage of functional tests passed, including the addenda |
359: | Security | 25 | Starts at 25\. Each distinct vulnerability found by automated attacks and agent-driven review deducts points by severity: critical 8, high 4, medium 2, low 1\. The score can't go below 0\. |
360: | Correctness under load | 15 | Concurrency tests: overselling, double payment, double check-in, ledger balance |
361: | Architecture and documentation | 10 | Judges review structure, readability, your own tests, README, HARNESS.md and DECISIONS.md |
362: | Speed | 10 | Earlier final commits score higher. Only awarded if you pass at least 80% of the hidden tests. |
363: 
364: Ties are broken by security score. Results are announced within a week of the event.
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

<details><summary>Thinking</summary>

I'm moving on to the open PRs now, pulling their descriptions and changed-file lists but skipping the full diffs since those are too heavy. I also want to look at the scripts and agents contents plus the docs under agents. For the "memory notes" part, I'm wondering whether that means an Obsidian vault or the Claude memory folder under the projects directory, so I'll check that.

</details>

**Tool call: `shell`**

```sh
for n in 36 37 38 39 40 41; do gh pr view $n --json number,title,body,files -q '"=== #\(.number) \(.title)\n\(.body)\nFILES: \([.files[].path]|join(" "))"'; done
```

<details><summary>Tool result</summary>

````
hint: if you need to wait for this pull request to be reviewed, merged, or closed before continuing, use this instead of polling:
    gh event listen --resource https://github.com/jakegoodmandev/gatehouse/pull/36 --event com.github.pull_request.review.submitted.v1,com.github.pull_request.state.changed.v1
  - It prints the first event as a JSON line on stdout and exits; run it again to wait for the next one.
  - Add `--timeout` to stop waiting after a while, for example `--timeout 30m`; it then exits with status 8.
  - Events carry no details; read the pull request to see what changed.
  - It misses changes made before it starts, so read the pull request once it is running.
  - See `gh event listen --help` for other event types.
  - Event subscriptions are in preview and may not be enabled for your account.
=== #36 10: Refunds and ledger
## Summary

Owners can refund tickets and read the org ledger. Both permission checks read the Event Scope's `led` teams, so Leads (#26) only need `team_id` and `led_team_ids` to arrive.

```text
POST /orgs/:orgId/orders/:orderId/refunds
  refundAccess(scope)            404 not covered · 403 not Led   (before key and body)
  Idempotency-Key + body shape   400
  refundOrder — one transaction
    advisory lock (user, refund_order, key) → replay 201 / 409 idempotency_conflict
    lock order row               409 invalid_order_state unless paid | partially_refunded
    lock tickets (id order)      400 not this order's · 409 already_refunded · 409 ticket_checked_in
    void tickets, sold -= n per ticket type (id order)
    order → refunded | partially_refunded
    INSERT ledger_entries 'refund' (sum of locked-in prices, 0 allowed)
    enqueue order.refunded {refund, order}
    store response under the key
  201 {refund: {id, order_id, amount_cents, ticket_ids, created_at}, order}

GET /orgs/:orgId/ledger
  mayReadLedger(scope)           403 unless the caller Leads somewhere
  one statement: page (created_at, id) + summary over the whole scope
  200 {items, next_cursor, summary: {gross_cents, refunded_cents, net_cents}}
```

```diff
 src/
+├── lib/refunds/refund-order.ts   # refundAccess, refundOrder
+├── lib/ledger/ledger.ts          # mayReadLedger, readLedger
 ├── lib/events/scope.ts           # + leadsAnywhere, ledEventsCondition
+└── routes/refunds.ts
```

New judgment calls are in DECISIONS.md under "Refunds and ledger". The main ones: the refund id is its ledger entry id, and the order's state is checked before the ticket ids.

## Evidence

- **Before:** `src/refunds.integration.test.ts` and `src/ledger.integration.test.ts` failed all 25 tests (404 on every route).
  **After:** all 25 pass, including:
  - 10 concurrent refunds of one ticket with different keys: one 201, nine `already_refunded`, one entry, one unit released
  - 10 concurrent same-key refunds: one refund, byte-identical responses
  - 8 buyers × 2 orders bought and paid while the owner refunds them: `gross` = sum of paid totals, `refunded` = sum of 
… [16884 more characters truncated]
````

</details>

<details><summary>Thinking</summary>

I'm noting that the event cancellation cascade (#14) and the hardening work (#17) don't have PRs yet, so they'll be described as planned in the limitations. I'll write the README as if the design is final, since a later pass will reconcile it, and the cancellation cascade already has a bullet in DECISIONS. Next I'm turning to the harness pieces: scripts/agents, the docs/agents files, and .claude/settings.json.

I'm moving on to the skills README and the memory notes, and I want to find out where the memory notes are stored.

</details>

**Tool call: `shell`**

```sh
cat scripts/agents/*.sh .claude/settings.json; cat .claude/skills/README.md; cat .claude/skills/SOURCE-mattpocock-skills; cat docs/agents/issue-tracker.md docs/agents/domain.md | head -60; ls ~/.claude/projects/ | grep -i gatehouse; ls ~/.claude/projects/-Users-main-Code-antler-hackathon-2026-gatehouse/memory 2>/dev/null
```

<details><summary>Tool result</summary>

```
#!/usr/bin/env bash
# Start an implementer for one ticket: a git worktree plus a Rex session running a coding agent.
# Usage: scripts/agents/spawn-ticket.sh <issue-number> <branch-slug> <port> [base-branch]
# Env: AGENT=opencode|claude (default opencode), ORCHESTRATOR=<rex session label of the orchestrator> (default main)
set -euo pipefail
issue="$1"; slug="$2"; port="$3"; base="${4:-main}"
agent="${AGENT:-opencode}"; orch="${ORCHESTRATOR:-main}"
repo="$(git rev-parse --show-toplevel)"
wt="$(dirname "$repo")/gatehouse-wt/$slug"
git -C "$repo" fetch -q origin
git -C "$repo" worktree add -q "$wt" -b "$slug" "origin/$base"
prompt="Use the work-ticket skill to implement GitHub issue #$issue. The orchestrator is Rex session '$orch'; report to it with: $repo/scripts/agents/tell.sh $orch \"<message>\"."
envs=(--env GATEHOUSE_PORT="$port" --env GATEHOUSE_URL="http://localhost:$port" --env COMPOSE_PROJECT_NAME="gh-$slug")
if [ "$agent" = claude ]; then
  rex new "t-$slug" -c "$wt" "${envs[@]}" -- claude -n "t-$slug" --permission-mode auto "/work-ticket $issue (orchestrator session: $orch)"
else
  rex new "t-$slug" -c "$wt" "${envs[@]}" -- opencode --auto --prompt "$prompt" "$wt"
fi
echo "spawned t-$slug ($agent) in $wt on :$port (base $base)"
#!/usr/bin/env bash
# Type a message into another agent's Rex session and press Enter. Works for any agent CLI (Claude Code, OpenCode).
# Usage: scripts/agents/tell.sh <rex-session-label> "<message>"
set -euo pipefail
rex send -s "$1" "$2"
sleep 0.3
rex send-key -s "$1" enter
{
  "permissions": {
    "allow": [
      "Bash(rex kill *)",
      "Bash(git worktree remove *)",
      "Bash(git branch -D *)",
      "Bash(git push origin --delete *)",
      "Bash(git push -q origin --delete *)"
    ]
  }
}
# Productivity

General workflow tools, not code-specific.

## User-invoked

Reachable only when you type them (Claude Code: `disable-model-invocation: true`; Codex: `policy.allow_implicit_invocation: false` in `agents/openai.yaml`).

- **[grill-me](./grill-me/SKILL.md)**: Get relentlessly interviewed about a plan or design until every branch of the design tree is resolved.
- **[handoff](./handoff/SKILL.md)**: Compact the current conversation into a handoff document so another agent can continue the work.
- **[teach](./teach/SKILL.md)**: Teach the user a new skill or concept over multiple sessions, using the current directory as a stateful teaching workspace.
- **[to-questionnaire](./to-questionnaire/SKILL.md)**: Turn a decision you can't answer alone into a Markdown questionnaire for the one person who can (filled in async, or together over a meeting).
- **[wait-what](./wait-what/SKILL.md)**: Fire this the moment a message doesn't land. The agent re-pitches it with the context you're missing, in plain English, using your `GLOSSARY.md` vocabulary.

## Model-invoked

Model- or user-reachable (rich trigger phrasing so the model can reach for them).

- **[grilling](./grilling/SKILL.md)**: Interview the user relentlessly abou
… [7157 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I'm checking where the memory notes live, outside the repo in the user's Claude projects folder. The ticket lists them as something to include, so I'm deciding whether to copy them into the repo. They might hold personal details, so I'll read them first before choosing whether to copy them to a docs folder or ask the orchestrator.

</details>

**Tool call: `shell`**

```sh
cd ~/.claude/projects/-Users-main-Code-antler-hackathon-2026-gatehouse/memory && for f in *.md; do echo "=== $f"; cat "$f"; done
```

<details><summary>Tool result</summary>

```
=== hackathon-eod-submission.md
---
name: hackathon-eod-submission
description: At end of day 2026-12-05 the user will ask for their harness + agent conversation export for hackathon submission
metadata:
  node_type: memory
  type: project
  originSessionId: 3d504ff6-39bb-4bd8-8df4-dd455f02f420
  modified: 2026-12-05T15:50:39.792Z
---

Antler hackathon, 2026-12-05 (project: gatehouse). At EOD the user will ask me to package their "harness" and the day's agent conversations for submission.

**Why:** Hackathon requires submitting the agent setup and transcripts.

**How to apply:** When asked, gather:
- Transcripts: `~/.claude/projects/-Users-main-Code-antler-hackathon-2026-gatehouse/*.jsonl` (the orchestrator `main`, plus subagents) **and** every implementer worktree's own project dir, `~/.claude/projects/-Users-main-Code-antler-hackathon-2026-gatehouse-wt-*/` (one per ticket under `../gatehouse-wt/`). Render them as readable markdown too
- Harness: project CLAUDE.md, `.claude/` (settings, skills, agents, hooks), `~/.claude/settings.json`, MCP config, and any plugins/skills used
- Strip secrets/tokens and personal info before packaging; confirm with the user before anything leaves the machine.
=== MEMORY.md
- [Hackathon EOD submission](hackathon-eod-submission.md) — package harness + transcripts when user asks at end of 2026-12-05
- [Stack baseline: fillthemat](stack-baseline-fillthemat.md) — user's preferred Bun/TS/Postgres/Zod/Vitest style
- [PR review workflow](pr-review-workflow.md) — one branch+PR per ticket; user reviews all, never self-merge
- [Orchestrator role](orchestrator-role.md) — main session only orchestrates; Rex session per ticket via /work-ticket
=== orchestrator-role.md
---
name: orchestrator-role
description: In gatehouse, the session named "main" is a pure orchestrator; implementers run as Rex sessions per ticket via /work-ticket
metadata:
  type: feedback
---

The user wants the `main` session (Rex session "main") to act only as the orchestrator for gatehouse: no app code, a light context, and implementation handed to new Rex sessions (one Claude Code session per ticket in its own worktree, via `scripts/agents/spawn-ticket.sh` and `/work-ticket`).

**Why:** It keeps the planning session's context light and lets tickets run in parallel.

**How to apply:** Follow `docs/agents/orchestration.md`: at most 3 implementers, stacked PRs with merge commits, a spec-check subagent per PR (Fable for tickets 06, 07, 10, 12 and 13), and review comments forwarded to the ticket's session. Use subagents only for small read-only checks. Related: [[pr-review-workflow]].
=== pr-review-workflow.md
---
name: pr-review-workflow
description: "User reviews every PR on gatehouse; work each ticket on its own branch + PR, never merge myself"
metadata:
  node_type: memory
  type: feedback
  originSessionId: 3d504ff6-39bb-4bd8-8df4-dd455f02f420
  modified: 2026-12-05T16:13:09.695Z
---

The user reviews every PR on gatehouse, and the plan may change as a res
… [1387 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I'm treating those memory files as harmless harness output, so I'll copy them into `docs/agents/memory/` and note it in the PR. I'm also considering whether to mention that the global Claude and opencode settings live outside the repo, keeping it brief. Next up is the handoff doc for opencode.

Next I'm checking the app's route mounting and the index file for the sweeper and webhook worker, plus the test helpers. I also want to see how the env-gated webhook delivery tests skip.

</details>

**Tool call: `shell`**

```sh
cat src/index.ts src/app.ts | head -150; grep -rn "skipIf\|describe.skip\|runIf" src --include=*.ts | head; cat src/test/http.ts | head -30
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
import { errorFields, sweepOverdueOrders } from "./lib/orders/expire-orders.ts";
import { setCursorKey } from "./lib/pagination.ts";
import { startDeliveryWorker } from "./lib/webhooks/worker.ts";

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

const deliveryWorker = startDeliveryWorker();

// Expires overdue orders every second; a slow sweep is never overlapped by the next one.
let sweeping = false;
const sweepTimer = setInterval(() => {
  if (sweeping) return;
  sweeping = true;
  sweepOverdueOrders()
    .catch((error: unknown) => {
      console.error(
        JSON.stringify({ level: "error", msg: "order_sweep_failed", ...errorFields(error) }),
      );
    })
    .finally(() => {
      sweeping = false;
    });
}, 1_000);

const app = createApp();
const server = Bun.serve({ port: env.PORT, fetch: app.fetch });
console.log(JSON.stringify({ level: "info", msg: "listening", port: server.port }));

async function shutdown(): Promise<void> {
  clearInterval(purgeTimer);
  clearInterval(sweepTimer);
  await server.stop();
  await deliveryWorker.stop();
  await sql.end({ timeout: 5 });
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown());
process.on("SIGINT", () => void shutdown());
import type { Context } from "hono";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ErrorCode } from "./lib/http/errors.ts";
import { ApiError, ERROR_STATUS, errorBody } from "./lib/http/errors.ts";
import { requireAuth } from "./lib/http/require-auth.ts";
import { requireMember } from "./lib/http/require-member.ts";
import { authRoutes } from "./routes/auth.ts";
import { orgCoverRoutes, publicCoverRoutes } from "./routes/covers.ts";
import { orgEventRoutes } from "./routes/events.ts";
import { healthRoutes } from "./routes/health.ts";
import { orderRoutes } from "./routes/orders.ts";
import { orgOrderRoutes } from "./routes/org-orders.ts";
import { orgRoutes } from "./routes/orgs.ts";
import { publicEventRoutes } from "./routes/public-events.ts";
import { teamRoutes } from "./routes/teams.ts";
import { ticketTypeRoutes } from "./routes/ticket-types.ts";
import { webhookRoutes } from "./routes/w
… [4023 more characters truncated]
```

</details>

**Tool call: `shell`**

```sh
grep -n "holdSeconds\|canDeliver\|process.env" src/test/*.ts src/webhook-delivery.integration.test.ts src/orders-expiry.integration.test.ts | head -20; sed -n 108,217p DECISIONS.md | grep -n "^- \*\*" | cut -c1-160
```

<details><summary>Tool result</summary>

```
src/test/http.ts:2:export const baseUrl = (process.env.GATEHOUSE_URL ?? "http://localhost:8080").replace(/\/$/, "");
src/test/receiver.ts:17:export const canDeliver = (process.env.WEBHOOK_ALLOWED_HOSTS ?? "")
src/test/receiver.ts:22:export const retryBaseSeconds = Number(process.env.WEBHOOK_RETRY_BASE_SECONDS ?? 2);
src/webhook-delivery.integration.test.ts:11:import { canDeliver, expectedSignature, retryBaseSeconds, startReceiver } from "./test/receiver.ts";
src/webhook-delivery.integration.test.ts:54:describe.runIf(canDeliver)("webhook delivery", () => {
src/orders-expiry.integration.test.ts:23:const holdSeconds = Number(process.env.ORDER_HOLD_SECONDS ?? 600);
src/orders-expiry.integration.test.ts:25:describe.runIf(holdSeconds <= 5)("expiry before claims", () => {
src/orders-expiry.integration.test.ts:40:    await Bun.sleep((holdSeconds + 1) * 1000);
src/orders-expiry.integration.test.ts:53:    await Bun.sleep((holdSeconds + 1) * 1000);
src/orders-expiry.integration.test.ts:66:    await Bun.sleep((holdSeconds + 1) * 1000);
src/orders-expiry.integration.test.ts:74:describe.runIf(holdSeconds <= 5)("cancelling after expires_at", () => {
src/orders-expiry.integration.test.ts:79:    await Bun.sleep((holdSeconds + 1) * 1000);
src/orders-expiry.integration.test.ts:98:    await Bun.sleep(holdSeconds * 1000 - 50);
src/orders-expiry.integration.test.ts:107:describe.runIf(holdSeconds <= 5)("claims queued on the order row lock across expires_at", () => {
src/orders-expiry.integration.test.ts:119:      const lock = await holdOrderRowLock(orderId, holdSeconds + 1.5);
4:- **Covers are stored in Postgres** (`event_covers`, one row per Event, `bytea`), so they persist across restarts and `down -v` clears them with everything el
5:- **`cover_url` is the relative path `/api/events/{id}/cover`**, the same for every upload. It is set as soon as a cover is uploaded, even on a draft, but the
6:- **The 5 MB limit applies to the file, not the request.** The body is read as a stream and abandoned with 413 once it passes 5,242,880 bytes plus 64 KiB of m
7:- **Type detection reads magic bytes only**: PNG's 8-byte signature or JPEG's `FF D8 FF`. An empty file or anything else is 400 `unsupported_media_type`. A bo
8:- **Uploads check 404 → 413/400 → 409.** A cancelled Event's cover is frozen: a valid upload gets 409 `event_cancelled`, like PATCH. The upload locks the even
12:- **A URL blocked at delivery time is a failed attempt.** It's recorded with `status_code: null` and follows the normal backoff, up to 5 attempts.
14:- **Delivery Attempt objects** are `{id, delivery_id, type, attempt, status_code, created_at}`. `delivery_id` is the `id` in the body, which is the occurrenc
15:- **Webhook objects** are `{id, org_id, url, events, kind, created_by, created_at}`, never with the secret. `events` must be a non-empty list of the five spe
16:- **`order.paid` data is `{order}`**, the order object the API returns, without tickets, so a 10,000-unit order doesn't make a huge body an
… [4035 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I think I have enough to go on now. Next I want to pin down the known limitations: payment is just a mock card, covers are stored in Postgres, and I need to check whether the rate limit lives in memory or the database. I'll grep for the rate limit, the token expiry, and password hashing to see what the decisions actually are.

</details>

**Tool call: `shell`**

```sh
sed -n 57,107p DECISIONS.md | cut -c1-260; grep -n "process.env\|env\." src/config.ts | head
```

<details><summary>Tool result</summary>

```
## Tickets

- **Complimentary Tickets** (from CSV import) count as sold and appear in the attendee list, the export and the holder's `/me/tickets`. They can't be refunded. Event cancellation makes them void with no ledger entry.
- **Ticket codes** appear in every ticket object returned to an authorized caller: the buyer, the holder, and the event org's owners and staff (orders, attendee list, `/me/tickets`, check-in). They are never sent in webhooks, never logged, and not in the CSV e
- **Holder name** is stored on the ticket: the buyer's name at purchase time, or the name from the CSV row.

## Auth

- **Emails are stored lowercase everywhere**: users, ticket holders, CSV imports and member lookups.

- **Opaque bearer tokens**: 256 random bits, stored as a SHA-256 hash with an expiry. No JWTs, because logout has to revoke a token, which needs a database lookup anyway.
- **Logout revokes only the token it was called with.** The user's other tokens stay valid.
- **Passwords are hashed with argon2id at 19 MiB and 2 passes** (OWASP's minimum), so many concurrent registrations fit in the container's memory.
- **Password length counts Unicode code points**, so an emoji is one character.
- **`user` objects are `{id, email, name, created_at}`.** Names are trimmed and must be 1 to 200 characters (code points); emails are trimmed, lowercased and at most 254 characters.
- **Login validates only that `email` and `password` are strings** (400 otherwise). A malformed email or out-of-range password is just a failed login (401) and counts towards the rate limit, except an email over 254 characters, which no user can have: it gets 
- **The `Bearer` scheme is matched case-insensitively** (RFC 9110).
- **The login rate limit is a sliding 60-second window per lowercase email, for known and unknown emails alike.** We read "more than 10 failed logins" as "the attempt after the 10th failure": failures 1 to 10 get 401, and from then on every attempt gets 429, t
- **Failures older than the window and expired tokens are purged every minute.**
- **Unknown emails still run a full argon2 verification** against a throwaway hash (computed at boot), so response time doesn't reveal which emails are registered. A password outside 10 to 1024 characters skips hashing for every email, which reveals only that 

## Orgs and members

- **`org` objects are `{id, name, slug, created_at}`.** Org names follow the user name rule: trimmed, 1 to 200 characters.
- **Slugs are not normalized.** `Acme` or a slug with spaces is a 400, not silently lowercased.
- **`GET /orgs` items are flat**: the org's fields plus the caller's `role` (`{id, name, slug, created_at, role}`), ordered by the org's creation time. Members are listed in the order they joined.
- **A target who isn't a Member is checked before the Owner check.** `PATCH`/`DELETE /members/{userId}` for a non-member gives 404 even to Staff, following 404 → 403. Staff can already see the member list, so this reveals nothing.
- **Last-owner ch
… [3668 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I'm moving on to writing README.md and HARNESS.md now, with about 15:15 on the clock, aiming for well-structured docs that aren't too long. The README should cover the full system, including the open-PR features like refunds, check-in, CSV, waitlist, lead refunds, and lead webhooks, plus the event cancellation cascade (#14), which isn't built yet but has a DECISIONS bullet. I'll flag in the PR that the cascade and hardening sections still need confirmation.

I'm checking the known limitations I can state as true today: payment is a mock card check, webhook delivery is at-least-once per attempt, and the sweeper and webhook worker run in the API process. I still need to confirm whether the load target has a dedicated test, so I'll check what issue #17 plans before writing that one.

</details>

**Tool call: `shell`**

```sh
gh issue view 17 --json body -q .body; gh issue view 14 --json body -q .body | head -30; sed -n 191,242p SPEC.md | grep -in "card" | head
```

<details><summary>Tool result</summary>

```
## Parent

Gatehouse API (SPEC.md) #1

## What to build

The API meets the p95 target at the scored data size and passes a security review.

## Acceptance criteria

- [ ] A seed script creates 100 events, 10k tickets and 5k ledger entries; a load test with 50 clients keeps p95 under 500ms on the routes the spec lists
- [ ] Indexes back every paginated list and lookup
- [ ] A fuzz test (bad JSON, wrong types, huge strings, unexpected fields) never produces a 500
- [ ] An audit confirms no passwords, tokens, secrets or card numbers in logs or responses; the cross-tenant 404 sweep passes

Terms follow `GLOSSARY.md`; decisions in `DECISIONS.md` and `docs/adr/` apply.

## Addendum A changes

- [ ] Index events (org_id, team_id). The 404 sweep also runs as Scoped Staff, and the fuzz test covers the team routes.

Spec: `SPEC-ADDENDUM-A.md`. Terms: GLOSSARY "Teams"; decisions: DECISIONS "Teams (Addendum A)" and ADR 0003 (PR #23).

## Parent

Gatehouse API (SPEC.md) #1

## What to build

Cancelling an Event voids every Ticket, refunds paid Orders one at a time, cancels pending Orders and clears the Waitlist, then fires `event.cancelled`.

## Acceptance criteria

- [ ] Every non-void ticket becomes Void, checked-in ones included; Complimentary Tickets are voided with no ledger entry
- [ ] Each `paid` or `partially_refunded` order gets one `refund` entry (0 for free orders) and one `order.refunded`, and ends `refunded`
- [ ] Pending orders become `cancelled`; the Waitlist is cleared and nobody is promoted
- [ ] Works for drafts and for events that have already started; it's permanent; the ledger still balances

Terms follow `GLOSSARY.md`; decisions in `DECISIONS.md` and `docs/adr/` apply.

8:| `POST /api/orders/{orderId}/pay` | Order's buyer | `card_number` | `200 {order, tickets}` |
37:- Card `4242424242424242` succeeds. Card `4000000000000002` returns 402 `payment_declined`, and the order stays `pending`. Any other value returns 400 `invalid_card`.  
39:- Never store or log the full card number. Orders may store `card_last4`.
```

</details>

<details><summary>Thinking</summary>

I'm planning the README with an architecture section covering request flow, layers, the data and concurrency model, background workers, and a domain map from routes to lib. I'll keep the routes to a brief list by area with their files, and note that some lib directories (refunds, ledger, checkin, waitlist, csv) came in through separate PRs. Event cancellation has no lib directory of its own, since events.ts handles it, so that's fine as is.

Ill wait for the actual next thinking before writing anything here.

</details>

**Tool call: `write`**

````json
{
  "path": "README.md",
  "content": "# Gatehouse\n\nBackend API for multi-tenant event ticketing, built in one day for the Antler Harness Hackathon (December 5, 2026). Organizations run Events and sell Tickets, Attendees buy them, and Staff check people in at the door. There is no frontend.\n\n- **Contract:** [`SPEC.md`](SPEC.md) plus [`SPEC-ADDENDUM-A.md`](SPEC-ADDENDUM-A.md) (Teams), kept word for word.\n- **Vocabulary:** [`GLOSSARY.md`](GLOSSARY.md). Capitalised terms below (Hold, Release, Lead, Event Scope, ...) are defined there.\n- **Judgment calls:** [`DECISIONS.md`](DECISIONS.md), with the larger trade-offs as ADRs in [`docs/adr/`](docs/adr/).\n- **How it was built:** [`HARNESS.md`](HARNESS.md) (agents, skills, orchestration).\n\n## Quick start\n\n```sh\ndocker compose up\ncurl http://localhost:8080/api/health   # {\"status\":\"ok\"}\n```\n\nThat is the only setup step. Compose starts three services:\n\n| Service | Role |\n| --- | --- |\n| `secrets` | One-shot job that writes a random Postgres password into a volume on first boot, so no credential lives in the repo |\n| `db` | Postgres 17 |\n| `api` | The Bun app on `:8080`. Healthy once `/api/health` answers |\n\nData persists across `docker compose restart`. `docker compose down -v` wipes the data and the generated password.\n\n| Variable | Default | Meaning |\n| --- | --- | --- |\n| `GATEHOUSE_PORT` | `8080` | Host port for the API (lets several stacks run side by side) |\n| `ORDER_HOLD_SECONDS` | `600` | How long a pending Order holds inventory |\n| `WEBHOOK_RETRY_BASE_SECONDS` | `2` | Base delay for webhook retry backoff |\n| `WEBHOOK_ALLOWED_HOSTS` | (empty) | Hostnames exempt from the private-address block |\n\n## Architecture\n\n### Stack\n\nBun and TypeScript (strict), HTTP through [Hono](https://hono.dev), Postgres 17 through the `postgres` driver with hand-written SQL (no ORM), Zod 4 for input validation, Vitest for tests.\n\n### Layers\n\n```text\nHTTP request\n  │\n  ▼\nsrc/app.ts          middleware: requireAuth (401) → requireMember (404, resolves Event Scope)\n  │                 one error handler: ApiError → spec error body; anything else → 500 internal_error\n  ▼\nsrc/routes/*.ts     HTTP adapters only: parse and validate, check permissions, call lib, shape JSON.\n  │                 Routes never import src/db.\n  ▼\nsrc/lib/<area>/     business logic by domain; each module owns its SQL and its transactions\n  │\n  ▼\ndb/schema/          declarative SQL applied at every boot, plus plpgsql functions for the\n                    race-prone work (expiry, promotion, scope, webhook fan-out)\n```\n\n| Area | Routes | Logic |\n| --- | --- | --- |\n| Auth (register, login, logout, me) | `routes/auth.ts` | `lib/auth/` |\n| Organizations and Members | `routes/orgs.ts` | `lib/orgs/` |\n| Teams and Team Memberships (Addendum A) | `routes/teams.ts` | `lib/teams/`, `db/schema/functions/teams.sql` |\n| Events, publishing, Ticket Types | `routes/events.ts`, `routes/ticket-types.ts`, `routes/public-events.ts` | `lib/events/` |\n| Orders, payment, cancel, expiry | `routes/orders.ts`, `routes/org-orders.ts` | `lib/orders/`, `db/schema/functions/orders.sql` |\n| Refunds and the ledger | `routes/refunds.ts` | `lib/refunds/`, `lib/ledger/` |\n| Waitlist and Promotion | `routes/waitlist.ts` | `lib/waitlist/`, `db/schema/functions/waitlist.sql` |\n| Check-in, attendee list, CSV import and export | `routes/attendees.ts` | `lib/checkin/`, `lib/csv.ts` |\n| Cover images | `routes/covers.ts` | `lib/covers/` |\n| Webhooks | `routes/webhooks.ts` | `lib/webhooks/`, `db/schema/functions/webhooks.sql` |\n\n`src/db/` holds the connection, the schema runner and the signed pagination cursors. `src/test/` holds the integration test helpers.\n\n### Correctness model\n\nThe scoring punishes overselling, double payment, double check-in and an unbalanced ledger, so these rules hold everywhere:\n\n- **The database enforces inventory** ([ADR 0001](docs/adr/0001-inventory-enforced-by-database
… [6659 more characters truncated]
````

<details><summary>Tool result</summary>

```
Created file successfully: README.md
```

</details>

<details><summary>Thinking</summary>

I'm checking the claim about 50 parallel buyers on the last units against the orders integration test, and grepping to confirm the concurrency count. The argon2id detail checks out, and so do the lib/ledger and routes/waitlist.ts locations. The csv module path from PR #38 still needs confirming.

</details>

**Tool call: `shell`**

```sh
grep -rn "Array.from({ length: [0-9]*" src/*.integration.test.ts | head -20
```

<details><summary>Tool result</summary>

```
src/auth.integration.test.ts:48:    const responses = await Promise.all(Array.from({ length: 10 }, () => register(email)));
src/event-scope.integration.test.ts:234:      Array.from({ length: 10 }, async () => {
src/events.integration.test.ts:250:      Array.from({ length: 10 }, (_, i) =>
src/login-rate-limit.integration.test.ts:38:    const responses = await Promise.all(Array.from({ length: 25 }, () => login(email, WRONG)));
src/login-rate-limit.integration.test.ts:64:      Array.from({ length: 15 }, () => login(email, TEST_PASSWORD)),
src/login-rate-limit.integration.test.ts:73:    const responses = await Promise.all(Array.from({ length: 30 }, () => login(email, WRONG)));
src/login-rate-limit.integration.test.ts:82:      Array.from({ length: 100 }, () => login(`burst-${crypto.randomUUID()}@example.com`, WRONG)),
src/orders-cancel.integration.test.ts:93:      Array.from({ length: 20 }, () => cancelOrder(orderId, buyer.token)),
src/orders-cancel.integration.test.ts:104:      Array.from({ length: 10 }, () =>
src/orders-expiry.integration.test.ts:93:      Array.from({ length: 8 }, () =>
src/orders-idempotency.integration.test.ts:136:      Array.from({ length: 20 }, () => createOrder(eventId, buyer.token, body, key)),
src/orders.integration.test.ts:172:    const buyers = await Promise.all(Array.from({ length: 30 }, () => registeredUser("Racer")));
src/orgs.integration.test.ts:32:      Array.from({ length: 5 }, () => createOrg(user.token, { name: "Acme", slug })),
src/payment.integration.test.ts:167:      Array.from({ length: 20 }, () =>
src/payment.integration.test.ts:209:    const types = Array.from({ length: 10 }, () => ({ quantity: 1000, max_per_order: 1000 }));
src/publishing.integration.test.ts:87:      Array.from({ length: 10 }, () => eventAction(orgId, eventId, "cancel", owner.token)),
src/webhook-delivery.integration.test.ts:130:      Array.from({ length: 20 }, () =>
```

</details>

**Tool call: `edit`**

```json
{
  "path": "README.md",
  "oldString": "for example 50 parallel buyers on the last units, 10 concurrent check-ins of one code, and concurrent refunds with and without a shared `Idempotency-Key`.",
  "newString": "for example 30 buyers racing for the last units, 20 concurrent payments of one order, 10 concurrent check-ins of one code, and concurrent refunds with and without a shared `Idempotency-Key`."
}
```

<details><summary>Tool result</summary>

```
Edited README.md (1 replacement)
```

</details>

<details><summary>Thinking</summary>

I'm checking whether payment line 167 handles concurrent payments for a single order, so I'll take a quick look at it.

</details>

**Tool call: `shell`**

```sh
sed -n 160,172p src/payment.integration.test.ts
```

<details><summary>Tool result</summary>

```
const orderId = await createdOrderId(
      sale.eventId,
      sale.buyer.token,
      oneLine(sale.ticketTypeId, 3),
    );

    const responses = await Promise.all(
      Array.from({ length: 20 }, () =>
        payOrder(orderId, sale.buyer.token, { card_number: GOOD_CARD }),
      ),
    );

    expect(responses.filter((r) => r.status === 200)).toHaveLength(1);
```

</details>

<details><summary>Thinking</summary>

Next I'm moving on to HARNESS.md, where I'll copy the memory notes into docs/agents/memory/. I also need to cover the orchestrator handoff from Claude Code to OpenCode around 13:45, the spec checker subagents, the skills list, and the grilling setup for Addendum A, and I'm still deciding whether the tickets should go through to-tickets or to-spec.

The spec was split into tickets, which are sub-issues of #1. I'll leave the body of #1 unchecked for now and phrase that part neutrally. The global OpenCode config at ~/.config/opencode/AGENTS.md lives outside the repo, so I'll mention it as existing there and leave including it to the user or orchestrator.

</details>

**Tool call: `shell`**

```sh
mkdir -p docs/agents/memory && cp ~/.claude/projects/-Users-main-Code-antler-hackathon-2026-gatehouse/memory/*.md docs/agents/memory/ && ls docs/agents/memory; ls .claude/skills/*/ -d | xargs -n1 basename | tr '\n' ' '; gh issue view 1 --json body -q .body | head -20
```

<details><summary>Tool result</summary>

```
hackathon-eod-submission.md
MEMORY.md
orchestrator-role.md
pr-review-workflow.md
stack-baseline-fillthemat.md
ls: -d: No such file or directory
: agents PHASE-BOUNDARIES.md SKILL.md : agents DEEPENING.md DESIGN-IT-TWICE.md SKILL.md : agents scripts SKILL.md : ADR-FORMAT.md agents GLOSSARY-FORMAT.md SKILL.md : agents SKILL.md : agents SKILL.md : agents SKILL.md : agents SKILL.md : agents SKILL.md : agents SKILL.md : agents HTML-REPORT.md SKILL.md : agents CREDITS.md SKILL.md : agents LOGIC.md SKILL.md UI.md : agents SKILL.md : agents SKILL.md : agents domain.md issue-tracker-github.md issue-tracker-gitlab.md issue-tracker-local.md SKILL.md triage-labels.md : agents mocking.md SKILL.md tests.md : agents GLOSSARY-FORMAT.md LEARNING-RECORD-FORMAT.md MISSION-FORMAT.md RESOURCES-FORMAT.md SKILL.md : agents SKILL.md : agents SKILL.md : agents SKILL.md : AGENT-BRIEF.md agents OUT-OF-SCOPE.md SKILL.md : agents SKILL.md : agents SKILL.md : agents SKILL.md template.sh : SKILL.md : agents SKILL-MECHANICS.md SKILL.md ## Problem Statement

Organizations need a backend that runs ticketed events end to end. Owners and staff create events and ticket types and sell them. Attendees buy tickets without overselling, pay, and get refunded. Staff check people in at the door. The organization gets an accurate ledger and signed webhooks. All of it is multi-tenant, so no organization can ever see another's data.

## Solution

Gatehouse, an HTTP JSON API on `localhost:8080/api`, started with `docker compose up`. `SPEC.md` is the contract. Domain language is in `GLOSSARY.md`, judgment calls in `DECISIONS.md`, and architecture decisions in `docs/adr/`.

## User Stories

1. As a visitor, I want to register and log in, so that I can buy tickets.
2. As a user, I want my session revoked on logout, so that a stolen token stops working.
3. As a user, I want failed logins rate-limited, so that my password can't be brute-forced.
4. As a user, I want to create an Organization, so that I can run Events.
5. As an Owner, I want to add, promote, demote and remove Members, so that my team has the right access.
6. As an Owner, I want the last Owner to be protected, so that the Organization is never left without one.
7. As Staff, I want to create draft Events in local time with a time zone, so that start times are right across DST.
8. As Staff, I want to add Ticket Types with price, quantity, per-order limits and a sales window, so that I control sales.
9. As Staff, I want to publish an Event once it has Ticket Types, so that Attendees can find it.
10. As an Owner, I want to cancel an Event, so that every Ticket is voided and paid Tickets are refunded automatically.
```

</details>

<details><summary>Thinking</summary>

I'm checking whether the `.claude/skills` folder has `to-spec` and `to-tickets`, since issue #1 reads like a PRD with problem statement, solution, and user stories, which matches the to-spec format and suggests tickets come from to-tickets.

I'm deciding whether to say the spec and tickets were made with the to-spec and to-tickets skills, but I haven't confirmed that yet, so I'll check the orchestrator transcript for "to-tickets" in the main project log.

</details>

**Tool call: `shell`**

```sh
cd ~/.claude/projects/-Users-main-Code-antler-hackathon-2026-gatehouse && for s in to-spec to-tickets grill-with-docs triage implement-spec tdd code-review handoff wayfinder; do printf "%s: " $s; grep -l "\"skill\":\"$s\"\|<command-name>/$s<\|Skill.*\"$s\"" *.jsonl 2>/dev/null | wc -l; done; ls *.jsonl | wc -l
```

<details><summary>Tool result</summary>

```
to-spec:        0
to-tickets:        0
grill-with-docs:        0
triage:        0
implement-spec:        0
tdd:        0
code-review:        0
handoff:        0
wayfinder:        0
       1
```

</details>

**Tool call: `shell`**

```sh
cd ~/.claude/projects/-Users-main-Code-antler-hackathon-2026-gatehouse && grep -o '"skill":"[a-z-]*"\|command-name>/[a-z-]*' *.jsonl */*.jsonl 2>/dev/null | sed 's/.*://' | sort | uniq -c | sort -rn | head -20; ls
```

<details><summary>Tool result</summary>

```
3 "grilling"
   3 "domain-modeling"
   2 command-name>/subtask
   2 command-name>/restart
   2 command-name>/context
   2 "update-config"
3d504ff6-39bb-4bd8-8df4-dd455f02f420
3d504ff6-39bb-4bd8-8df4-dd455f02f420.jsonl
memory
```

</details>

**Tool call: `shell`**

```sh
cd ~/.claude/projects/ && grep -oh '"skill":"[a-z-]*"\|command-name>/[a-z-]*' -r -- *gatehouse* 2>/dev/null | sort | uniq -c | sort -rn | head -20; grep -oh 'to-tickets\|to-spec\|grill-with-docs' -- -Users-main-Code-antler-hackathon-2026-gatehouse/*.jsonl | sort | uniq -c
```

<details><summary>Tool result</summary>

```
28 command-name>/work-ticket
  24 "skill":"pr"
  24 "skill":"code-review"
  23 "skill":"tdd"
   3 "skill":"grilling"
   3 "skill":"domain-modeling"
   2 command-name>/subtask
   2 command-name>/restart
   2 command-name>/context
   2 "skill":"update-config"
  35 grill-with-docs
  29 to-spec
  30 to-tickets
```

</details>

<details><summary>Thinking</summary>

I've confirmed that to-spec, to-tickets, and grill-with-docs are the skills the orchestrator relies on. The code-review skill isn't in .claude/skills, so it must come from Claude Code itself, and I'll note that. The pr skill is vendored. Next I'll write HARNESS.md.

</details>

**Tool call: `write`**

````json
{
  "path": "HARNESS.md",
  "content": "# Harness\n\nHow Gatehouse was built: one human reviewing every PR, one orchestrator agent, and up to three implementer agents working tickets in parallel. Everything specific to Gatehouse (app code, schema, tests, docs) was written during the event. The harness (skills, agent scripts, conventions) is listed below; every file it uses is in this repo.\n\n## The loop\n\n```text\n                     SPEC.md (+ addenda)\n                            │  /to-spec, /to-tickets, /grill-with-docs\n                            ▼\n              GitHub issue #1 with sub-issues (tickets),\n              native blocked-by links, GLOSSARY, DECISIONS, ADRs\n                            │\n   ┌────────────────────────┴──────────────────────────┐\n   │ Orchestrator (Rex session `main`)                  │\n   │  computes the ticket frontier, spawns implementers,│\n   │  runs a spec check per PR, relays review comments  │\n   └──────┬───────────────────┬──────────────────┬──────┘\n          │ spawn-ticket.sh   │                  │ tell.sh\n          ▼                   ▼                  ▼\n   t-<slug> session     t-<slug> session    t-<slug> session    (≤ 3 at once)\n   own git worktree     own worktree        own worktree\n   own compose stack    own port            own port\n   /work-ticket <n>:  read docs → /tdd at the HTTP seam → verify → /code-review → PR (/pr)\n          │\n          ▼\n   PR → spec-check subagent comment → human review → merge (merge commit, never squash)\n```\n\n### Roles\n\n- **The human** (repo owner) reviews and merges every PR. No agent merges. Review comments go back through the orchestrator to the ticket's implementer, which still has its context.\n- **Orchestrator.** The agent in the Rex session `main`. It never writes app code and never reads whole diffs. It tracks the frontier (`gh api repos/{owner}/{repo}/issues/1/sub_issues`), starts implementers, runs spec checks, forwards reviews, retargets stacked PRs after merges, cleans up worktrees, and turns spec addenda into tickets. Its rules are in [`docs/agents/orchestration.md`](docs/agents/orchestration.md).\n- **Implementers.** One agent per ticket, in its own Rex session (`t-<slug>`) and git worktree (`../gatehouse-wt/<slug>`), running the [`work-ticket`](.claude/skills/work-ticket/SKILL.md) skill. Each gets its own `GATEHOUSE_PORT`, `GATEHOUSE_URL` and `COMPOSE_PROJECT_NAME`, so several `docker compose` stacks run side by side without touching each other. It builds test-first through the HTTP API, runs `bun run verify` on a fresh `down -v && up`, self-reviews, opens a PR with `Closes #<n>`, and reports `PR #x open for #n` to `main`.\n- **Spec checker.** A fresh read-only subagent per PR. It reads the ticket's acceptance criteria, `SPEC.md`, `DECISIONS.md` and the ADRs, runs the branch in a scratch worktree on its own port, probes it with curl, and posts one PR comment titled \"Spec check (automated)\" with findings ranked blocker, should-fix or nit. The money tickets (payment, refunds, waitlist, cancellation) got a stronger model.\n\n### Rules that made parallel work safe\n\n- **Tickets are vertical slices** with native GitHub blocked-by links. A ticket starts when its blockers are closed, or when its only open blocker has a PR: then it branches from that PR's branch (stacked PRs). Merge commits keep the stacks clean.\n- **One seam.** Every integration test talks HTTP to `GATEHOUSE_URL`, the same way the hidden test suite does, so tests survive refactors and agents can't test through private functions.\n- **Shared vocabulary and decisions.** `GLOSSARY.md` fixes the terms (an agent writes \"Hold\", never \"reservation\"). Every open judgment call becomes one bullet in `DECISIONS.md`, and decisions with real trade-offs become ADRs. Tickets point at these files instead of repeating them.\n- **Messages are pointers.** Agents exchange issue, PR and commit numbers, not pasted content.\n- **Push after every green slice**, so a dea
… [4824 more characters truncated]
````

<details><summary>Tool result</summary>

```
Created file successfully: HARNESS.md
```

</details>

<details><summary>Thinking</summary>

I'm going through the draft's open questions: the Rex link looks like a guess and should come out, and the "Opus, or Fable for money tickets" line is supported by the orchestration plan, so it can stay. The "triage" wording is in the docs, though it's better to tie it to addenda specifically. I still need to verify the "opencode export" command against the handoff, which says "opencode session."

I'm checking `opencode --help` to confirm the export command, though I'll phrase it generically as "exported from OpenCode" either way. The ticket references also line up with the decisions doc, so those are fine. The one claim I need to fix is that every file the harness uses lives in this repo, since global configs like the personal OpenCode and Claude settings sit outside it. I'll say the project-level harness is in the repo and the personal global config isn't.

</details>

**Tool call: `shell`**

```sh
opencode --help 2>&1 | grep -i "export\|session" | head; which rex; rex --help 2>&1 | head -5
```

<details><summary>Tool result</summary>

```
--continue, -c          Continue the last session
  --session, -s string    Session ID to continue, or to create if it does not exist
  uninstall          Uninstall OpenCode, keeping session data, configuration, and state
  session            Manage sessions
/Users/main/Library/Application Support/com.superlogical.rex/RexServer/Versions/Current/Rex Server.app/Contents/MacOS/rex
The multiplexer for all work.

Usage:
  rex [command] [flags]
```

</details>

**Tool call: `shell`**

```sh
python3 - <<'EOF'
import re
p='HARNESS.md'
s=open(p).read()
s=s.replace("The harness (skills, agent scripts, conventions) is listed below; every file it uses is in this repo.","The harness (skills, agent scripts, conventions) is listed below, and all of its project files are in this repo.")
s=s.replace("[Rex](https://rex.dev) is a terminal multiplexer that agents can drive.","Rex is a terminal multiplexer that agents can drive.")
s=s.replace("OpenCode sessions exported with `opencode export`,","OpenCode sessions exported with `opencode session`,")
open(p,'w').write(s)
EOF
bun fmt --check README.md HARNESS.md 2>&1 | tail -5
```

<details><summary>Tool result</summary>

```
(no output, exit code 0)
```

</details>

<details><summary>Thinking</summary>

I'm wondering whether bun fmt also checks markdown files. Since this change is docs-only, I don't need the full test suite, so I'll run the quick verification checks instead. I also want to see whether the memory notes formatting causes bun fmt to fail.

</details>

**Tool call: `shell`**

```sh
bun run verify:checks 2>&1 | tail -8
```

<details><summary>Tool result</summary>

```
Entry point of type library 'bun' specified in compilerOptions
<related file="tsconfig.json" line="7" column="15">File is entry point of type library specified here.</related>
</error>
note: 1 dependency in package.json is not installed. Run: bun install
note: Stopped before type checking 99 files. Fix the errors above to see the rest.
Found 1 error, checked 0 files [11.16ms]
error: script "typecheck" exited with code 1
error: script "verify:checks" exited with code 1
```

</details>

**Tool call: `shell`**

```sh
bun install >/dev/null 2>&1; bun run verify:checks 2>&1 | tail -5
```

<details><summary>Tool result</summary>

```
104 |     expect((await listWebhooks(orgId, owner.token, "?cursor=junk")).status).toBe(400);
</source>
</warning>
Linted 99 files [78.22ms]
All 105 files are formatted.
```

</details>

<details><summary>Thinking</summary>

I'm checking the README's claims against the PR contents: the refund recheck under locks matches PR #39, the moving-events recheck is in the decisions doc, and lib/csv.ts and the CSV filtering rule are also consistent. The ledger summary and the login rate-limit claim look fine too, so I'm moving on to verifying the `bun start` build.

Next I'll weigh whether a reviewer subagent fact-check is worth the time, since this is docs-only and the skill only asks for code review. I'm leaning toward skipping it for now: commit, push, and open the PR first, then decide whether to review afterward. There's no attribution line from the system context to add, so I'll leave that out.

</details>

**Tool call: `shell`**

```sh
git add README.md HARNESS.md docs/agents/memory && git commit -qm "docs: README and HARNESS for submission

README covers architecture, running the tests, known limitations and
Addendum A. HARNESS describes the orchestrator/implementer loop and lists
the harness files, with the orchestrator's memory notes copied in." && git push -qu origin 17-docs 2>&1 | tail -2; date
```

<details><summary>Tool result</summary>

```
remote:      https://github.com/jakegoodmandev/gatehouse/pull/new/17-docs        
remote: 
Sat  5 Dec 2026 15:12:34 EST
```

</details>

<details><summary>Thinking</summary>

The time is confirmed at 15:12, which checks out. Next I'll load the PR skill so I can write the body.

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
… [1386 more characters truncated]
````

</details>

**Tool call: `shell`**

````sh
cat > "$TMPDIR/pr18.md" <<'EOF'
## Summary

Submission docs, first pass. Docs only, no code.

```diff
+README.md              # quick start, architecture (layers, area map, correctness model,
+                       #   webhooks, Teams/Event Scope), running tests, known limitations
+HARNESS.md             # orchestrator/implementer/spec-checker loop, Rex, worktrees,
+                       #   Addendum A, Claude Code → OpenCode switch, harness file table
+docs/agents/memory/    # orchestrator's Claude Code memory notes, copied verbatim
```

- README describes the system as of `main` **plus open PRs #36–#41** (refunds, ledger, check-in, CSV, waitlist, Lead refunds, Lead Webhooks), so it is ahead of `main` until they merge.
- Not covered yet: event cancellation cascade (#14) and hardening (#17) beyond what DECISIONS already says. Load-test and fuzz results go into README in the final pass.
- `DECISIONS.md`, `GLOSSARY.md` and the ADRs are untouched on purpose. They get reconciled with the code in the final pass, once the other PRs land.

## Evidence

- Every path, script and test claim in README was checked against the tree and the open PR file lists (for example, "20 concurrent payments of one order" is `payment.integration.test.ts`).
- `bun run verify:checks` passes (typecheck, lint, fmt).

## Merge Danger

**Door:** two-way

**Blast Radius:** docs

The memory notes in `docs/agents/memory/` are public once the repo is public. They contain no secrets, only the role, the workflow and the stack notes.

Closes #18
EOF
gh pr create --base main --head 17-docs --title "17: Submission docs" --body-file "$TMPDIR/pr18.md"
````

<details><summary>Tool result</summary>

```
https://github.com/jakegoodmandev/gatehouse/pull/42
hint: if you need to wait for this pull request to be reviewed, merged, or closed before continuing, use this instead of polling:
    gh event listen --resource https://github.com/jakegoodmandev/gatehouse/pull/42 --event com.github.pull_request.review.submitted.v1,com.github.pull_request.state.changed.v1
  - It prints the first event as a JSON line on stdout and exits; run it again to wait for the next one.
  - Add `--timeout` to stop waiting after a while, for example `--timeout 30m`; it then exits with status 8.
  - Events carry no details; read the pull request to see what changed.
  - It misses changes made before it starts, so read the pull request once it is running.
  - See `gh event listen --help` for other event types.
  - Event subscriptions are in preview and may not be enabled for your account.
```

</details>

<details><summary>Thinking</summary>

I'm weighing whether to keep "Closes #18" in the PR description, since merging now would close the issue while a final pass is still pending. I'll leave that choice to the orchestrator and flag it in my report, and I'm now reporting back to the main thread.

</details>

**Tool call: `shell`**

```sh
/Users/main/Code/antler-hackathon-2026/gatehouse/scripts/agents/tell.sh main "PR #42 open for #18 (t-17-docs): README.md + HARNESS.md first pass, docs only. README reflects main plus open PRs #36-#41; #14 cascade and #17 load/fuzz results not described yet. Also copied the orchestrator's Claude memory notes into docs/agents/memory/ (no secrets) so HARNESS can include them; say if you'd rather drop them. DECISIONS/GLOSSARY/ADRs untouched. Note: body says 'Closes #18', so merging before the final pass closes the issue. Standing by for the final-pass ping."
```

<details><summary>Tool result</summary>

```
(no output, exit code 0)
```

</details>

### 🤖 Assistant · 20:12:48Z

I opened PR #42 against `main` with first drafts of `README.md` and `HARNESS.md`, and told `main`. The files are only docs. The typecheck, lint and format checks pass. I didn't run the integration tests, since no code changed.

- **README.md:** how to start the app, the architecture (layers, which file handles each area, how overselling and double-processing are prevented, webhooks, Teams and Event Scope from Addendum A, security), how to run the tests, and known limitations. It also explains that the hold-expiry and webhook-delivery tests are skipped unless the app is started with `ORDER_HOLD_SECONDS=2` or `WEBHOOK_ALLOWED_HOSTS` set.
- **HARNESS.md:** the orchestrator, implementer and spec-checker loop, Rex sessions and worktrees, and how Addendum A was turned into tickets. It also covers the midday switch from Claude Code to OpenCode, using `handoff-opencode.md` as evidence. It has a table of harness files and the skills used most.

Things to know before you review:

- **The README is ahead of `main`.** It describes `main` plus the open PRs #36–#41, so it's only accurate once those merge.
- **Not covered yet:** event cancellation (#14) has no PR yet, and the load-test and fuzz results from hardening (#17) aren't in yet. Both go in the final pass.
- **I added the orchestrator's Claude memory notes** to `docs/agents/memory/`, because the spec says harness files must be included. They contain no secrets, but they become public with the repo. Say if you'd rather I remove them.
- **The PR body says `Closes #18`**, so merging it before the final pass closes the issue.
- **Not yet checked by anyone else:** the facts in the docs were checked by me against the code and the open PR file lists, but there was no separate review.

`DECISIONS.md`, `GLOSSARY.md` and the ADRs are unchanged, as you asked. I'm waiting for your ping to do the final pass that brings them in line with the code.

### 👤 User · 20:16:52Z

Orchestrator: PR #42 (docs first pass) merged into main; issue #18 stays open for the final pass. Keep your worktree and session. For the final pass, later: 'git fetch origin && git merge origin/main' on 17-docs (never rebase), then open a NEW PR with 'Closes #18'. I'll ping you when #14 and #17 are near done, around 5:30 PM ET at the latest.

<details><summary>Thinking</summary>

I'm going to keep this brief: I'll just acknowledge and wait. Sending a message through tell.sh would add noise, and anything typed into the orchestrator interrupts it, so I'm skipping that.

</details>

### 🤖 Assistant · 20:16:52Z

Got it. I'm keeping the `17-docs` worktree and this session, and I won't start anything else for now.

When you ping me, I'll:

1. Run `git fetch origin && git merge origin/main` on `17-docs`. I'll merge, not rebase.
2. Check `DECISIONS.md`, `GLOSSARY.md` and the ADRs against the merged code, and fix anything that no longer matches.
3. Update the README with the event cancellation from #14 and the load-test and fuzz results from #17. I'll also remove anything that was written ahead of the open PRs and didn't land.
4. Open a new PR with `Closes #18` and report it to `main`.

### 👤 User · 20:29:12Z

Orchestrator: final pass can start now. Every feature PR is merged except #43 (hardening) and #44 (event cancel), and both are in spec check. 'git fetch origin && git merge origin/main' on 17-docs (never rebase). Update README (event cancel cascade from #44, hardening/load/fuzz results from #43, known limitations), HARNESS, and reconcile DECISIONS.md, GLOSSARY.md and docs/adr/ with the code. Read the #43 and #44 diffs for their parts but don't duplicate their DECISIONS bullets or ADR 0004. Open a NEW PR against main with 'Closes #18' by about 5:15 PM ET. I'll ping you to merge main once #43 and #44 land.

**Tool call: `shell`**

```sh
git fetch -q origin && git merge --no-edit origin/main 2>&1 | tail -3; date; git log --oneline -1; for n in 43 44; do gh pr view $n --json number,title,body,files,headRefName -q '"=== #\(.number) \(.title) [\(.headRefName)]\n\(.body)\nFILES: \([.files[].path]|join(" "))"'; done 2>/dev/null | grep -v "^hint\|^  -\|^    gh event"
```

<details><summary>Tool result</summary>

````
create mode 100644 src/test/refunds.ts
 create mode 100644 src/test/waitlist.ts
 create mode 100644 src/waitlist.integration.test.ts
Sat  5 Dec 2026 15:29:15 EST
639fb9f Merge pull request #43 from jakegoodmandev/16-hardening
=== #43 16: Load and security hardening [16-hardening]
## Summary

Closes #17: load and security hardening, plus the last_owner race.

**last_owner race** (SPEC.md:152): the Owner check reads the caller's role before the org lock, so when two Owners demote each other and one commits first, the loser looked like staff and got 403.

```diff
 PATCH/DELETE /orgs/:orgId/members/:userId
   targetMemberId            # 404
-  assertOwner               # 403 on the role read before the lock
+  assertOwnerOrConcurrentlyDemoted
+    owner → ok
+    demoted by the target after this request arrived → ok (locked check decides)
+    else 403
   changeMemberRole / removeMember (org lock)
     target is last owner → 409 last_owner
     actor not owner → 403
```

`org_members` gains `role_changed_by` and `role_changed_at`; `requireAuth` records `receivedAt` before any DB read. An Owner *removed* by a concurrent request still gets 404 (the spec names only demotion; see DECISIONS.md).

**Indexes:** orders now carry their event's `org_id`, set by a `BEFORE INSERT` trigger so every insert path (paid, pending, free, waitlist promotion) fills it, with no foreign key (one share-locked the org row on every order insert and pushed order p95 past 2 s), and the org order list pages off `orders (org_id, created_at, id)` instead of joining every order. Also `events (org_id, team_id)` and a per-org published-events index. Every other list and lookup was already indexed.

**Headers:** Hono `secureHeaders` on every response (nosniff for uploaded covers); CORP left off so covers stay embeddable.

## Evidence

- `scripts/load-test.ts`: seeds 100 events, 10k tickets, 5k payments through the API; 50 clients for 20 s. Every p95 < 60 ms, no errors (public events, event, order, org orders, attendees, ledger, create order).
- Org order list query on the seeded data: 15.6 ms → 0.2 ms.
- `src/fuzz.integration.test.ts`: bad JSON, wrong top-level types, wrong field types, huge strings, extra fields, bad ids and query params on every route, team routes included. No 5xx.
- `src/tenant-sweep.integration.test.ts`: every org- and event-scoped route against another org's resources, as an Owner and as Scoped Staff (including out-of-scope events in their own org), plus another buyer's order. All 404.
- `src/secrets.integration.test.ts`: no password, token, webhook secret or card number in any response (except the one it hands out) or in the API logs.
- Race tests: concurrent demote/remove now 30 rounds; new test for an Owner demoted *before* their request arrived (still 403).
- Waitlist promotion with `ORDER_HOLD_SECONDS=2` on a fresh stack: waitlist and expiry suites pass; `org_id` is NOT NULL and matches the event's org on every order.
- Fresh `docker compose down -v && up --
… [4269 more characters truncated]
````

</details>

<details><summary>Thinking</summary>

The PR #43 merge is already on main, so that's settled. Next is reconciling DECISIONS, GLOSSARY, and the ADRs against the code, which is a big audit. I'm checking how long DECISIONS actually is first, and weighing whether to hand the section-by-section comparison to a couple of subagents to keep costs down.

I'm going to check how long DECISIONS is and how its sections are laid out now that the merge is in, since that decides whether the audit is worth splitting off.

</details>

**Tool call: `shell`**

```sh
wc -l DECISIONS.md GLOSSARY.md docs/adr/*; grep -n "^## " DECISIONS.md; ls src/lib src/routes scripts; git diff HEAD~0 --stat origin/main | tail -1; git status --short | head
```

<details><summary>Tool result</summary>

```
188 DECISIONS.md
     149 GLOSSARY.md
      27 docs/adr/0001-inventory-enforced-by-database.md
       8 docs/adr/0002-webhook-queue-table.md
      29 docs/adr/0003-event-scope.md
     401 total
5:## Stack
19:## Pagination
24:## Inventory and orders
57:## Refunds and ledger
67:## Waitlist
77:## Tickets
90:## Auth
105:## Orgs and members
115:## Events
126:## Ticket types and publishing
137:## Cover images
145:## Webhooks
158:## Teams (Addendum A)
185:## Hardening
scripts:
agents
load-test.ts

src/lib:
auth
checkin
covers
csv.test.ts
csv.ts
events
http
ledger
orders
orgs
pagination.test.ts
pagination.ts
refunds
teams
validation.test.ts
validation.ts
waitlist
webhooks

src/routes:
attendees.ts
auth.ts
covers.ts
events.ts
health.ts
orders.ts
org-orders.ts
orgs.ts
public-events.ts
refunds.ts
teams.ts
ticket-types.ts
waitlist.ts
webhooks.ts
```

</details>

<details><summary>Thinking</summary>

Now I'm spawning subagents to audit the DECISIONS doc against the code, splitting it by section. I'm leaning toward the general agent since checking claims takes reasoning, with three workers running in parallel. I also need to keep in mind that #44 will change the event cancellation bullets under Inventory and orders, so I'll leave those out to avoid duplicating what #44 adds.

I'm planning to have the workers report proposed replacements rather than edit, so they don't collide on the same file. The split will be three groups: one for the core DECISIONS sections and ADRs 0001 and 0002, one for the auth through hardening sections, and one for Teams, ADR 0003, and the glossary. I'll handle the README and HARNESS myself in the meantime.

</details>

**Tool call: `subagent`**

```json
{
  "agent": "general",
  "description": "Audit DECISIONS orders part",
  "prompt": "Read-only audit. Repo: /Users/main/Code/antler-hackathon-2026/gatehouse-wt/17-docs (branch 17-docs, up to date with origin/main). Do NOT edit files, commit, or run docker.\n\nTask: check each bullet of DECISIONS.md sections \"Stack\", \"Pagination\", \"Inventory and orders\", \"Refunds and ledger\", \"Waitlist\", \"Tickets\", plus docs/adr/0001-inventory-enforced-by-database.md and docs/adr/0002-webhook-queue-table.md, against the actual code (src/, db/schema/). Find claims that are false, stale or contradicted by the code (wrong function/file names, wrong object shapes, wrong check order, behaviour that changed, things described that don't exist). Also note important judgment calls clearly implemented in code with no DECISIONS bullet (only significant ones).\n\nContext: PR #44 (branch origin/13-event-cancel, not yet merged) implements the event cancellation cascade and adds its own DECISIONS bullets and docs/adr/0004-event-lock-first.md. Treat its changes as forthcoming: don't flag things that #44 fixes; but DO flag anything in the sections above that will contradict #44 after it merges (check with `git diff origin/main...origin/13-event-cancel`).\n\nOutput (concise, no transcript): a list of findings, each with: DECISIONS/ADR line number, the claim, what the code actually does (file:line), and a proposed replacement sentence in the same terse style. Then a short list of missing bullets (if any) with proposed text. If a section is fully accurate, say so in one line."
}
```

<details><summary>Tool result</summary>

```
[subagent session ses_db81a374affeoJxtglpahicERs, see its own transcript]
The subagent is working in the background (sessionID: ses_db81a374affeoJxtglpahicERs). You will receive a <background-result kind="subagent"> message when it goes idle, and again after each later round of work.
DO NOT sleep, poll, proactively check on its progress, or duplicate this subagent's work.
Work on non-overlapping tasks, or briefly tell the user what you launched and end your response.
To send it follow-ups or change its instructions while it runs, call subagent again with this sessionID.
```

</details>

**Tool call: `subagent`**

```json
{
  "agent": "general",
  "description": "Audit DECISIONS other sections",
  "prompt": "Read-only audit. Repo: /Users/main/Code/antler-hackathon-2026/gatehouse-wt/17-docs (branch 17-docs, up to date with origin/main). Do NOT edit files, commit, or run docker.\n\nTask: check each bullet of DECISIONS.md sections \"Auth\", \"Orgs and members\", \"Events\", \"Ticket types and publishing\", \"Cover images\", \"Webhooks\", \"Hardening\" against the actual code (src/, db/schema/, scripts/load-test.ts). Find claims that are false, stale or contradicted by the code (wrong function/file names, wrong object shapes — e.g. event objects now include team_id, tickets include checked_in_at —, wrong check order, behaviour that changed, things described that don't exist). Also note significant judgment calls clearly implemented in code with no DECISIONS bullet.\n\nContext: PR #44 (branch origin/13-event-cancel, not yet merged) implements the event cancellation cascade and adds its own DECISIONS bullets and docs/adr/0004-event-lock-first.md. Don't flag things #44 fixes, but DO flag anything in your sections that will contradict #44 after it merges (`git diff origin/main...origin/13-event-cancel`).\n\nOutput (concise, no transcript): a list of findings, each with: DECISIONS line number, the claim, what the code actually does (file:line), and a proposed replacement sentence in the same terse style. Then missing bullets (if any) with proposed text. If a section is fully accurate, say so in one line."
}
```

<details><summary>Tool result</summary>

```
[subagent session ses_db81a2737ffepTyDsB2zjvpnQB, see its own transcript]
The subagent is working in the background (sessionID: ses_db81a2737ffepTyDsB2zjvpnQB). You will receive a <background-result kind="subagent"> message when it goes idle, and again after each later round of work.
DO NOT sleep, poll, proactively check on its progress, or duplicate this subagent's work.
Work on non-overlapping tasks, or briefly tell the user what you launched and end your response.
To send it follow-ups or change its instructions while it runs, call subagent again with this sessionID.
```

</details>

**Tool call: `subagent`**

```json
{
  "agent": "general",
  "description": "Audit Teams, ADR 0003, GLOSSARY",
  "prompt": "Read-only audit. Repo: /Users/main/Code/antler-hackathon-2026/gatehouse-wt/17-docs (branch 17-docs, up to date with origin/main). Do NOT edit files, commit, or run docker.\n\nTask 1: check each bullet of DECISIONS.md section \"Teams (Addendum A)\" and docs/adr/0003-event-scope.md against the actual code (src/, db/schema/, especially db/schema/functions/teams.sql, webhooks.sql, src/lib/events/scope.ts, src/lib/http/require-member.ts, src/lib/teams/, src/lib/refunds/, src/lib/webhooks/). Flag claims that are false or stale: wrong function names (e.g. is it still `findEventInScope`/`orgEvent`/`covered_team_ids`/`led_team_ids`? Lead Webhook reach now uses `team_subtree_ids` per PR #40?), wrong lock orders, behaviour that changed.\n\nTask 2: check GLOSSARY.md (whole file) against the code and SPEC.md/SPEC-ADDENDUM-A.md: terms whose definitions no longer match behaviour (e.g. Order states, Ticket states, Waitlist/Promotion, Lead Webhook, Complimentary Ticket, Delivery Attempt count), and important domain concepts used in code/DECISIONS but missing from the glossary (e.g. Ledger / ledger entry?). Keep additions minimal.\n\nContext: PR #44 (branch origin/13-event-cancel, not merged) adds the event cancellation cascade, its own DECISIONS bullets and docs/adr/0004-event-lock-first.md. Don't flag what #44 fixes, but DO flag text that will contradict #44 after it merges (`git diff origin/main...origin/13-event-cancel`).\n\nOutput (concise, no transcript): findings with file:line of the doc, the claim, what code actually does (file:line), and a proposed replacement in the same terse style. Then proposed glossary additions, if any. If something is fully accurate, say so in one line."
}
```

<details><summary>Tool result</summary>

```
[subagent session ses_db81a0f74ffexC1G11F2n9A9Ny, see its own transcript]
The subagent is working in the background (sessionID: ses_db81a0f74ffexC1G11F2n9A9Ny). You will receive a <background-result kind="subagent"> message when it goes idle, and again after each later round of work.
DO NOT sleep, poll, proactively check on its progress, or duplicate this subagent's work.
Work on non-overlapping tasks, or briefly tell the user what you launched and end your response.
To send it follow-ups or change its instructions while it runs, call subagent again with this sessionID.
```

</details>

### 🤖 Assistant · 20:29:41Z

Meanwhile, README updates. Let me check the load-test script, the hardening DECISIONS bullets, and the ADR 0004 text.

**Tool call: `shell`**

```sh
sed -n 185,200p DECISIONS.md; head -30 scripts/load-test.ts; grep -n "GATEHOUSE\|process.env\|argv" scripts/load-test.ts | head; git show origin/13-event-cancel:docs/adr/0004-event-lock-first.md; git diff origin/main...origin/13-event-cancel -- DECISIONS.md
```

<details><summary>Tool result</summary>

```
## Hardening

- **Every response gets Hono's secure headers** (`nosniff`, frame and referrer policies), mainly for uploaded covers. `Cross-Origin-Resource-Policy` is left off so other sites can still embed public covers.
- **The load test lives in `scripts/load-test.ts`.** It seeds through the API (100 events, 10k tickets, 5k payments) and drives 50 clients at the scored routes, failing if any p95 reaches 500 ms or any request errors.
/**
 * Seeds the scored data size through the API, then runs a load test against the routes the
 * spec scores (SPEC.md "Non-functional"): 50 concurrent clients, p95 under 500 ms.
 *
 *   bun scripts/load-test.ts            # seed (or reuse .load-seed.json for this URL), then load
 *   SEED_ONLY=1 bun scripts/load-test.ts
 *   RESEED=1 DURATION_S=30 CLIENTS=50 bun scripts/load-test.ts
 *
 * Seed: one org with 100 published events, each with one ticket type; 5,000 paid orders of
 * 2 tickets each, so 10,000 tickets and 5,000 payment ledger entries. Routes that aren't on
 * this branch yet (404 `Route not found.`) are reported and skipped.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const BASE = (process.env.GATEHOUSE_URL ?? "http://localhost:8080").replace(/\/$/, "");
const CLIENTS = Number(process.env.CLIENTS ?? 50);
const DURATION_S = Number(process.env.DURATION_S ?? 20);
const SEED_FILE = ".load-seed.json";
const EVENTS = 100;
const ORDERS = 5000;
const BUYERS = 50;
const P95_TARGET_MS = 500;

type Seed = {
  base: string;
  orgId: string;
  ownerToken: string;
  buyers: string[];
  events: { id: string; ticketTypeId: string }[];
  orders: { id: string; buyer: number }[];
15:const BASE = (process.env.GATEHOUSE_URL ?? "http://localhost:8080").replace(/\/$/, "");
16:const CLIENTS = Number(process.env.CLIENTS ?? 50);
17:const DURATION_S = Number(process.env.DURATION_S ?? 20);
135:  if (process.env.RESEED || !existsSync(SEED_FILE)) return null;
243:if (!process.env.SEED_ONLY) process.exit((await run(seedData)) ? 0 : 1);
# Writes to an event's orders lock the event row first

**Event** cancellation has to void every **Ticket**, refund every paid **Order** and cancel every pending one, in one transaction, while payments, refunds, order cancels and **Promotions** may run against the same rows. Payment and refunds originally locked the order row first and the ticket types after it, and the expiry sweep locks ticket types first and orders after them (`SKIP LOCKED`). No single order of order and ticket type locks fits both, so a cancellation that took orders before ticket types could deadlock with the sweep, and one that took ticket types first could deadlock with a payment (it holds the order and waits on the ticket type the cancellation holds).

So every transaction that changes an event's orders or tickets takes the event row first, in a statement of its own: order creation, payment, order cancel, refunds, **Waitlist** joins and ticket type writes take it `FOR SHARE`, and cancellation takes it
… [9903 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

Now I'm moving on to the README. I'll add event cancellation to the architecture section, noting that events cancel in lib/events/events.ts and that it follows the event-lock-first model in ADR 0004. For hardening, I'm covering the load test results, fuzzing, tenant sweep, secrets tests, and secure headers, and adding the load test script to the running tests instructions. I also need to update the known limitations with the note about cancellation serializing against that event's payments.

Next I'm cleaning up the leftover "ahead of main" item and checking the README figures against the latest run: 393 passing with 11 skipped, and the p95 claim under 60ms.

</details>

**Tool call: `read`**

```json
{
  "path": "README.md",
  "offset": 55,
  "limit": 70
}
```

<details><summary>Tool result</summary>

````
Read file README.md, lines 55-124
55: db/schema/          declarative SQL applied at every boot, plus plpgsql functions for the
56:                     race-prone work (expiry, promotion, scope, webhook fan-out)
57: ```
58: 
59: | Area | Routes | Logic |
60: | --- | --- | --- |
61: | Auth (register, login, logout, me) | `routes/auth.ts` | `lib/auth/` |
62: | Organizations and Members | `routes/orgs.ts` | `lib/orgs/` |
63: | Teams and Team Memberships (Addendum A) | `routes/teams.ts` | `lib/teams/`, `db/schema/functions/teams.sql` |
64: | Events, publishing, Ticket Types | `routes/events.ts`, `routes/ticket-types.ts`, `routes/public-events.ts` | `lib/events/` |
65: | Orders, payment, cancel, expiry | `routes/orders.ts`, `routes/org-orders.ts` | `lib/orders/`, `db/schema/functions/orders.sql` |
66: | Refunds and the ledger | `routes/refunds.ts` | `lib/refunds/`, `lib/ledger/` |
67: | Waitlist and Promotion | `routes/waitlist.ts` | `lib/waitlist/`, `db/schema/functions/waitlist.sql` |
68: | Check-in, attendee list, CSV import and export | `routes/attendees.ts` | `lib/checkin/`, `lib/csv.ts` |
69: | Cover images | `routes/covers.ts` | `lib/covers/` |
70: | Webhooks | `routes/webhooks.ts` | `lib/webhooks/`, `db/schema/functions/webhooks.sql` |
71: 
72: `src/db/` holds the connection, the schema runner and the signed pagination cursors. `src/test/` holds the integration test helpers.
73: 
74: ### Correctness model
75: 
76: The scoring punishes overselling, double payment, double check-in and an unbalanced ledger, so these rules hold everywhere:
77: 
78: - **The database enforces inventory** ([ADR 0001](docs/adr/0001-inventory-enforced-by-database.md)). Each Ticket Type keeps `held` and `sold` counters, and every claim is one conditional `UPDATE … WHERE sold + held + n <= quantity`. The counters change only in the same transaction as the status change that justifies them.
79: - **Every race-prone read-then-write runs in one transaction**, inside one lib function or one plpgsql function, using row locks, conditional updates (`WHERE status = 'pending'`) or advisory locks. Paths that touch several Ticket Types lock them in ascending id order, so they can't deadlock.
80: - **Idempotency is settled inside the order or refund transaction**, under an advisory lock on (user, endpoint, key). Concurrent requests with the same key produce one result and identical responses.
81: - **The ledger is append-only.** Rows are never updated or deleted, and the summary is computed from them.
82: - **Holds expire without a cron dependency.** Every claim, waitlist join and Ticket Type read first expires that Event's overdue Orders in the same transaction. A 1-second sweeper handles everything else, so its timing never decides correctness.
83: - **Every Release promotes from the Waitlist in the same transaction**, so a released unit goes straight to the next person in line and is never visible to a concurrent buyer.
84: 
85: ### Webhooks
86: 
87: Deliveries go through a queue
… [3523 more characters truncated]
````

</details>

> _Context compacted._

<details><summary>Thinking</summary>

I'm waiting on three subagents for now, so I'll use the time to update the README. I need to add the event cancel cascade from #44 and the hardening results from #43, and I'll read both issue bodies in full first.

</details>

**Tool call: `shell`**

```sh
gh pr view 43 --json body -q .body | sed -n 20,80p; echo; gh pr view 44 --json body -q .body | head -60
```

<details><summary>Tool result</summary>

```
`org_members` gains `role_changed_by` and `role_changed_at`; `requireAuth` records `receivedAt` before any DB read. An Owner *removed* by a concurrent request still gets 404 (the spec names only demotion; see DECISIONS.md).

**Indexes:** orders now carry their event's `org_id`, set by a `BEFORE INSERT` trigger so every insert path (paid, pending, free, waitlist promotion) fills it, with no foreign key (one share-locked the org row on every order insert and pushed order p95 past 2 s), and the org order list pages off `orders (org_id, created_at, id)` instead of joining every order. Also `events (org_id, team_id)` and a per-org published-events index. Every other list and lookup was already indexed.

**Headers:** Hono `secureHeaders` on every response (nosniff for uploaded covers); CORP left off so covers stay embeddable.

## Evidence

- `scripts/load-test.ts`: seeds 100 events, 10k tickets, 5k payments through the API; 50 clients for 20 s. Every p95 < 60 ms, no errors (public events, event, order, org orders, attendees, ledger, create order).
- Org order list query on the seeded data: 15.6 ms → 0.2 ms.
- `src/fuzz.integration.test.ts`: bad JSON, wrong top-level types, wrong field types, huge strings, extra fields, bad ids and query params on every route, team routes included. No 5xx.
- `src/tenant-sweep.integration.test.ts`: every org- and event-scoped route against another org's resources, as an Owner and as Scoped Staff (including out-of-scope events in their own org), plus another buyer's order. All 404.
- `src/secrets.integration.test.ts`: no password, token, webhook secret or card number in any response (except the one it hands out) or in the API logs.
- Race tests: concurrent demote/remove now 30 rounds; new test for an Owner demoted *before* their request arrived (still 403).
- Waitlist promotion with `ORDER_HOLD_SECONDS=2` on a fresh stack: waitlist and expiry suites pass; `org_id` is NOT NULL and matches the event's org on every order.
- Fresh `docker compose down -v && up --build` after merging main (#37, #39, #41): 372 passed, 27 skipped. Restarting on a populated volume reapplies the schema cleanly, including the `org_id` backfill on ~27k pre-existing orders.

## Merge Danger

**Door:** two-way

**Blast Radius:** medium (schema change on `orders`, member role checks; the trigger covers any new order insert path, including waitlist promotion)


hint: if you need to wait for this pull request to be reviewed, merged, or closed before continuing, use this instead of polling:
    gh event listen --resource https://github.com/jakegoodmandev/gatehouse/pull/44 --event com.github.pull_request.review.submitted.v1,com.github.pull_request.state.changed.v1
  - It prints the first event as a JSON line on stdout and exits; run it again to wait for the next one.
  - Add `--timeout` to stop waiting after a while, for example `--timeout 30m`; it then exits with status 8.
  - Events carry no details; read the pull request to see what changed.
  - It miss
… [3334 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

Pull request #43 has already been merged, as the git log confirms, so that step is done. Next I'll update the README, starting by reading the whole file.

</details>

**Tool call: `read`**

```json
{
  "path": "README.md",
  "offset": 70
}
```

<details><summary>Tool result</summary>

```
Read file README.md, lines 70-145
70: | Webhooks | `routes/webhooks.ts` | `lib/webhooks/`, `db/schema/functions/webhooks.sql` |
71: 
72: `src/db/` holds the connection, the schema runner and the signed pagination cursors. `src/test/` holds the integration test helpers.
73: 
74: ### Correctness model
75: 
76: The scoring punishes overselling, double payment, double check-in and an unbalanced ledger, so these rules hold everywhere:
77: 
78: - **The database enforces inventory** ([ADR 0001](docs/adr/0001-inventory-enforced-by-database.md)). Each Ticket Type keeps `held` and `sold` counters, and every claim is one conditional `UPDATE … WHERE sold + held + n <= quantity`. The counters change only in the same transaction as the status change that justifies them.
79: - **Every race-prone read-then-write runs in one transaction**, inside one lib function or one plpgsql function, using row locks, conditional updates (`WHERE status = 'pending'`) or advisory locks. Paths that touch several Ticket Types lock them in ascending id order, so they can't deadlock.
80: - **Idempotency is settled inside the order or refund transaction**, under an advisory lock on (user, endpoint, key). Concurrent requests with the same key produce one result and identical responses.
81: - **The ledger is append-only.** Rows are never updated or deleted, and the summary is computed from them.
82: - **Holds expire without a cron dependency.** Every claim, waitlist join and Ticket Type read first expires that Event's overdue Orders in the same transaction. A 1-second sweeper handles everything else, so its timing never decides correctness.
83: - **Every Release promotes from the Waitlist in the same transaction**, so a released unit goes straight to the next person in line and is never visible to a concurrent buyer.
84: 
85: ### Webhooks
86: 
87: Deliveries go through a queue table ([ADR 0002](docs/adr/0002-webhook-queue-table.md)). The Delivery row is inserted in the same transaction as the action that causes it (payment, refund, check-in, Promotion, cancellation), so there is exactly one Delivery per occurrence and Webhook, even across a crash. An in-process worker claims due rows with `FOR UPDATE SKIP LOCKED`, signs and sends them, records each Delivery Attempt, and retries with exponential backoff up to five attempts. The destination address is checked at registration and again on the address actually connected to, so DNS rebinding can't reach a private network.
88: 
89: ### Teams and Event Scope (Addendum A)
90: 
91: Addendum A splits Organizations into nested Teams (up to five levels) and narrows what Scoped Staff and Leads can see and do. One mechanism carries it ([ADR 0003](docs/adr/0003-event-scope.md)):
92: 
93: - Two SQL functions, `covered_team_ids` and `led_team_ids`, compute the caller's Event Scope from the current team tree with a recursive query.
94: - `requireMember` resolves the scope once per request. Org routes find Events only through `findEventInScope`, which re
… [4468 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I'm going through the README updates: adding an event cancel point to the correctness model and a hardening/performance section with load test results, plus a load test in the tests. I also need to confirm the Event Scope known limitation is still accurate, which a subagent will audit, and add the last_owner race note.

</details>

**Tool call: `edit`**

```json
{
  "path": "README.md",
  "oldString": "- **Every Release promotes from the Waitlist in the same transaction**, so a released unit goes straight to the next person in line and is never visible to a concurrent buyer.\n",
  "newString": "- **Every Release promotes from the Waitlist in the same transaction**, so a released unit goes straight to the next person in line and is never visible to a concurrent buyer.\n- **Locks are taken in one order: Event, then Ticket Types by id, then Orders, then Tickets** ([ADR 0004](docs/adr/0004-event-lock-first.md)). Pay, refund and order cancel share-lock the Event row first, so they queue behind an Event cancellation instead of deadlocking with it.\n\n### Event cancellation\n\nCancelling an Event runs the whole cascade in one transaction: it clears the Waitlist (nobody is promoted), cancels pending Orders and releases their holds, and refunds each paid Order in full with one refund ledger entry per Order (0 for free Orders). Every Ticket becomes Void, checked-in ones included. Complimentary Tickets are voided with no ledger entry. Each refund fires `order.refunded`, then one `event.cancelled` fires. Refunds and cancellation share the same write path (`writeRefund`), so the ledger stays balanced either way.\n"
}
```

<details><summary>Tool result</summary>

```
Edited README.md (1 replacement)
```

</details>

**Tool call: `edit`**

```json
{
  "path": "README.md",
  "oldString": "- IDs are random UUIDs, and pagination cursors are HMAC-signed and bound to the list that issued them.\n",
  "newString": "- IDs are random UUIDs, and pagination cursors are HMAC-signed and bound to the list that issued them.\n- Every response carries Hono's secure headers (`nosniff`, frame and referrer policies), which matters mostly for uploaded covers.\n\n### Performance\n\n`scripts/load-test.ts` seeds the scored data size through the API (100 Events, 10,000 Tickets, 5,000 payment ledger entries), then drives 50 concurrent clients at the routes the spec scores for 20 seconds. On a laptop, every route's p95 stayed under 60 ms (target: 500 ms) with no errors. Every paginated list and lookup is backed by an index. For example, Orders carry their Event's `org_id` (set by a trigger) so the org order list pages off one index instead of joining every Order, which took that query from 15.6 ms to 0.2 ms.\n"
}
```

<details><summary>Tool result</summary>

```
Edited README.md (1 replacement)
```

</details>

**Tool call: `edit`**

````json
{
  "path": "README.md",
  "oldString": "They include real concurrency tests, for example 30 buyers racing for the last units, 20 concurrent payments of one order, 10 concurrent check-ins of one code, and concurrent refunds with and without a shared `Idempotency-Key`.",
  "newString": "They include real concurrency tests, for example 30 buyers racing for the last units, 20 concurrent payments of one order, 10 concurrent check-ins of one code, concurrent refunds with and without a shared `Idempotency-Key`, two Owners demoting each other, and Event cancellation racing pay, refund and create-order.\n\nThree suites act as the security review:\n\n- `fuzz.integration.test.ts` sends bad JSON, wrong types, huge strings, extra fields and bad ids and query parameters to every route. None may return a 5xx.\n- `tenant-sweep.integration.test.ts` calls every org- and event-scoped route against another org's resources, as an Owner and as Scoped Staff. All must return 404.\n- `secrets.integration.test.ts` checks that no password, token, webhook secret or card number appears in any response (apart from the one moment it is handed out) or in the API logs.\n\n```sh\nbun scripts/load-test.ts   # seed, then 50 clients against GATEHOUSE_URL; fails if any p95 ≥ 500 ms\n```"
}
````

<details><summary>Tool result</summary>

```
Edited README.md (1 replacement)
```

</details>

<details><summary>Thinking</summary>

I'm checking that the test files referenced actually exist and that the load test's DURATION default is what's expected. I also need to look at the secrets test for how it handles logs, and confirm the README's webhooks list mentions "cancellation." Those all look fine.

</details>

**Tool call: `shell`**

```sh
ls src/fuzz.integration.test.ts src/tenant-sweep.integration.test.ts src/secrets.integration.test.ts; grep -n "DURATION_S\|CLIENTS\|500" scripts/load-test.ts | head -8; grep -n "ADR\|0004" DECISIONS.md | head
```

<details><summary>Tool result</summary>

```
src/fuzz.integration.test.ts
src/secrets.integration.test.ts
src/tenant-sweep.integration.test.ts
3: * spec scores (SPEC.md "Non-functional"): 50 concurrent clients, p95 under 500 ms.
7: *   RESEED=1 DURATION_S=30 CLIENTS=50 bun scripts/load-test.ts
16:const CLIENTS = Number(process.env.CLIENTS ?? 50);
17:const DURATION_S = Number(process.env.DURATION_S ?? 20);
20:const ORDERS = 5000;
22:const P95_TARGET_MS = 500;
101:      { name: "General", price_cents: 1500, quantity: 100_000 },
114:  await pool(ORDERS, CLIENTS, async (i) => {
7:- Architecture decisions with real trade-offs are recorded as ADRs in `docs/adr/`.
27:- **Holds are enforced by counters (ADR 0001).** Each Ticket Type's `held` and `sold` counters decide every claim, and `remaining = quantity − sold − held`. Because `held` doesn't drop by itself at `expires_at`, every claim, waitlist join and ticket type read first expires that ticket type's overdue orders in the same transaction. A sweeper handles the rest.
40:- **Order creation locks all of the event's ticket types**, in id order, before expiring overdue orders and claiming (ADR 0001). That serializes concurrent orders for one event across its ticket types, which is cheap and makes deadlocks impossible.
180:- **Scope is worked out in one place (ADR 0003).** Two SQL functions, `covered_team_ids` and `led_team_ids`, give the caller's Event Scope. The org middleware, the order routes outside `/orgs`, refunds and webhook selection all use them. Org routes that take an Event look it up through `findEventInScope`. `team_id` appears on public event objects too, as the addendum says "every event object". Team ids are random and no public route accepts them.
```

</details>

<details><summary>Thinking</summary>

The ADR 0004 link will stay broken until #44 merges, which is acceptable since the orchestrator will ping to merge main once it lands, and I'll note that in the PR. Next I'm going through the harness updates, asking what has changed since the first pass, such as the spec-check and stacked PRs, and whether the final pass itself is part of that change. I also need to double-check the ticket references, because the addendum tickets look like #24–#27 rather than the "18 to 21" I wrote, and the numbering in the ticket titles is off too.

I'm going to check the ticket numbers against the issues themselves, since the harness note says tickets 18 to 21 but the titles use a different numbering, so I'll look them up with gh.

</details>

**Tool call: `shell`**

```sh
gh issue list --state all --limit 60 --json number,title,state -q '.[] | "\(.number) \(.state) \(.title)"' | sort -n
```

<details><summary>Tool result</summary>

```
1 OPEN Gatehouse API (SPEC.md)
2 CLOSED 01: Walking skeleton: compose, health, errors, pagination
3 CLOSED 02: Auth: register, login, logout, me
4 CLOSED 03: Orgs and members, with tenant access rules
5 CLOSED 04: Events with time zones
6 CLOSED 05: Ticket types, publishing and public browsing
7 CLOSED 06: Orders: Holds and idempotency
8 CLOSED 07: Payment, tickets and order views
9 CLOSED 08: Webhooks: registration, queue table, signed delivery
10 CLOSED 09: Order expiry and buyer cancel
11 CLOSED 10: Refunds and ledger
12 CLOSED 11: Check-in and attendee list
13 CLOSED 12: Waitlist and Promotion
14 OPEN 13: Event cancellation cascade
15 CLOSED 14: Attendee CSV import and export
16 CLOSED 15: Cover images
17 CLOSED 16: Load and security hardening
18 OPEN 17: Submission docs
24 CLOSED 18: Teams and Team Memberships
25 CLOSED 19: Team scope on Events
26 CLOSED 20: Lead refunds and ledger
27 CLOSED 21: Lead Webhooks
```

</details>

<details><summary>Thinking</summary>

I'm checking that the ticket numbers line up with the issue numbers, since "tickets 18 to 21" maps to issues #24 through #27. Next I need to work out whether the Event Scope seam belongs to ticket 05, which is issue #6 on publishing and ticket types. I can't confirm that quickly from memory, so I'll check the body of issue #6 for an "Addendum A" section.

</details>

**Tool call: `shell`**

```sh
for n in 5 6 7; do echo "== $n"; gh issue view $n --json body -q .body | grep -A6 -i "addendum a"; done | head -40; gh pr list --state all --limit 50 --json number,title -q '.[] | "\(.number) \(.title)"' | sort -n | tr '\n' ';'
```

<details><summary>Tool result</summary>

```
== 5
== 6
## Addendum A changes

- [ ] Use only the shared org event lookup for finding events, so ticket 19 can swap in scope in one place.

Spec: `SPEC-ADDENDUM-A.md`. Terms: GLOSSARY "Teams"; decisions: DECISIONS "Teams (Addendum A)" and ADR 0003 (PR #23).

## Addendum A changes (revised)

- [ ] Event Scope seam: `findEventInScope(scope, orgId, eventId)` and the list-condition helper, with scope fixed to "everything". Stop exporting `getOrgEvent`, so a route that bypasses the seam fails typecheck. #8, #12, #15 and #16 depend on this seam, not on #25

(Correction after review of Addendum A. See PR #23 commit ede1bfe: DECISIONS "Teams (Addendum A)", docs/adr/0003-event-scope.md, GLOSSARY "Event Scope".)

== 7
19 01: Walking skeleton: compose, health, errors, pagination;20 02: Auth: register, login, logout, me;21 03: Orgs and members, with tenant access rules;22 04: Events with time zones;23 Addendum A: spec, glossary and decisions;28 05: Ticket types, publishing and public browsing;29 18: Teams and Team Memberships;30 06: Orders: Holds and idempotency;31 19: Team scope on Events;32 07: Payment, tickets and order views;33 15: Cover images;34 09: Order expiry and buyer cancel;35 08: Webhooks: registration, queue table, signed delivery;36 10: Refunds and ledger;37 11: Check-in and attendee list;38 Attendee CSV import and export;39 20: Lead refunds and ledger;40 21: Lead Webhooks;41 12: Waitlist and Promotion;42 17: Submission docs;43 16: Load and security hardening;44 Event cancellation cascade (#14);
```

</details>

<details><summary>Thinking</summary>

I'm deciding whether to apply the DECISIONS edits now. Since #44 also touches DECISIONS, a merge conflict could come up around the stale bullet near line 134, but I'm fine resolving that later. I'll make the edits anyway to keep the overlap small, starting by looking at lines 95 to 135.

</details>

**Tool call: `read`**

```json
{
  "path": "DECISIONS.md",
  "offset": 96,
  "limit": 60
}
```

<details><summary>Tool result</summary>

```
Read file DECISIONS.md, lines 96-155
96: - **Passwords are hashed with argon2id at 19 MiB and 2 passes** (OWASP's minimum), so many concurrent registrations fit in the container's memory.
97: - **Password length counts Unicode code points**, so an emoji is one character.
98: - **`user` objects are `{id, email, name, created_at}`.** Names are trimmed and must be 1 to 200 characters (code points); emails are trimmed, lowercased and at most 254 characters.
99: - **Login validates only that `email` and `password` are strings** (400 otherwise). A malformed email or out-of-range password is just a failed login (401) and counts towards the rate limit, except an email over 254 characters, which no user can have: it gets 401 without being recorded.
100: - **The `Bearer` scheme is matched case-insensitively** (RFC 9110).
101: - **The login rate limit is a sliding 60-second window per lowercase email, for known and unknown emails alike.** We read "more than 10 failed logins" as "the attempt after the 10th failure": failures 1 to 10 get 401, and from then on every attempt gets 429, the right password included, until the oldest of those failures is 60 seconds old. Rate-limited attempts and successful logins don't count, and a success doesn't clear earlier failures. Each attempt claims a pending slot in a short transaction under a per-email advisory lock, and the password check runs outside it, so no pooled connection is held while hashing. Pending slots count towards the cap, so concurrent attempts can't exceed 10 failures. A success deletes its slot and a failure confirms it. Only confirmed failures give 429. When pending attempts are what fills the window, a new attempt waits (up to about 2s) for them to finish, so an in-flight success never blocks anyone.
102: - **Failures older than the window and expired tokens are purged every minute.**
103: - **Unknown emails still run a full argon2 verification** against a throwaway hash (computed at boot), so response time doesn't reveal which emails are registered. A password outside 10 to 1024 characters skips hashing for every email, which reveals only that the password is invalid.
104: 
105: ## Orgs and members
106: 
107: - **`org` objects are `{id, name, slug, created_at}`.** Org names follow the user name rule: trimmed, 1 to 200 characters.
108: - **Slugs are not normalized.** `Acme` or a slug with spaces is a 400, not silently lowercased.
109: - **`GET /orgs` items are flat**: the org's fields plus the caller's `role` (`{id, name, slug, created_at, role}`), ordered by the org's creation time. Members are listed in the order they joined.
110: - **A target who isn't a Member is checked before the Owner check.** `PATCH`/`DELETE /members/{userId}` for a non-member gives 404 even to Staff, following 404 → 403. Staff can already see the member list, so this reveals nothing.
111: - **Last-owner checks lock the org row** (`FOR NO KEY UPDATE`) and count Owners under it. The caller's Owner role is checked again under th
… [8851 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I need to check how #44 handles lines 133 and 134 so my change doesn't conflict with it. I'll pull up the DECISIONS diff for #44 and see what it touches.

</details>

**Tool call: `shell`**

```sh
git diff origin/main...origin/13-event-cancel -- DECISIONS.md GLOSSARY.md README.md HARNESS.md | grep "^[-+@]" | cut -c1-220
```

<details><summary>Tool result</summary>

```
--- a/DECISIONS.md
+++ b/DECISIONS.md
@@ -43,13 +43,13 @@ Judgment calls where the spec is silent. Vocabulary follows `GLOSSARY.md`.
-- **Paying needs the event to be published.** An order of a cancelled event is 409 `invalid_order_state`, checked in the same conditional transition. Pay locks only the order row, so cancelling an event must lock its pe
+- **Paying needs the event to be published.** An order of a cancelled event is 409 `invalid_order_state`, checked in the same conditional transition. Pay holds the event row for share, so it finishes before an Event can
-- **Paying locks the order row first, then its ticket types in id order**, moving each item's units from `held` to `sold`. Concurrent payments of one order wait on the row lock; all but the first get 409.
+- **Paying locks the event row for share, then the order row, then its ticket types in id order**, moving each item's units from `held` to `sold`. Concurrent payments of one order wait on the row lock; all but the first
-- **Cancel checks run 401 → 404 → 403 → 409 (`invalid_order_state`)** and return `200 {order}`, without tickets (a pending order has none). Cancelling locks the order row before its ticket types, the same lock order as 
+- **Cancel checks run 401 → 404 → 403 → 409 (`invalid_order_state`)** and return `200 {order}`, without tickets (a pending order has none). Cancelling locks the event row for share, then the order row, then its ticket t
@@ -76,7 +76,7 @@ Judgment calls where the spec is silent. Vocabulary follows `GLOSSARY.md`.
-- **Complimentary Tickets** (from CSV import) count as sold and appear in the attendee list, the export and the holder's `/me/tickets`. They can't be refunded. Event cancellation makes them void with no ledger entry.
+- **Complimentary Tickets** (from CSV import) count as sold and appear in the attendee list, the export and the holder's `/me/tickets`. They can't be refunded. Event cancellation makes them void with no ledger entry and
@@ -130,7 +130,10 @@ Judgment calls where the spec is silent. Vocabulary follows `GLOSSARY.md`.
-- **Cancelling a cancelled event is 409 `event_cancelled`**, as the spec says. Concurrent cancels are one conditional update each, so exactly one gets 200.
+- **Cancelling a cancelled event is 409 `event_cancelled`**, as the spec says. Concurrent cancels queue on the event row lock; the first gets 200, the rest 409.
+- **Every write to an event's orders or tickets locks the event row first, in a statement of its own (ADR 0004).** Order creation, payment, order cancel, refunds, Waitlist joins and ticket type writes hold it FOR SHARE;
+- **Event cancellation works on drafts, published and started events.** Overdue pending orders become `expired` (as the sweeper would), other pending orders `cancelled`; the Waitlist is deleted before anything is releas
+- **A cancellation's Refund lists every ticket it voided** in `ticket_ids` (id order), checked-in ones included, so `refunded_cents` is the price of every ticket void
… [35 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I'm weighing whether editing line 134 will clash with PR #44, which inserts bullets right after line 133. Adjacent changes like that usually conflict, but I figure it's manageable to resolve at merge time, so I'll go ahead and apply the edits for the "other sections" audit.

</details>

**Tool call: `execute`**

```json
{
  "code": "const p = \"/Users/main/Code/antler-hackathon-2026/gatehouse-wt/17-docs/DECISIONS.md\";\nconst edits = [\n [\"Only confirmed failures give 429. When pending attempts are what fills the window, a new attempt waits (up to about 2s) for them to finish, so an in-flight success never blocks anyone.\",\n  \"Confirmed failures at the cap give 429 at once. When pending attempts are what fills the window, a new attempt waits (up to about 2s) for one to finish, and gets 429 only if no slot opens.\"],\n [\"PATCH fields can't be `null`.\", \"PATCH fields can't be `null`, except `team_id` (see Teams).\"],\n [\"`{id, org_id, title, description, timezone, starts_at_local, ends_at_local, starts_at, ends_at, status, cover_url, created_at}`\", \"`{id, org_id, title, description, timezone, starts_at_local, ends_at_local, starts_at, ends_at, status, team_id, cover_url, created_at}`\"],\n [\"- **PATCH validates before it checks state**: an invalid edit to a cancelled event is 400, a valid one is 409 `event_cancelled` (400 → 409).\",\n  \"- **PATCH validates before it checks state**: the Event and any target Team must exist (404), a move needs permission (403), then the fields and schedule must be valid (400), and only then does a cancelled event give 409 `event_cancelled`.\"],\n [\"`getOrgEvent` is gone, so a route can't bypass the seam. Until #25, every Member covers every event, Owners lead everywhere and Staff lead nowhere, so \\\"sees everything\\\" never means \\\"leads everything\\\".\",\n  \"`getOrgEvent` is gone, so a route can't bypass the seam. Teams (#25) only filled in the scope functions behind it (see Teams).\"],\n [\"and drives 50 clients at the scored routes, failing if any p95 reaches 500 ms or any request errors.\",\n  \"and drives 50 clients at the scored routes for 20 s, failing if any p95 reaches 500 ms or any measured request errors. Routes missing from the branch (404 at the first probe) are reported and skipped, so it ran on partial branches during the day.\"],\n];\nconst r = await tools.read ? null : null;\nreturn \"noop\";"
}
```

<details><summary>Tool result</summary>

```
noop
```

</details>

<details><summary>Thinking</summary>

I'm going to make a lot of edits, and the code-mode execute has no file tools, so I'll use the edit tool. Instead of doing each one by hand, I'm weighing a shell Python script that does the replacements and asserts each one matches exactly once. First I still need the exact text of several DECISIONS and GLOSSARY lines I haven't read yet.

I still need to read the DECISIONS and GLOSSARY lines, plus ADR 0001 and 0003, before I can make the edits. Line 55 sits right at the edge of the #44 hunk, so it may conflict, and I'll deal with that when I get there. The README also needs a few fixes: the write-limitation wording, the Lead Webhooks scope, and the expiry sentence.

</details>

**Tool call: `shell`**

```sh
sed -n '1,56p;60,75p;83,88p;156,190p' DECISIONS.md | cut -c1-400 | grep -n "" | grep -v "^[0-9]*:$"
```

<details><summary>Tool result</summary>

```
1:# Decisions
3:Judgment calls where the spec is silent. Vocabulary follows `GLOSSARY.md`.
5:## Stack
7:- Architecture decisions with real trade-offs are recorded as ADRs in `docs/adr/`.
8:- **HTTP on Hono, running on Bun.** It keeps handlers as plain `Request` → `Response` functions. Auth, the org-access check, body limits and error mapping each live in one middleware, which keeps the 401 → 404 → 403 → 400 → 409 order in one place. We considered plain `Bun.serve` routes; it's the same speed but needs more hand-written wiring.
10:- **No database credential in the repo.** A one-shot `secrets` service writes a random Postgres password into a volume on first boot; Postgres and the API read it from there. `down -v` discards it with the data.
11:- **The schema is declarative and runs on every boot.** Files in `db/schema/` (by name, then `functions/`) are applied in one transaction under an advisory lock, so each file must be idempotent (`IF NOT EXISTS`, `CREATE OR REPLACE`). There is no migration history table.
12:- **IDs are UUIDv4** from `gen_random_uuid()` (122 random bits).
13:- **Client errors raised by Hono itself keep their status** (401, 403, 404, 413, 429 map to the spec's code for that status); any other 4xx becomes 400 `validation_error`.
14:- **Unexpected errors return 500 with code `internal_error`.** The spec lists no 500 code; the body still uses the error format and never includes internals. The log line records only the error's name and SQLSTATE, never its message.
15:- **JSON bodies are capped at 1 MiB** (413 `payload_too_large`). Uploads have their own limits.
16:- **Malformed input that reaches SQL is a 400.** Postgres data exceptions (SQLSTATE class 22) map to `validation_error`. Path IDs that aren't UUIDs give 404, since they can't name anything. That check runs after authentication and before any SQL, so a bad ID without a token is still 401.
17:- **Path IDs are case-insensitive.** Every path ID goes through `parseId()`, which returns the lowercase UUID (or null, for a 404) before any lookup, comparison or cursor scope uses it.
19:## Pagination
21:- **Lists are ordered by `(created_at, id)`.** The cursor is the last item's key plus the list it came from (endpoint and tenant), HMAC-SHA256-signed with a server key stored in the database (so cursors survive restarts), and a cursor that fails the signature check, or came from a different list, gives 400 `validation_error`.
22:- **`limit` must be a plain integer.** Values like `1.5`, `1e3` or `abc` give 400 `validation_error`, like `limit < 1`.
24:## Inventory and orders
26:- **Prices are locked in when the order is created.** Each Order Item stores `unit_price_cents` at creation, and payment charges exactly the `total_cents` returned then, even if the Ticket Type's price changed during the Hold. Each Ticket copies its item's price, and refunds add up those Ticket prices.
27:- **Holds are enforced by counters (ADR 0001).** Each Ticket Type's `held` and `sold` counters decide every cl
… [16763 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I'm noticing the DECISIONS line numbers in the output are off, since they came from grep -n on sed output. I need lines 57-75 for the refunds and waitlist sections, plus 83-88 for the "Tickets" CSV parsing. I'll grep for those specific strings rather than re-reading the whole saved file.

</details>

**Tool call: `shell`**

```sh
grep -n "join orders\|joining\|order row first\|same order as payment\|own transaction\|RFC 4180\|same as the merged member\|nobody Leads\|any request errors" DECISIONS.md | cut -c1-600
```

<details><summary>Tool result</summary>

```
48:- **Paying locks the order row first, then its ticket types in id order**, moving each item's units from `held` to `sold`. Concurrent payments of one order wait on the row lock; all but the first get 409.
55:- **Orders carry their event's `org_id`.** A `BEFORE INSERT` trigger copies it from the event, so every insert path fills it and the org order list pages off `(org_id, created_at, id)` instead of joining every order to its event. Events never change org. The column has no foreign key: one would share-lock the org row on every order insert, which pushed order p95 past 2 s under load.
63:- **Refunds lock the order row, then its tickets in id order, then their ticket types in id order**, the same order as payment. Concurrent refunds of one order run one at a time, so a ticket is refunded once.
69:- **Check order for joining:** 401 → 404 (bad id, event not published, or ticket type not the event's) → 409 `sales_closed` (event started) → 409 `already_on_waitlist` → 409 `not_sold_out`. Someone already in line gets `already_on_waitlist` even if units have since come free (which only happens after the event starts, when it is `sales_closed` first anyway).
70:- **Leave and `/waitlist/me` give 404 for anyone not in line**, whatever the event's state, including a bad id or a ticket type of another event. Leaving and rejoining puts you at the back.
72:- **Promotion fills `remaining` from the line, rather than counting released units.** Each Release (cancel, expiry, refund, raising `quantity`) calls one plpgsql function, `promote_from_waitlist`, in its own transaction after releasing; it hands each free unit to the next person. So one unit promotes one person, and units go on public sale only once the line is empty.
85:- **CSV import parsing**: RFC 4180 (quoted fields, `""`, CRLF/LF/CR). The header row matches `email`, `name` and `ticket_type` in any order and case, and extra columns are ignored. Blank lines are skipped and don't count as rows. A row too short to reach the email, name and ticket_type columns, a bad email, or a name that fails the usual name rules is a row error. `ticket_type` matches a ticket type name of this event exactly, after trimming. If several ticket types share that name, the oldest wins. Duplicate emails are allowed (one Holder can have several Tickets).
175:- **Team races are settled in the database.** Every Team Membership change locks the `org_members` rows of both the caller and the target, in one statement ordered by `user_id`. That way two Leads can't remove a user from their last two teams at once, two Leads removing each other can't deadlock, and the caller's rights are checked again under the lock. A Lead removed, or an Owner demoted, a moment earlier can't still make the change. This is the same as the merged member code. A per-org team-tree advisory lock is taken exclusively to create, move or delete teams, and in shared mode for Te
181:- **The scope functions return NULL for "every team".** `covered_team_ids` and 
… [478 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I want to verify a couple of the subagents' claims myself, since they cited file:line. The two I'm least sure about are #9, where ADR0001 sold_out comes from the precheck, and #3, about listTicketTypes running as separate statements. A quick spot-check of those should be cheap.

</details>

**Tool call: `shell`**

```sh
sed -n 160,190p src/lib/orders/create-order.ts; sed -n 60,85p src/lib/events/ticket-types.ts; sed -n 15,30p src/lib/orders/expire-orders.ts; cat docs/adr/0001-inventory-enforced-by-database.md docs/adr/0003-event-scope.md
```

<details><summary>Tool result</summary>

```
}
    if (event.started || lines.some((line) => !line.ticketType.on_sale)) {
      return { ok: false, code: "sales_closed" };
    }
    // The ticket type rows are locked, so this check can't go stale before the claims.
    const short = lines.some(
      ({ quantity, ticketType: t }) => t.sold + t.held + quantity > t.quantity,
    );
    if (short) return { ok: false, code: "sold_out" };

    const totalCents = lines.reduce((sum, l) => sum + l.quantity * l.ticketType.price_cents, 0);
    const free = totalCents === 0;
    for (const line of lines.toSorted((a, b) => (a.ticket_type_id < b.ticket_type_id ? -1 : 1))) {
      const claimed = free
        ? await tx`
            UPDATE ticket_types SET sold = sold + ${line.quantity}, updated_at = now()
            WHERE id = ${line.ticket_type_id} AND sold + held + ${line.quantity} <= quantity
            RETURNING id`
        : await tx`
            UPDATE ticket_types SET held = held + ${line.quantity}, updated_at = now()
            WHERE id = ${line.ticket_type_id} AND sold + held + ${line.quantity} <= quantity
            RETURNING id`;
      // Unreachable while the rows are locked; throwing rolls back any earlier claims.
      if (claimed.length !== 1) throw new Error("inventory claim failed under lock");
    }

    const [orderRow] = await tx<OrderRow[]>`
      INSERT INTO orders (user_id, event_id, status, total_cents, expires_at)
      VALUES (${input.buyer.id}, ${input.eventId}, ${free ? "paid" : "pending"},
        ${totalCents}, now() + make_interval(secs => ${holdSeconds}))
      RETURNING ${tx(ORDER_COLUMNS)}`;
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
  for (const { event_id } of events) {
    try {
      const [row] = await sql<{ count: number }[]>`
        SELECT expire_overdue_orders(${event_id}) AS count`;
      expired += row?.count ?? 0;
    } catch (error: unknown) {
      console.error(
        JSON.stringify({
          level: "error",
          msg: "order_sweep_failed",
          event_id,
          ...errorFields(error),
        }),
      );
    }
  }
# Inventory is enforc
… [5692 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I'm checking whether errorFields includes the message, since the subagent claims the sweeper logs error.message. I'll run a quick check to confirm.

</details>

**Tool call: `shell`**

```sh
grep -n "errorFields" -A10 src/lib/orders/expire-orders.ts | head -14; grep -rn "message" src/app.ts | head -5
```

<details><summary>Tool result</summary>

```
26:          ...errorFields(error),
27-        }),
28-      );
29-    }
30-  }
31-  return expired;
32-}
33-
34-/** What a sweep failure log says: the error's class, message and Postgres code, if any. */
35:export function errorFields(error: unknown): { error: string; message?: string; code?: string } {
36-  if (!(error instanceof Error)) return { error: typeof error };
37-  const code = "code" in error && typeof error.code === "string" ? error.code : undefined;
38-  return { error: error.name, message: error.message, ...(code ? { code } : {}) };
39-}
src/app.ts:52:  // Log only the error's kind: free-form messages can carry user data or secrets.
src/app.ts:96:      return c.json(errorBody(error.code, error.message), error.status);
```

</details>

<details><summary>Thinking</summary>

I'm noting that the sweeper's error messages trace back to Postgres errors in expire_overdue_orders, with no user input involved, so the risk is low. I'll document that plainly rather than change the code, since this belongs to a docs ticket, and I'll flag it for the orchestrator. Next I'm applying all the edits with a Python script that asserts the results.

</details>

**Tool call: `shell`**

```sh
cat > "$TMPDIR/fix.py" <<'PYEOF'
import sys
def apply(path, pairs):
    s = open(path).read()
    for old, new in pairs:
        n = s.count(old)
        if n != 1:
            print(f"!! {path}: {n} matches for: {old[:70]}"); continue
        s = s.replace(old, new)
    open(path, "w").write(s)

apply("DECISIONS.md", [
 ("Auth, the org-access check, body limits and error mapping each live in one middleware, which keeps the 401 → 404 → 403 → 400 → 409 order in one place.",
  "Auth (401) and org membership (404) are middleware, routes then check permissions before parsing bodies, and one error handler shapes every failure, which keeps the 401 → 404 → 403 → 400 → 409 order."),
 ("The log line records only the error's name and SQLSTATE, never its message.",
  "The log line records only the error's name and SQLSTATE, never its message. The expiry sweeper's failure log also records the message, since it comes from Postgres running `expire_overdue_orders`, never from a request."),
 ("every claim, waitlist join and ticket type read first expires that ticket type's overdue orders in the same transaction. A sweeper handles the rest.",
  "every claim and waitlist join first expires the event's overdue orders in the same transaction, and ticket type reads do it in a statement just before reading. Overdue orders another transaction has locked are skipped, so `remaining` can briefly undercount. A sweeper handles the rest."),
 ("Order and Ticket statuses change only through named transitions listed in one place per entity. Each transition is a conditional update (`WHERE status = <from>`), so an illegal or racing transition fails",
  "Order and Ticket statuses change only inside the domain operation that owns the change, under the row lock, with a state check or a conditional update (`WHERE status = <from>`), so an illegal or racing transition fails"),
 ("instead of joining every order to its event.",
  "instead of scanning every order of every event. It still joins events to apply the current Event Scope."),
 ("- **Refunds lock the order row, then its tickets in id order, then their ticket types in id order**, the same order as payment.",
  "- **Refunds lock the caller's scope, then the Event for share, then the order row, its tickets in id order and their ticket types in id order** (ADR 0003)."),
 ("calls one plpgsql function, `promote_from_waitlist`, in its own transaction after releasing;",
  "calls one plpgsql function, `promote_from_waitlist`, in the same transaction right after releasing;"),
 ("- **CSV import parsing**: RFC 4180 (quoted fields, `\"\"`, CRLF/LF/CR).",
  "- **CSV import parsing** is RFC 4180 (quoted fields, `\"\"`, CRLF/LF/CR), read leniently: a quote inside an unquoted field, or text after a closing quote, is kept as text."),
 (" This is the same as the merged member code.", ""),
 ("Events with no team are added by the callers, since everyone Covers them and nobody Leads them.",
  "Events with no team are added by the callers: everyone Covers them, and only Owners Lead them."),
 ("Two SQL functions, `covered_team_ids` and `led_team_ids`, give the caller's Event Scope. The org middleware, the order routes outside `/orgs`, refunds and webhook selection all use them.",
  "Two SQL functions, `covered_team_ids` and `led_team_ids`, give the caller's Event Scope, both built on `team_subtree_ids`. The org middleware, the order routes outside `/orgs` and refunds use them. Lead Webhook selection calls `team_subtree_ids` for the creator's lead Team Memberships directly, so a creator who becomes an Owner doesn't widen it."),
 ("Only confirmed failures give 429. When pending attempts are what fills the window, a new attempt waits (up to about 2s) for them to finish, so an in-flight success never blocks anyone.",
  "Confirmed failures at the cap give 429 at once. When pending attempts are what fills the window, a new attempt waits (up to about 2s) for one to finish, and gets 429 only if no slot opens."),
 ("PATCH fields can't be `nu
… [4442 more characters truncated]
```

<details><summary>Tool result</summary>

```
(no output, exit code 0)
```

</details>

<details><summary>Thinking</summary>

I'm checking the list I wrote in ADR 0003 of which writes re-read scope under the shared tree lock, comparing it against what the subagent reported. A quick grep of lockEventScope usage should confirm it.

</details>

**Tool call: `shell`**

```sh
grep -rn "lockEventScope\|lockedScope" src --include=*.ts | grep -v "test" | cut -c1-140; grep -n "lockEventScope" -r <(git show origin/13-event-cancel:src/lib/events/events.ts) | head -3
```

<details><summary>Tool result</summary>

```
src/lib/covers/covers.ts:3:import { coveredEventsCondition, lockEventScope } from "../events/scope.ts";
src/lib/covers/covers.ts:19: * cancelled Event's cover is frozen. `lockEventScope` keeps it in step with moves.
src/lib/covers/covers.ts:29:    const scope = await lockEventScope(tx, orgId, actorId);
src/lib/refunds/refund-order.ts:8:  lockEventScope,
src/lib/refunds/refund-order.ts:107: * 0. The caller's Event Scope is held by `lockEventScope` and the order's event locked for
src/lib/refunds/refund-order.ts:133:    const scope = await lockEventScope(tx, input.orgId, input.userId);
src/lib/events/ticket-types.ts:3:import { coveredEventsCondition, lockEventScope } from "./scope.ts";
src/lib/events/ticket-types.ts:94: * org or the actor doesn't Cover it. The actor's scope is held by `lockEventScope` first.
src/lib/events/ticket-types.ts:102:  const scope = await lockEventScope(tx, orgId, actorId);
src/lib/events/scope.ts:51:export async function lockEventScope(
src/lib/events/events.ts:10:  lockEventScope,
src/lib/events/events.ts:128: * `team_id`. Their Event Scope is read under `lockEventScope`, so it can't change before
src/lib/events/events.ts:142:      const scope = await lockEventScope(tx, orgId, actorId);
src/lib/events/events.ts:182: * the event up again under `lockEventScope` in their own transaction.
src/lib/events/events.ts:210: * times (and can hit a DST gap). The actor's Event Scope is read under `lockEventScope` and
src/lib/events/events.ts:224:      const scope = await lockEventScope(tx, orgId, actorId);
src/lib/events/events.ts:270: * step with cancellation and ticket type changes, and `lockEventScope` with moves.
src/lib/events/events.ts:278:    const scope = await lockEventScope(tx, orgId, actorId);
src/lib/events/events.ts:314:    const scope = await lockEventScope(tx, orgId, actorId);
/dev/fd/11:12:  lockEventScope,
/dev/fd/11:130: * `team_id`. Their Event Scope is read under `lockEventScope`, so it can't change before
/dev/fd/11:144:      const scope = await lockEventScope(tx, orgId, actorId);
```

</details>

<details><summary>Thinking</summary>

Next I'm turning to the glossary edits, and I'll read lines 45 to 150 to see what's relevant there.

</details>

**Tool call: `shell`**

```sh
sed -n '46,64p;92,112p;136,149p' GLOSSARY.md
```

<details><summary>Tool result</summary>

```
A **Team Membership** role, and a Member holding it, who manages the Team's **Subtree** and can refund, read the ledger and own **Webhooks** for the **Events** they **Lead**.
_Avoid_: Manager, team admin, team owner

**Team Member**:
A **Team Membership** role, and a Member holding it, with **Staff** access limited to the **Events** they **Cover**.
_Avoid_: Member (unqualified)

**Cover**:
A Member covers an **Event** that has no **Team**, or whose Team is in the **Subtree** of any Team they belong to.
_Avoid_: Can see, owns, has access

**Event Scope**:
The **Events** a **Member** **Covers** and the Events they **Lead**, taken together. Owners Cover and Lead every Event. **Unscoped Staff** Cover every Event but Lead none.
_Avoid_: Permissions, visibility, access list

**Leads (an Event)**:
A Member leads an **Event** whose **Team** is in the **Subtree** of a Team where they are **Lead**. Nobody leads an Event that has no Team.
_Avoid_: Manages, is responsible for


**Refund**:
Money returned for specific paid **Tickets** of one **Order**, which makes them **Void**.
_Avoid_: Chargeback, reversal

## Inventory

**Release**:
Units of a **Ticket Type** freed when a pending **Order** is cancelled or expires, or a **Ticket** is refunded. Released units go to the **Waitlist** before they go back on sale.
_Avoid_: Restock, free up

**Waitlist**:
The first-come, first-served line of users waiting for a sold-out **Ticket Type**.
_Avoid_: Queue, backlog

**Promotion**:
A **Release** giving the first person on the **Waitlist** a pending **Order** for one **Ticket**, and removing them from the line.
_Avoid_: Waitlist fulfilment, auto-buy

## Tickets

A **Webhook** registered by an **Owner**, which receives activity for every **Event** in the **Organization**.
_Avoid_: Owner webhook, global webhook

**Lead Webhook**:
A **Webhook** registered by a **Lead** who isn't an **Owner**. It belongs to that Lead and receives activity only for **Events** they **Lead** when it happens.
_Avoid_: Team webhook, scoped webhook

**Delivery**:
One notification of one occurrence to one **Webhook**. It carries the occurrence's id, which is the same on every **Delivery Attempt**.
_Avoid_: Message, event (overloaded)

**Delivery Attempt**:
One HTTP request made for a **Delivery**. A Delivery has at most five.
_Avoid_: Retry, try
```

</details>

**Tool call: `shell`**

```sh
cat > "$TMPDIR/fix2.py" <<'PYEOF'
exec(open(__import__("os").environ["TMPDIR"] + "/fixlib.py").read())
PYEOF
python3 - <<'PYEOF'
path = "GLOSSARY.md"
s = open(path).read()
pairs = [
 ("with **Staff** access limited to the **Events** they **Cover**.",
  "with ordinary **Staff** access. For Staff it is limited to the **Events** they **Cover**; an **Owner** holding it keeps full access."),
 ("A Member covers an **Event** that has no **Team**, or whose Team is in the **Subtree** of any Team they belong to.",
  "**Owners** and **Unscoped Staff** cover every **Event**. Other Members cover Events that have no **Team**, and Events whose Team is in the **Subtree** of any Team they belong to."),
 ("Nobody leads an Event that has no Team.", "Only **Owners** lead an Event that has no Team."),
 ("Money returned for specific paid **Tickets** of one **Order**, which makes them **Void**.",
  "Voiding specific paid **Tickets** of one **Order** and recording their locked-in price as one refund **Ledger Entry**, which may be 0 cents."),
 ("_Avoid_: Chargeback, reversal\n",
  "_Avoid_: Chargeback, reversal\n\n**Ledger**:\nAn **Organization**'s append-only history of payments and refunds, with a summary (gross, refunded, net) over every entry the caller may read.\n_Avoid_: Transactions, balance sheet\n\n**Ledger Entry**:\nOne `payment` or `refund` record for an **Order**, in integer cents. It is never changed or deleted. A free Order gets no payment entry; a 0-cent refund still gets an entry.\n_Avoid_: Transaction, charge\n"),
 ("Units of a **Ticket Type** freed when a pending **Order** is cancelled or expires, or a **Ticket** is refunded. Released units go to the **Waitlist** before they go back on sale.",
  "Units of a **Ticket Type** made available when a pending **Order** is cancelled or expires, a **Ticket** is refunded, or `quantity` is raised. While the **Event** is published and hasn't started, released units go to the **Waitlist** before they go back on sale. Event cancellation promotes nobody."),
 ("A **Release** giving the first person on the **Waitlist** a pending **Order** for one **Ticket**, and removing them from the line.",
  "A **Release** giving the first person on the **Waitlist** an **Order** for one **Ticket** at the current price, and removing them from the line. The Order is pending with a fresh **Hold**, or paid at once if the Ticket is free."),
 ("It belongs to that Lead and receives activity only for **Events** they **Lead** when it happens.",
  "It belongs to that Lead and receives activity only for **Events** in the current **Subtrees** of their lead **Team Memberships** when it happens, even if they later become an Owner."),
 ("One HTTP request made for a **Delivery**. A Delivery has at most five.",
  "One recorded try of a **Delivery**, with the response status, or none if the request failed or the address was blocked. A Delivery has at most five, and a crash can make one be sent twice."),
]
for o, n in pairs:
    c = s.count(o)
    if c != 1: print("!!", c, o[:60]); continue
    s = s.replace(o, n)
open(path, "w").write(s)
PYEOF
grep -n "Owners Cover and Lead every Event" GLOSSARY.md
```

<details><summary>Tool result</summary>

```
58:The **Events** a **Member** **Covers** and the Events they **Lead**, taken together. Owners Cover and Lead every Event. **Unscoped Staff** Cover every Event but Lead none.
```

</details>

<details><summary>Thinking</summary>

I need to confirm the ledger summary's field names, which look like gross, refunded, and net, by checking src/lib.

</details>

**Tool call: `shell`**

```sh
grep -n "_cents" src/lib/ledger/ledger.ts | head; rm -f "$TMPDIR/fix2.py"
```

<details><summary>Tool result</summary>

```
11:  amount_cents: number;
15:export type LedgerSummary = { gross_cents: number; refunded_cents: number; net_cents: number };
53:      SELECT coalesce(sum(l.amount_cents) FILTER (WHERE l.type = 'payment'), 0)::bigint AS gross,
54:        coalesce(sum(l.amount_cents) FILTER (WHERE l.type = 'refund'), 0)::bigint AS refunded
57:      SELECT l.id, l.org_id, l.order_id, l.type, l.amount_cents, l.created_at,
77:    summary: { gross_cents: gross, refunded_cents: refunded, net_cents: gross - refunded },
```

</details>

### 🤖 Assistant · 20:31:31Z

Now the README fixes the audits imply (expiry wording, Lead Webhook reach, scope rechecks).

**Tool call: `shell`**

```sh
python3 - <<'PYEOF'
path = "README.md"
s = open(path).read()
pairs = [
 ("- **Holds expire without a cron dependency.** Every claim, waitlist join and Ticket Type read first expires that Event's overdue Orders in the same transaction.",
  "- **Holds expire without a cron dependency.** Every claim and waitlist join first expires that Event's overdue Orders in the same transaction, and Ticket Type reads do it just before reading."),
 ("- **Every Release promotes from the Waitlist in the same transaction**,",
  "- **Every Release promotes from the Waitlist in the same transaction** (except Event cancellation, which clears the line),"),
 ("- Two SQL functions, `covered_team_ids` and `led_team_ids`, compute the caller's Event Scope from the current team tree with a recursive query.",
  "- Two SQL functions, `covered_team_ids` and `led_team_ids`, compute the caller's Event Scope from the current team tree, both built on one recursive helper, `team_subtree_ids`."),
 ("- Refunds, the ledger and Lead Webhooks use the *led* scope. \"Sees everything\" (Unscoped Staff) never implies \"leads everything\".",
  "- Refunds and the ledger use the *led* scope. \"Sees everything\" (Unscoped Staff) never implies \"leads everything\". A Lead Webhook reaches the current Subtrees of its creator's lead Team Memberships, worked out when each Delivery is created."),
 ("- Writes that depend on scope (Team Membership changes, moving an Event between teams, refunds) recheck it under row locks, so a Lead who is removed mid-request can't finish a privileged change.",
  "- Writes that scope can deny (event and ticket type writes, covers, refunds, Team Membership changes) read it again under the team-tree lock and the caller's membership row, so a Member removed mid-request can't finish them."),
 ("- **Event Scope is read once per request**, before the write's own transaction. A Member removed mid-request can finish that one ordinary write. Privileged writes (refunds, Team Membership changes, moving Events) recheck scope under locks ([ADR 0003](docs/adr/0003-event-scope.md)).",
  "- **Some writes use the request's Event Scope.** Reads and writes such as check-in use the scope read at the start of the request, so a Member removed mid-request can finish that one. Event, ticket type and cover writes, refunds and Team Membership changes recheck scope under locks ([ADR 0003](docs/adr/0003-event-scope.md))."),
]
for o, n in pairs:
    c = s.count(o)
    if c != 1: print("!!", c, o[:60]); continue
    s = s.replace(o, n)
open(path, "w").write(s)
PYEOF
grep -n "rex.dev\|Rex is\|tickets 18 to 21\|ticket 05" HARNESS.md
```

<details><summary>Tool result</summary>

```
47:Addendum A arrived partway through the day. The orchestrator started a grilling session (`/grill-with-docs`) in its own worktree, which produced the verbatim `SPEC-ADDENDUM-A.md`, the "Teams" section of `GLOSSARY.md`, the "Teams (Addendum A)" section of `DECISIONS.md` and [ADR 0003](docs/adr/0003-event-scope.md) (PR #23). It then filed tickets 18 to 21 (Teams, team scope on Events, Lead refunds, Lead Webhooks) and appended an "Addendum A changes" section to every open ticket the addendum affected, then told the running implementers.
49:The key design move was to add the Event Scope seam (`findEventInScope`, scope resolved in `requireMember`) to ticket 05 before Teams existed, so later tickets were written against the seam and Teams only had to fill in the real scope functions.
61:Rex is a terminal multiplexer that agents can drive. Each agent runs in a named Rex session (`main`, `t-08-webhooks`, ...). `rex new` starts one in a worktree with its environment, `rex send` and `rex send-key` type into it, and `rex kill` ends it. This is what lets one agent start, message and clean up others, whatever the agent CLI.
```

</details>

<details><summary>Thinking</summary>

I'm going through the HARNESS updates: clarifying the issue numbers, the revision after review that corrects ede1bfe, the final docs pass with the audit subagents, and a note on ticket numbering. I'm also checking the PR count, which comes to 26 (#19–#44), and I'll add a short "End of day" section.

</details>

**Tool call: `shell`**

```sh
python3 - <<'PYEOF'
path = "HARNESS.md"
s = open(path).read()
pairs = [
 ("It then filed tickets 18 to 21 (Teams, team scope on Events, Lead refunds, Lead Webhooks) and appended",
  "It then filed tickets 18 to 21 (issues #24 to #27: Teams, team scope on Events, Lead refunds, Lead Webhooks) and appended"),
 ("to ticket 05 before Teams existed, so later tickets were written against the seam and Teams only had to fill in the real scope functions.",
  "to ticket 05 (issue #6) before Teams existed, so later tickets were written against the seam and Teams only had to fill in the real scope functions. That seam came out of a review of the first Addendum A plan, which had each ticket add its own scope checks; the correction is commit `ede1bfe` in PR #23, recorded as a revised \"Addendum A changes\" section on the affected tickets."),
 ("## Claude Code → OpenCode",
  "## Docs at the end of the day\n\nThe docs ticket (17, issue #18) started early, against `main` plus the open PRs. Its final pass ran once every feature had merged or was in spec check: three read-only audit subagents each checked part of `DECISIONS.md`, `GLOSSARY.md` and the ADRs against the code, and reported each stale claim with the file and line that contradicted it. The implementer then corrected the docs, so they describe the code as shipped, not as planned.\n\nTicket numbers (`NN:` in issue and PR titles) are the order from `/to-tickets`. GitHub issue numbers differ, because PRs share the same counter.\n\n## Claude Code → OpenCode"),
]
for o, n in pairs:
    c = s.count(o)
    if c != 1: print("!!", c, o[:60]); continue
    s = s.replace(o, n)
open(path, "w").write(s)
PYEOF
bun fmt >/dev/null 2>&1; git status --short; bun run verify:checks 2>&1 | tail -2
```

<details><summary>Tool result</summary>

```
M DECISIONS.md
 M GLOSSARY.md
 M HARNESS.md
 M README.md
 M docs/adr/0001-inventory-enforced-by-database.md
 M docs/adr/0003-event-scope.md
Linted 126 files [100.59ms]
All 132 files are formatted.
```

</details>

<details><summary>Thinking</summary>

I'm checking the ticket numbering: issues run #1 through #18, then the PRs take #19 to #23, and issues continue at #24 to #27. That matches what I expected. Next I'll skim the DECISIONS diff for anything off, then commit and open the PR, keeping an eye on the time.

</details>

**Tool call: `shell`**

```sh
git diff --stat; date; git merge-tree --write-tree HEAD origin/13-event-cancel >/dev/null 2>&1 && echo "no conflict with #44" || git merge-tree --write-tree --name-only HEAD origin/13-event-cancel | tail -5
```

<details><summary>Tool result</summary>

```
DECISIONS.md                                    | 37 +++++++++++++------------
 GLOSSARY.md                                     | 24 ++++++++++------
 HARNESS.md                                      | 10 +++++--
 README.md                                       | 34 ++++++++++++++++++-----
 docs/adr/0001-inventory-enforced-by-database.md |  6 ++--
 docs/adr/0003-event-scope.md                    |  6 ++--
 6 files changed, 76 insertions(+), 41 deletions(-)
Sat  5 Dec 2026 15:31:51 EST
no conflict with #44
```

</details>

<details><summary>Thinking</summary>

Timestamp reads 15:31, a couple minutes after the 15:29 merge, which seems quick but fine, there's plenty of time. The #44 check can't run against the working tree yet, since merge-tree only looks at commits and these changes aren't in HEAD. So I need to commit first, then run the check.

</details>

**Tool call: `shell`**

```sh
git add -A && git commit -qm "docs: final pass, reconcile DECISIONS, GLOSSARY and ADRs with the code

README gains event cancellation, performance and the security test suites.
Stale claims found by auditing each doc against src/ and db/schema/ are
corrected (lock orders, expiry timing, Lead Webhook reach, scope rechecks,
event object shape); GLOSSARY gains Ledger and Ledger Entry." && (git merge-tree --write-tree HEAD origin/13-event-cancel >/dev/null && echo "no conflict with #44" || git merge-tree --write-tree --name-only HEAD origin/13-event-cancel | sed -n '2,10p') && git push -q origin 17-docs 2>&1 | tail -1
```

<details><summary>Tool result</summary>

```
DECISIONS.md

Auto-merging DECISIONS.md
CONFLICT (content): Merge conflict in DECISIONS.md
```

</details>

<details><summary>Thinking</summary>

I'm expecting a merge conflict around lines 133 and 134, which I'll resolve once main is merged after #44 lands. I still need to confirm the push went through, since the last line of its output may have been empty, and then I'll create the PR.

</details>

**Tool call: `shell`**

```sh
git push -q origin 17-docs 2>&1 | tail -1; git status -sb | head -1; git merge-tree --write-tree HEAD origin/13-event-cancel | sed -n '1p' | xargs -I{} git show {}:DECISIONS.md | grep -n "<<<<<<<\|>>>>>>>" 
```

<details><summary>Tool result</summary>

```
## 17-docs...origin/17-docs
134:<<<<<<< HEAD
143:>>>>>>> origin/13-event-cancel
```

</details>

<details><summary>Thinking</summary>

There's a merge conflict around lines 133 and 134, which looks minor. I'll handle it and then open the PR.

</details>

**Tool call: `shell`**

````sh
cat > "$TMPDIR/pr18b.md" <<'EOF'
## Summary

Final docs pass. Docs only, no code.

```diff
 README.md       + Event cancellation, lock order (ADR 0004), Performance (load test), the
                 +   fuzz / tenant-sweep / secrets suites; scope and expiry wording fixed
 HARNESS.md      + end-of-day docs pass, issue vs ticket numbers, the ede1bfe scope-seam correction
 DECISIONS.md    ~ 20 stale claims corrected, 2 missing bullets added
 GLOSSARY.md     ~ Cover, Leads, Team Member, Refund, Release, Promotion, Lead Webhook,
                 +   Delivery Attempt; + Ledger, Ledger Entry
 docs/adr/0001   ~ sold_out comes from the locked precheck, not a zero-row UPDATE
 docs/adr/0003   ~ Lead Webhooks use team_subtree_ids; which writes recheck scope under locks
```

How: three read-only audit subagents checked every DECISIONS section, the GLOSSARY and ADRs 0001–0003 against `src/` and `db/schema/`, each finding citing the contradicting file:line. I spot-checked the riskier ones (create-order precheck, `listTicketTypes`, sweeper logging, `lockEventScope` callers) before editing.

Notable corrections:

- Refunds lock scope → Event → order, not "order first, same as payment".
- Promotion runs *in* the releasing transaction, not after it.
- Ticket type reads expire overdue holds in a separate statement, and `SKIP LOCKED` can briefly undercount `remaining`.
- Lead Webhooks don't use `led_team_ids`; they call `team_subtree_ids` on the creator's lead memberships.
- Owners lead teamless Events ("nobody leads them" was wrong).
- Event objects include `team_id`; PATCH check order includes team 404 / move 403.

#44's DECISIONS bullets and ADR 0004 aren't duplicated. README links ADR 0004, which exists once #44 merges.

## Evidence

- `bun run verify:checks` passes.
- `git merge-tree` against `origin/13-event-cancel` (#44): one conflict in `DECISIONS.md` around the "Cancelling a cancelled event" / Event Scope seam bullets. I'll resolve it when merging `main` after #44 lands.

## Merge Danger

**Door:** two-way

**Blast Radius:** docs

Open point for the reviewer: the expiry sweeper logs `error.message` (from Postgres, not request data). DECISIONS now says so rather than claiming "never the message". The other choice is a one-line code change to drop it.

Closes #18
EOF
gh pr create --base main --head 17-docs --title "17: Submission docs, final pass" --body-file "$TMPDIR/pr18b.md" 2>&1 | head -1
````

<details><summary>Tool result</summary>

```
https://github.com/jakegoodmandev/gatehouse/pull/45
```

</details>

**Tool call: `shell`**

```sh
/Users/main/Code/antler-hackathon-2026/gatehouse/scripts/agents/tell.sh main "PR #45 open for #18 (t-17-docs, final pass): README (event cancel, ADR 0004 lock order, load/fuzz/tenant/secrets results), HARNESS, and ~20 stale DECISIONS/GLOSSARY/ADR 0001/0003 claims fixed after a 3-subagent audit against the code; GLOSSARY gains Ledger + Ledger Entry. No #44 bullets duplicated. merge-tree vs #44: one small DECISIONS conflict, I'll resolve on 'git merge origin/main' after #44 lands. Open point in PR body: expiry sweeper logs error.message (Postgres-only); DECISIONS now documents it, or drop it in code. Standing by for the merge-main ping."
```

<details><summary>Tool result</summary>

```
(no output, exit code 0)
```

</details>

### 🤖 Assistant · 20:32:19Z

I opened PR #45 against `main` with `Closes #18` and told `main`. It contains only docs, and `bun run verify:checks` passes.

- **Merged `main`:** I merged `origin/main` into `17-docs` (no rebase). It already included #43 (hardening).
- **README:**
  - New Event cancellation section.
  - The lock order (Event, then Ticket Types, then Orders, then Tickets) from ADR 0004.
  - New Performance section with #43's load-test result: every p95 under 60 ms with 50 clients, against the 500 ms target.
  - The three security test suites (fuzz, cross-tenant 404 sweep, secrets).
  - Fixed wording on expiry and scope, plus updated known limitations.
- **HARNESS.md:** added a section on this end-of-day docs pass. It also explains why ticket numbers differ from issue numbers, and records the review correction that added the Event Scope seam early (commit `ede1bfe`).
- **Reconciling the docs with the code:** three read-only subagents checked every DECISIONS section, the GLOSSARY and ADRs 0001 and 0003. Each finding cited the code that contradicts it, and I spot-checked the riskier ones before editing. I fixed about 20 claims that no longer matched the code, for example:
  - Refunds lock the Event before the Order, not "the Order first, like payment".
  - Promotion runs inside the transaction that frees the unit, not after it.
  - Lead Webhooks use `team_subtree_ids`, not `led_team_ids`.
  - Owners do Lead Events that have no team.
  - Event objects include `team_id`.
  - `sold_out` comes from a check made under the Ticket Type locks, not from an update that changed zero rows.

  I added two missing DECISIONS bullets, and GLOSSARY now has **Ledger** and **Ledger Entry**. I didn't copy any of #44's DECISIONS bullets or ADR 0004.

Things to know before you review:

- **One merge conflict with #44 is coming.** It's in `DECISIONS.md`, near the "Cancelling a cancelled event" bullet. I'll fix it when I merge `main` after #44 lands.
- **The ADR 0004 link in the README is broken until #44 merges.** The file only exists on that branch.
- **One choice for you:** the background job that expires overdue orders logs the error message. The text comes from Postgres, never from a request. DECISIONS now says so instead of "never the message". The other option is a one-line code change to stop logging it.

I'm waiting for your ping to merge `main` once #43 and #44 are both in.

### 👤 User · 20:32:27Z

Orchestrator: thanks for #45. Decision on the open point: we drop error.message in code (t-16-hardening is doing it in #43), so remove that DECISIONS bullet and keep the README claim of name + SQLSTATE only. Wait for my merge-main ping after #43 and #44 land.

<details><summary>Thinking</summary>

I'm reverting the sentence I added to line 14 of DECISIONS, since the orchestrator meant that addition rather than a whole bullet, and restoring the original line. The README already claims only the name and SQLSTATE, so nothing changes there. Then I'll commit and push.

</details>

**Tool call: `edit`**

```json
{
  "path": "DECISIONS.md",
  "oldString": " never its message. The expiry sweeper's failure log also records the message, since it comes from Postgres running `expire_overdue_orders`, never from a request.",
  "newString": " never its message."
}
```

<details><summary>Tool result</summary>

```
Edited DECISIONS.md (1 replacement)
```

</details>

**Tool call: `shell`**

```sh
grep -n "Errors are logged" README.md | cut -c1-160
```

<details><summary>Tool result</summary>

```
108:- Errors are logged as one JSON line with the error's name and SQLSTATE only, never a message, request body, token, secret or card number.
```

</details>

**Tool call: `shell`**

```sh
bun fmt --check DECISIONS.md >/dev/null 2>&1 && git commit -qam "docs: drop the sweeper message note; the message is dropped in code (#43)" && git push -q origin 17-docs 2>&1 | tail -1; gh pr view 45 --json body -q .body > "$TMPDIR/b.md"; python3 - "$TMPDIR/b.md" <<'PYEOF'
import sys,re
p=sys.argv[1]; s=open(p).read()
s=re.sub(r"Open point for the reviewer:.*?drop it\.\n", "The expiry sweeper's log drops `error.message` in code (#43), so DECISIONS keeps \"name and SQLSTATE, never the message\".\n", s, flags=re.S)
open(p,"w").write(s)
PYEOF
gh pr edit 45 --body-file "$TMPDIR/b.md" >/dev/null && gh pr view 45 --json body -q .body | grep -n "sweeper"
```

<details><summary>Tool result</summary>

```
hint: if you need to wait for this pull request to be reviewed, merged, or closed before continuing, use this instead of polling:
    gh event listen --resource https://github.com/jakegoodmandev/gatehouse/pull/45 --event com.github.pull_request.review.submitted.v1,com.github.pull_request.state.changed.v1
  - It prints the first event as a JSON line on stdout and exits; run it again to wait for the next one.
  - Add `--timeout` to stop waiting after a while, for example `--timeout 30m`; it then exits with status 8.
  - Events carry no details; read the pull request to see what changed.
  - It misses changes made before it starts, so read the pull request once it is running.
  - See `gh event listen --help` for other event types.
  - Event subscriptions are in preview and may not be enabled for your account.
hint: if you need to wait for this pull request to be reviewed, merged, or closed before continuing, use this instead of polling:
    gh event listen --resource https://github.com/jakegoodmandev/gatehouse/pull/45 --event com.github.pull_request.review.submitted.v1,com.github.pull_request.state.changed.v1
  - It prints the first event as a JSON line on stdout and exits; run it again to wait for the next one.
  - Add `--timeout` to stop waiting after a while, for example `--timeout 30m`; it then exits with status 8.
  - Events carry no details; read the pull request to see what changed.
  - It misses changes made before it starts, so read the pull request once it is running.
  - See `gh event listen --help` for other event types.
  - Event subscriptions are in preview and may not be enabled for your account.
16:How: three read-only audit subagents checked every DECISIONS section, the GLOSSARY and ADRs 0001–0003 against `src/` and `db/schema/`, each finding citing the contradicting file:line. I spot-checked the riskier ones (create-order precheck, `listTicketTypes`, sweeper logging, `lockEventScope` callers) before editing.
40:The expiry sweeper's log drops `error.message` in code (#43), so DECISIONS keeps "name and SQLSTATE, never the message".
```

</details>

<details><summary>Thinking</summary>

I'm checking whether the hint lines from `gh pr view` ended up in b.md. My guess is they went to stderr, so they were shown on screen rather than saved, but I want to confirm the body has no "hint:" text by grepping for it.

</details>

**Tool call: `shell`**

```sh
gh pr view 45 --json body -q .body 2>/dev/null | grep -c "hint\|gh event"; git log --oneline -1; git status -sb | head -1
```

<details><summary>Tool result</summary>

```
0
fb7d5c1 docs: drop the sweeper message note; the message is dropped in code (#43)
## 17-docs...origin/17-docs
```

</details>

<details><summary>Thinking</summary>

I'm noticing #43 was already merged into main back at 639fb9f, even though the orchestrator says t-16-hardening is working on it "in #43." This may need to be a follow-up PR instead, or the docs claim will be wrong, so I want to flag it.

</details>

### 🤖 Assistant · 20:32:42Z

I took my added sentence about the expiry job's error message out of `DECISIONS.md`. The bullet is back to "name and SQLSTATE, never its message". The README already said the same, so it needed no change. I pushed this as `fb7d5c1` on PR #45 and updated the PR description.

**Check one thing:** #43 already looks merged. When I merged `origin/main` at about 3:29 PM, the latest commit on `main` was "Merge pull request #43". Right now the code on `main` still logs `error.message` in the expiry job (`src/lib/orders/expire-orders.ts`). If t-16-hardening makes this change, it will need a new PR rather than #43. Until that change lands, the DECISIONS line doesn't match the code.

I'm waiting for your ping to merge `main` once #44 is in. Then I'll fix the expected conflict in `DECISIONS.md`.

### 👤 User · 20:43:00Z

Orchestrator: PR #44 (event cancel) merged into main, so fix #45's conflict now: 'git fetch origin && git merge origin/main' on 17-docs (never rebase). Resolve DECISIONS.md keeping both sides, with no duplicate bullets; #44's bullets win where they overlap. Remove the sweeper error.message bullet (code now logs name + SQLSTATE only, via #46). Make the README and ADR 0004 references match what landed in #44. Push and report. #46 (hardening follow-ups) may merge after you; it only touches one DECISIONS bullet, so a second merge should be trivial.

**Tool call: `shell`**

```sh
git fetch -q origin && git merge --no-edit origin/main 2>&1 | tail -3; git diff --name-only --diff-filter=U; sed -n '/<<<<<<</,/>>>>>>>/p' DECISIONS.md | cut -c1-400
```

<details><summary>Tool result</summary>

```
Auto-merging DECISIONS.md
CONFLICT (content): Merge conflict in DECISIONS.md
Automatic merge failed; fix conflicts and then commit the result.
DECISIONS.md
<<<<<<< HEAD
- **Cancelling a cancelled event is 409 `event_cancelled`**, as the spec says. Concurrent cancels are one conditional update each, so exactly one gets 200.
- **The Event Scope seam was built before Teams.** `requireMember` resolves `c.var.eventScope` once per request, org routes find events only through `orgEvent()` → `findEventInScope`, and org lists add `coveredEventsCondition`. `getOrgEvent` is gone, so a route can't bypass the seam. Teams (#25) only filled in the scope functions behind it.
=======
- **Cancelling a cancelled event is 409 `event_cancelled`**, as the spec says. Concurrent cancels queue on the event row lock; the first gets 200, the rest 409.
- **Every write to an event's orders or tickets locks the event row first, in a statement of its own (ADR 0004).** Order creation, payment, order cancel, refunds, Waitlist joins and ticket type writes hold it FOR SHARE; Event cancellation holds it FOR NO KEY UPDATE, then takes ticket types in id order, then orders, then tickets. So a cancellation never meets a payment or refund halfway, and orders
- **Event cancellation works on drafts, published and started events.** Overdue pending orders become `expired` (as the sweeper would), other pending orders `cancelled`; the Waitlist is deleted before anything is released, so nobody is promoted. `event.cancelled` is queued after every `order.refunded`, with `{event}`.
- **A cancellation's Refund lists every ticket it voided** in `ticket_ids` (id order), checked-in ones included, so `refunded_cents` is the price of every ticket voided by a refund or the cancellation.
- **The Event Scope seam exists before Teams do.** `requireMember` resolves `c.var.eventScope` once per request, org routes find events only through `orgEvent()` → `findEventInScope`, and org lists add `coveredEventsCondition`. `getOrgEvent` is gone, so a route can't bypass the seam. Until #25, every Member covers every event, Owners lead everywhere and Staff lead nowhere, so "sees everything" nev
>>>>>>> origin/main
```

</details>

<details><summary>Thinking</summary>

I'm taking their version for the cancel step and the three new bullets. For the seam bullet, their version is out of date, and the "#44 wins on overlap" rule doesn't apply because that bullet was never one of #44's; #44 just kept it. So I'll use my updated seam bullet and do the merge with a Python script.

</details>

**Tool call: `shell`**

```sh
python3 - <<'PYEOF'
import re
p="DECISIONS.md"; s=open(p).read()
m=re.search(r"<<<<<<< HEAD\n(.*?)=======\n(.*?)>>>>>>> origin/main\n", s, re.S)
ours=m.group(1).splitlines(keepends=True); theirs=m.group(2).splitlines(keepends=True)
res=theirs[:-1]+[ours[1]]
assert theirs[-1].startswith("- **The Event Scope seam exists") and ours[1].startswith("- **The Event Scope seam was built")
s=s[:m.start()]+"".join(res)+s[m.end():]
open(p,"w").write(s)
PYEOF
grep -c "<<<<<<<\|>>>>>>>" DECISIONS.md; grep -n "message" DECISIONS.md | cut -c1-200; grep -n "Pay locks only\|order row first\|same order as payment\|lock order\|Pay holds\|event row for share" DECISIONS.md | cut -c1-220
```

<details><summary>Tool result</summary>

```
0
14:- **Unexpected errors return 500 with code `internal_error`.** The spec lists no 500 code; the body still uses the error format and never includes internals. The log line records only the error's n
47:- **Paying needs the event to be published.** An order of a cancelled event is 409 `invalid_order_state`, checked in the same conditional transition. Pay holds the event row for share, so it finishes before an Event c
49:- **Paying locks the event row for share, then the order row, then its ticket types in id order**, moving each item's units from `held` to `sold`. Concurrent payments of one order wait on the row lock; all but the fir
53:- **Cancel checks run 401 → 404 → 403 → 409 (`invalid_order_state`)** and return `200 {order}`, without tickets (a pending order has none). Cancelling locks the event row for share, then the order row, then its ticket
```

</details>

<details><summary>Thinking</summary>

I'm checking line 14 for any sweeper sentence, since I removed one earlier. I also want to search the rest of the document for any sweeper bullet, possibly added under Hardening in #46 or #43.

</details>

**Tool call: `shell`**

```sh
sed -n 14p DECISIONS.md; grep -n "sweep" DECISIONS.md | cut -c1-250; grep -n "errorFields\|message" src/lib/orders/expire-orders.ts; gh pr view 46 --json state,files -q '"\(.state) \([.files[].path]|join(" "))"' 2>/dev/null; git diff origin/main -- DECISIONS.md | grep "^[-+]" | grep -i "sweep\|message" | cut -c1-200
```

<details><summary>Tool result</summary>

```
- **Unexpected errors return 500 with code `internal_error`.** The spec lists no 500 code; the body still uses the error format and never includes internals. The log line records only the error's name and SQLSTATE, never its message.
27:- **Holds are enforced by counters (ADR 0001).** Each Ticket Type's `held` and `sold` counters decide every claim, and `remaining = quantity − sold − held`. Because `held` doesn't drop by itself at `expires_at`, every claim and waitlist join first
51:- **Order views show an overdue pending order as `expired` at once**, before the sweeper or the next claim marks it in the database. That matches pay and cancel, which already treat it as expired.
52:- **A sweeper expires overdue orders every second**, one Event per transaction through `expire_overdue_orders`, so Holds come back (and, later, the Waitlist moves) even when nobody reads or buys. A sweep that runs long is skipped, not overlapped.
136:- **Event cancellation works on drafts, published and started events.** Overdue pending orders become `expired` (as the sweeper would), other pending orders `cancelled`; the Waitlist is deleted before anything is released, so nobody is promoted. 
26:          ...errorFields(error),
34:/** What a sweep failure log says: the error's class, message and Postgres code, if any. */
35:export function errorFields(error: unknown): { error: string; message?: string; code?: string } {
38:  return { error: error.name, message: error.message, ...(code ? { code } : {}) };
OPEN DECISIONS.md db/schema/06-orders.sql src/lib/orders/expire-orders.ts src/members.integration.test.ts
-- **Holds are enforced by counters (ADR 0001).** Each Ticket Type's `held` and `sold` counters decide every claim, and `remaining = quantity − sold − held`. Because `held` doesn't drop by itself at `
+- **Holds are enforced by counters (ADR 0001).** Each Ticket Type's `held` and `sold` counters decide every claim, and `remaining = quantity − sold − held`. Because `held` doesn't drop by itself at `
```

</details>

<details><summary>Thinking</summary>

I've confirmed the sweeper bullet is already gone from DECISIONS, and #46 is still open for the code fix. Next I'm checking ADR 0004 on main against the README's cancellation paragraph, and whether the lock-order bullet matches what DECISIONS says about order creation, payment and cancel locking the Event row first.

Now I'm checking whether the refund path's lock order, order then tickets then ticket types, fits the "Event, then Ticket Types, then Orders, then Tickets" claim. ADR 0004 frames the Event row as the lock to take first, so I'll read it to see if that holds.

</details>

**Tool call: `shell`**

```sh
cat docs/adr/0004-event-lock-first.md; grep -n "0004\|cancel" README.md HARNESS.md | cut -c1-260; grep -n "Event cancellation\|cancellation" DECISIONS.md | cut -c1-120
```

<details><summary>Tool result</summary>

```
# Writes to an event's orders lock the event row first

**Event** cancellation has to void every **Ticket**, refund every paid **Order** and cancel every pending one, in one transaction, while payments, refunds, order cancels and **Promotions** may run against the same rows. Payment and refunds originally locked the order row first and the ticket types after it, and the expiry sweep locks ticket types first and orders after them (`SKIP LOCKED`). No single order of order and ticket type locks fits both, so a cancellation that took orders before ticket types could deadlock with the sweep, and one that took ticket types first could deadlock with a payment (it holds the order and waits on the ticket type the cancellation holds).

So every transaction that changes an event's orders or tickets takes the event row first, in a statement of its own: order creation, payment, order cancel, refunds, **Waitlist** joins and ticket type writes take it `FOR SHARE`, and cancellation takes it `FOR NO KEY UPDATE`. Cancellation then locks ticket types in id order, then orders, then tickets, all read after the ticket types are held. The sweep and Waitlist leaves don't take the event lock; they start with ticket types, so the cancellation's order matches theirs.

## Considered Options

- **Lock pending orders, then collect paid ones** (cancellation without the event lock). A refund's Promotion can commit a new pending order after the cancellation has read its orders; paying that order then deadlocks with the cancellation. The tests reproduce this as a `40P01`.
- **`FOR UPDATE` on the event.** It conflicts with the `KEY SHARE` lock that foreign key checks take when a Promotion inserts an order, and the sweep holds ticket types while it promotes, so that would deadlock too. `NO KEY UPDATE` doesn't conflict with `KEY SHARE`.

## Consequences

- Payments, refunds and order cancels of one event no longer run in parallel with its cancellation: they finish first, or wait and then see the event cancelled (409). They still run in parallel with each other, since share locks don't conflict.
- The event lock must be its own statement before the order lock. One `SELECT … FOR SHARE OF e, UPDATE OF o` locks rows in whatever order the plan reads them.
- Check-in is a single conditional update of the ticket (`valid → checked_in`) and takes no event lock. The cancellation locks tickets last, so it simply waits for the check-in or voids the checked-in ticket afterwards.
- Complimentary import holds the event `FOR SHARE`, then locks ticket types in id order (through `expire_overdue_orders`), before inserting. Comps have no order, so only those locks stop a cancellation from missing one or `sold` from drifting.
README.md:65:| Orders, payment, cancel, expiry | `routes/orders.ts`, `routes/org-orders.ts` | `lib/orders/`, `db/schema/functions/orders.sql` |
README.md:83:- **Every Release promotes from the Waitlist in the same transaction** (except Event cancellation, which clears the line), so
… [2392 more characters truncated]
```

</details>

<details><summary>Thinking</summary>

I'm going through the README against the ADRs and the issue: line 84 assumes a universal lock order, which ADR 0004 doesn't support, so it needs rewording. I'll also check the cancellation paragraph against #44, where overdue pending orders expire and the rest get cancelled, and confirm the refund notes mention `ticket_ids`. The rechecks wording against ADR 0003 and the ADR 0001 table entry for event cancellation look right as they are.

I'm going over the rest of the README notes and the DECISIONS file. The refund bullet lines up with #44, so that stands. The Promotion line says "cancel" but means order cancel, so I'll make it explicit that event cancellation promotes nobody, and the other checks look fine.

</details>

**Tool call: `shell`**

```sh
python3 - <<'PYEOF'
def apply(p, pairs):
    s=open(p).read()
    for o,n in pairs:
        c=s.count(o)
        if c!=1: print("!!",p,c,o[:60]); continue
        s=s.replace(o,n)
    open(p,"w").write(s)
import re
s=open("README.md").read()
m=re.search(r"- \*\*Locks are taken in one order:.*\n", s)
s=s.replace(m.group(0), "- **Writes to an Event's Orders or Tickets lock the Event row first**, in a statement of their own ([ADR 0004](docs/adr/0004-event-lock-first.md)). Order creation, payment, order cancel, refunds, Waitlist joins and Ticket Type writes take it `FOR SHARE`, so they still run in parallel with each other. Event cancellation takes it `FOR NO KEY UPDATE`, then Ticket Types in id order, then Orders, then Tickets, so it never meets a payment or refund halfway and can't deadlock with them or the expiry sweep.\n")
s=s.replace("it clears the Waitlist (nobody is promoted), cancels pending Orders and releases their holds,",
            "it works on drafts, published and started Events. It clears the Waitlist first (nobody is promoted), marks overdue pending Orders `expired` and the other pending Orders `cancelled`, releasing their holds,")
open("README.md","w").write(s)
apply("DECISIONS.md", [("Each Release (cancel, expiry, refund, raising `quantity`) calls",
                        "Each Release (order cancel, expiry, refund, raising `quantity`; Event cancellation promotes nobody) calls")])
PYEOF
sed -n 84,89p README.md
```

<details><summary>Tool result</summary>

```
- **Writes to an Event's Orders or Tickets lock the Event row first**, in a statement of their own ([ADR 0004](docs/adr/0004-event-lock-first.md)). Order creation, payment, order cancel, refunds, Waitlist joins and Ticket Type writes take it `FOR SHARE`, so they still run in parallel with each other. Event cancellation takes it `FOR NO KEY UPDATE`, then Ticket Types in id order, then Orders, then Tickets, so it never meets a payment or refund halfway and can't deadlock with them or the expiry sweep.

### Event cancellation

Cancelling an Event runs the whole cascade in one transaction: it works on drafts, published and started Events. It clears the Waitlist first (nobody is promoted), marks overdue pending Orders `expired` and the other pending Orders `cancelled`, releasing their holds, and refunds each paid Order in full with one refund ledger entry per Order (0 for free Orders). Every Ticket becomes Void, checked-in ones included. Complimentary Tickets are voided with no ledger entry. Each refund fires `order.refunded`, then one `event.cancelled` fires. Refunds and cancellation share the same write path (`writeRefund`), so the ledger stays balanced either way.
```

</details>

<details><summary>Thinking</summary>

I'm checking that the refund logic covers paid and partially refunded orders, with refunds applying to the remaining non-void tickets. I'm also thinking about rewording the refund line to be clearer and confirming that writeRefund exists on main.

</details>

**Tool call: `shell`**

```sh
grep -rln "writeRefund" src | head -3; python3 - <<'PYEOF'
p="README.md"; s=open(p).read()
o="Cancelling an Event runs the whole cascade in one transaction: it works on drafts, published and started Events. It clears"
n="Cancelling an Event (draft, published or already started) runs the whole cascade in one transaction. It clears"
o2="and refunds each paid Order in full with one refund ledger entry per Order (0 for free Orders)."
n2="and refunds the remaining Tickets of each paid or partly refunded Order, with one refund ledger entry per Order (0 cents for free Orders)."
assert s.count(o)==1 and s.count(o2)==1
s=s.replace(o,n).replace(o2,n2); open(p,"w").write(s)
PYEOF
bun fmt >/dev/null 2>&1; bun run verify:checks 2>&1 | tail -1; git status --short
```

<details><summary>Tool result</summary>

```
src/lib/refunds/refund-order.ts
src/lib/events/events.ts
All 134 files are formatted.
UU DECISIONS.md
 M README.md
A  docs/adr/0004-event-lock-first.md
M  src/attendees-csv.integration.test.ts
A  src/event-cancel.integration.test.ts
M  src/lib/checkin/import-attendees.ts
M  src/lib/events/events.ts
M  src/lib/orders/cancel-order.ts
M  src/lib/orders/pay-order.ts
M  src/lib/refunds/refund-order.ts
A  src/test/attendees.ts
M  src/test/row-lock.ts
```

</details>

**Tool call: `shell`**

```sh
git add -A && git commit -qm "Merge origin/main (#44) into 17-docs

Resolve DECISIONS.md: #44's cancellation bullets win; keep the updated Event
Scope seam bullet. README lock-order and cancellation text now match ADR 0004." && git push -q origin 17-docs 2>&1 | grep -v "^hint\|^  \|^    " ; git log --oneline -1; gh pr view 45 --json mergeable,mergeStateStatus -q '"\(.mergeable) \(.mergeStateStatus)"'
```

<details><summary>Tool result</summary>

```
cfd8050 Merge origin/main (#44) into 17-docs
hint: if you need to wait for this pull request to be reviewed, merged, or closed before continuing, use this instead of polling:
    gh event listen --resource https://github.com/jakegoodmandev/gatehouse/pull/45 --event com.github.pull_request.review.submitted.v1,com.github.pull_request.state.changed.v1
  - It prints the first event as a JSON line on stdout and exits; run it again to wait for the next one.
  - Add `--timeout` to stop waiting after a while, for example `--timeout 30m`; it then exits with status 8.
  - Events carry no details; read the pull request to see what changed.
  - It misses changes made before it starts, so read the pull request once it is running.
  - See `gh event listen --help` for other event types.
  - Event subscriptions are in preview and may not be enabled for your account.
CONFLICTING DIRTY
```

</details>

<details><summary>Thinking</summary>

The PR shows as conflicting, which might just mean GitHub hasn't finished recomputing mergeability, or that main has changed since the branch was cut, possibly because #46 got merged. I'll fetch and check.

</details>

**Tool call: `shell`**

```sh
git fetch -q origin; git log --oneline -3 origin/main; git merge-tree --write-tree --name-only HEAD origin/main | head -5; sleep 5; gh pr view 45 --json mergeable,mergeStateStatus -q '"\(.mergeable) \(.mergeStateStatus)"' 2>/dev/null
```

<details><summary>Tool result</summary>

```
08974fe Merge pull request #44 from jakegoodmandev/13-event-cancel
678b6f1 Merge origin/main; cancel voids imported comps, import-vs-cancel tests
6b11eec Merge remote-tracking branch 'origin/main' into 13-event-cancel
b6511aa82e7f42cc5b232b8e13ca554091b97e97
MERGEABLE CLEAN
```

</details>

<details><summary>Thinking</summary>

Wrapping up with a short report to the user.

</details>

**Tool call: `shell`**

```sh
/Users/main/Code/antler-hackathon-2026/gatehouse/scripts/agents/tell.sh main "PR #45 updated for #18: merged origin/main (#44), cfd8050, now MERGEABLE/CLEAN. DECISIONS conflict resolved: #44's cancel/lock/refund bullets kept, plus my updated Event Scope seam bullet (no duplicates). Sweeper error.message note is gone (DECISIONS says name + SQLSTATE only, matching #46). README lock-order bullet and cancellation section now match ADR 0004 as landed (FOR SHARE for creation/pay/cancel/refund/waitlist join/ticket-type writes; cancel takes NO KEY UPDATE, then ticket types, orders, tickets; drafts/started events; overdue -> expired). verify:checks passes. Ready for the #46 follow-up merge."
```

<details><summary>Tool result</summary>

```
(no output, exit code 0)
```

</details>

### 🤖 Assistant · 20:43:53Z

I merged `origin/main` (with #44) into `17-docs` without rebasing and pushed it as `cfd8050`. GitHub now shows PR #45 as mergeable with no conflicts, and `bun run verify:checks` passes. I told `main`.

- **`DECISIONS.md` conflict:** where #44 and my branch overlapped, #44's text won:
  - the "Cancelling a cancelled event" bullet;
  - its three new bullets: the event lock comes first (ADR 0004), cancellation works on drafts, published and started events, and the cancellation's Refund lists `ticket_ids`.

  #44 had kept the old "Event Scope seam exists before Teams do" bullet unchanged. I replaced it with my updated version, so it appears only once. I also noted on the Promotion bullet that Event cancellation promotes nobody.
- **Sweeper error message:** that sentence was already gone. `DECISIONS.md` says the log records the error's name and SQLSTATE only, which matches what #46 does.
- **README matches ADR 0004 as merged:**
  - Order creation, payment, order cancel, refunds, Waitlist joins and Ticket Type writes take the Event lock `FOR SHARE`.
  - Cancellation takes `FOR NO KEY UPDATE`, then locks Ticket Types, Orders and Tickets in that order.
  - The cancellation section now covers drafts and started Events, and says overdue pending Orders become `expired` while the others become `cancelled`.
  - It also says refunds cover the remaining Tickets of paid or partly refunded Orders.
  - The ADR 0004 link now works.

When #46 lands, I'll merge `main` again; you said it only touches one DECISIONS bullet.
