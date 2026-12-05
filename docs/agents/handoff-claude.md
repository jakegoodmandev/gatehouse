# Handoff: finish Gatehouse in Claude Code

Written 2026-12-05 at about 15:57 ET by the OpenCode orchestrator (Rex session `main`), because the user's Claude usage reset. It reverses `handoff-opencode.md`. **Check live state (`gh pr list`, `rex list`, `git worktree list`) before acting on anything here.** The deadline is **7:00 PM ET**: commits pushed after that are ignored.

## 1. Start

In Rex session `main`, after OpenCode exits:

```sh
cd ~/Code/antler-hackathon-2026/gatehouse
claude "You are the Gatehouse orchestrator. Read docs/agents/handoff-claude.md, check live state, then help the user finish the submission."
```

## 2. Live state at handoff

- **All tickets are merged.** `main` is at `9d280f2` (merge of PR #46). There are no open PRs. The only open issue is the parent, #1 "Gatehouse API (SPEC.md)". Close it with the user's OK.
- **Merged this afternoon:** #35 webhooks, #36 refunds and ledger, #37 check-in and attendees, #38 CSV, #39 Lead refunds, #40 Lead webhooks, #41 waitlist, #42 and #45 docs (README, HARNESS, DECISIONS, GLOSSARY, ADRs), #43 and #46 hardening, #44 event cancellation (lock order in ADR 0004). Each PR got an automated spec check (a PR comment titled "Spec check (automated)"), and every blocker and should-fix was resolved.
- **Clean:** no implementer Rex sessions (only `main`), no extra worktrees, no ticket branches, no PR watcher running.
- **Final smoke test of `main` at `9d280f2`: passed, and its stack and worktree were cleaned up.** Verify passed (lint prints warnings only). Unit: 149/149. Integration with the default hold: 399 passed, 28 skipped, 0 failed. A restart came back healthy with its data. Integration with `ORDER_HOLD_SECONDS=2`: 409 passed, 17 skipped, 1 failed, which is the known helper issue (the test "holds inventory in a pending order with prices locked in" hard-codes the 600 s hold). README and compose agree on plain `docker compose up` on `:8080`. The integration tests need `COMPOSE_PROJECT_NAME` set to the stack's project, or they report "db not running".

## 3. Known, accepted gaps (already in DECISIONS.md)

- When two owners remove each other at the same moment, the loser can get 404 instead of 409 `last_owner`. Mutual demotion is strictly 409.
- Webhook delivery tests skip unless `WEBHOOK_ALLOWED_HOSTS` is set. The hidden suite sets it (SPEC.md:343).
- Tests for hold expiry skip unless `ORDER_HOLD_SECONDS` is short (≤5). Some test helpers hard-code the 600 s hold, so they fail when the hold is short. Ignore those.
- Free orders get a 0-cent refund plus `order.refunded` when their event is cancelled. Complimentary Tickets are voided with no ledger entry.

## 4. Remaining work (handoff-opencode.md §6)

1. **Final check of main**: done at `9d280f2` (section 2). Rerun it only if `main` changes: a detached worktree of `origin/main`, `bun install`, `bun run verify:checks`, `docker compose up -d --build` on its own `COMPOSE_PROJECT_NAME` and `GATEHOUSE_PORT` with the webhook env, then the full suites. Then `docker compose restart` and a health check, and then a second run with `ORDER_HOLD_SECONDS=2`. Always `down -v` and remove the worktree afterwards. Any real failure goes into a small fix PR. The user merges it, with a merge commit.
2. **Transcripts**, rendered as readable Markdown, with secrets and personal info stripped. Show the user before anything is published.
   - Claude Code: `~/.claude/projects/-Users-main-Code-antler-hackathon-2026-gatehouse/*.jsonl` (orchestrator plus subagents) and every `~/.claude/projects/-Users-main-Code-antler-hackathon-2026-gatehouse-wt-*/` (implementers).
   - OpenCode: `opencode session list` and `opencode session export <id>` (JSON). This covers the orchestrator session in `main`, the implementer sessions `t-08` … `t-21`, `t-13-event-cancel`, `t-16-hardening` and `t-17-docs`, and their subagents. Their worktrees were in `../gatehouse-wt/`, and those are now removed.
3. **HARNESS.md** already describes the Claude → OpenCode switch. Add a line about switching back to Claude (this file) if the user wants it.
4. **The user** checks that the repo is public and emails the repo link to the organizer before 7:00 PM, with their name in the subject.

## 5. Rules that still apply

The user reviews and merges every PR, always with merge commits. The orchestrator never edits app code: use an implementer (`scripts/agents/spawn-ticket.sh`, with `AGENT=claude` for Claude Code) for any fix. Never rebase or force-push.
