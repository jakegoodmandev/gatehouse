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

- Before committing: `bun typecheck && bun lint && bun fmt` (or `bun run verify`).
- Commit and push often: the speed score uses the final commit time, and the 7:00 PM ET cutoff is hard.
- Every judgment call the spec doesn't cover goes in `DECISIONS.md`, one bullet each.
- Harness files (this file, `.claude/`, skills) are listed in `HARNESS.md`.

## Agent skills

Matt Pocock's skills are vendored in `.claude/skills/`.

### Issue tracker

GitHub Issues on `jakegoodmandev/gatehouse` via `gh`, with native blocked-by links and sub-issues. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Orchestration

The `main` session orchestrates; one implementer session per ticket runs `/work-ticket <issue>` in its own worktree. See `docs/agents/orchestration.md`.

### Testing seam

One seam: the HTTP API at `GATEHOUSE_URL` (default `http://localhost:8080`), tested against `docker compose`, the same way the hidden suite tests it. Unit tests only for pure helpers (timezone handling, pagination cursors, CSV escaping).
