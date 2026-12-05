---
name: orchestrator-role
description: In gatehouse, the session named "main" is a pure orchestrator; implementers run as Rex sessions per ticket via /work-ticket
metadata:
  type: feedback
---

The user wants the `main` session (Rex session "main") to act only as the orchestrator for gatehouse: no app code, a light context, and implementation handed to new Rex sessions (one Claude Code session per ticket in its own worktree, via `scripts/agents/spawn-ticket.sh` and `/work-ticket`).

**Why:** It keeps the planning session's context light and lets tickets run in parallel.

**How to apply:** Follow `docs/agents/orchestration.md`: at most 3 implementers, stacked PRs with merge commits, a spec-check subagent per PR (Fable for tickets 06, 07, 10, 12 and 13), and review comments forwarded to the ticket's session. Use subagents only for small read-only checks. Related: [[pr-review-workflow]].
