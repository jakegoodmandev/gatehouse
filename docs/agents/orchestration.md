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
3. When an implementer reports `PR #x open`, start `gh event listen --follow` on that PR (state changes, reviews, merge conflicts) instead of polling, and run the spec check. The implementer fixes what it finds, then the PR goes to the user.
4. Forward the user's review comments to that ticket's implementer, which still has its context.
5. After the merge: retarget any PR stacked on that branch to `main` (GitHub doesn't, because head branches aren't deleted automatically), clean up the session and worktree, then recompute the frontier.
6. Spec addenda: `/triage` them into new tickets, and message any in-flight implementer the addendum affects.
