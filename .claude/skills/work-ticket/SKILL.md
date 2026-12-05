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

If you're blocked (the spec is unclear, a dependency is missing, the environment is broken), message `main` straight away with a precise question. Don't guess on spec behaviour.
