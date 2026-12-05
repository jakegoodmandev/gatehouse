# Handoff: continue Gatehouse in OpenCode

Written 2026-12-05 at about 13:45 ET by the Claude Code orchestrator (session `gatehouse-26`, running in Rex session `main`), because the user's Claude usage is running out. **Every claim here was true when it was written. Check live state (`gh pr list`, `rex ls`, `git worktree list`, the issue sub-issues) before you act on any of it.** The submission deadline is **7:00 PM ET**: commits pushed after that are ignored.

## 1. Start the new orchestrator

In Rex session `main` (this terminal), after Claude exits:

```sh
cd ~/Code/antler-hackathon-2026/gatehouse
opencode --auto --prompt "You are the Gatehouse orchestrator. Read docs/agents/handoff-opencode.md and docs/agents/orchestration.md, check live state, then continue the loop."
```

OpenCode reads `AGENTS.md`, which is a symlink to `CLAUDE.md`, and the skills in `.agents/skills`, which is a symlink to `.claude/skills` (Matt Pocock's skills plus `work-ticket`). Nothing has to be copied.

## 2. What the harness is

| Piece | Where | Purpose |
|---|---|---|
| Project rules | `CLAUDE.md` (= `AGENTS.md`) | Stack, where code goes, correctness and security rules, workflow |
| Domain docs | `GLOSSARY.md`, `DECISIONS.md`, `docs/adr/`, `SPEC.md`, `SPEC-ADDENDUM-A.md` (after PR #23 merges) | The spec plus every judgment call. The spec wins |
| Orchestration | `docs/agents/orchestration.md` | Roles, rules and the loop |
| Implementer skill | `.claude/skills/work-ticket/SKILL.md` | One ticket: TDD at the HTTP seam, verify, self-review, PR, report |
| Spawn | `scripts/agents/spawn-ticket.sh <issue> <slug> <port> [base]` | Worktree plus Rex session plus agent. `AGENT=opencode` is now the default; `ORCHESTRATOR` defaults to `main` |
| Messaging | `scripts/agents/tell.sh <rex-session> "<msg>"` | Types a message into another agent's Rex session. **This replaces Claude's SendMessage** |
| Tracker config | `docs/agents/issue-tracker.md`, `triage-labels.md`, `domain.md` | GitHub Issues: native blocked-by links and sub-issues of #1 |
| Permissions | `.claude/settings.json` | Claude-only allow rules for cleanup. OpenCode uses `--auto` |

## 3. Live state at handoff

**Merged into main:** tickets 01–04 (issues #2–#5, PRs #19–#22).

**Open PRs (the user reviews and merges; always use a merge commit, never squash):**
- **#23** `addendum-a` → main: Addendum A docs (spec copy, glossary "Teams", decisions, ADR 0003). Docs only, so it should be quick.
- **#28** `05-ticket-types` → main: ticket 05 (#6). A spec check by a subagent was running and will post a PR comment titled "Spec check (automated)". Read it and pass any blocker or should-fix items to the implementer.

**Implementers that were running (Claude Code sessions, which will die when usage ends):**

| Rex session | Ticket | Branch, port | State |
|---|---|---|---|
| `t-05-ticket-types` | 05 (#6) | `05-ticket-types`, 8085 | PR #28 open, waiting for the spec check and review |
| `t-06-orders-holds` | 06 (#7) | `06-orders-holds` (stacked on 05), 8087 | Just started. Told to push WIP and comment progress on #7 |
| `t-18-teams` | 18 (#24) | `18-teams` (stacked on `addendum-a`), 8086 | Just started. Told to push WIP and comment progress on #24 |
| `t-addendum-a` | grilling | `addendum-a` | Done. Its PR is #23 |

**To resume a dead implementer:** `rex kill t-<slug>`, then start OpenCode in the **existing** worktree (don't run spawn-ticket again, because the branch exists):
```sh
rex new t-<slug> -c ../gatehouse-wt/<slug> --env GATEHOUSE_PORT=<port> --env GATEHOUSE_URL=http://localhost:<port> --env COMPOSE_PROJECT_NAME=gh-<slug> \
  -- opencode --auto --prompt "Use the work-ticket skill to continue GitHub issue #<n>. Read the issue's progress comments and git log first. The orchestrator is Rex session 'main'; report with ~/Code/antler-hackathon-2026/gatehouse/scripts/agents/tell.sh main \"<message>\"." ../gatehouse-wt/<slug>
```

## 3b. Update at about 14:05 ET

- **PR #29** (`18-teams` → `addendum-a`): ticket 18 (#24). A spec check is running, and the implementer `t-18-teams` is applying revised criteria (#24 "Addendum A changes (revised)").
- **PR #30** (`06-orders-holds` → `05-ticket-types`): ticket 06 (#7). A Fable spec check is running (money ticket). Handover notes for #8 and #10 are in their issue comments.
- **PR #28** is getting one more commit: the Event Scope seam (`findEventInScope` with scope "everything"; `getOrgEvent` no longer exported).
- **Revised Addendum A** (PR #23 commit ede1bfe): #8, #12, #15 and #16 are **no longer blocked by #25**. They use the seam from #6 instead, and #25 only fills in the real scope resolver. Revised criteria are appended to #6, #8–#12, #15, #16 and #24–#27.
- **Next to start:** ticket 07 (#8), stacked on `06-orders-holds`, and ticket 19 (#25), stacked on `18-teams`. Both were held because of the 3-implementer limit.

## 4. Ticket graph (parent #1; ticket NN is issue NN+1 up to 17)

Frontier after the handoff:
- 05 (#6) → 06 (#7) → 07 (#8). (After the revision, 07 no longer waits for #25.)
- 18 (#24) → 19 (#25).
- After 07: 08 webhooks (#9) and 09 expiry and cancel (#10). After 08: 10 refunds (#11) and 11 check-in (#12). 12 waitlist (#13) needs 09 and 10. 13 cancellation cascade (#14) needs 10 and 12. 14 CSV (#15) needs 11. 15 covers (#16) needs 05. 20 Lead refunds (#26) needs #25 and #11. 21 Lead webhooks (#27) needs #25 and #9. 16 hardening (#17) needs 13, 14, 15, 20 and 21. 17 docs (#18) is last.
- Query live: `gh api repos/jakegoodmandev/gatehouse/issues/1/sub_issues --paginate --jq '.[] | "#\(.number) \(.state) blockers=\(.issue_dependencies_summary.blocked_by) \(.title)"'`

Open tickets carry "Addendum A changes" sections and handover comments, for example #7 has notes from 05.

## 5. The orchestrator loop, adapted for OpenCode

1. Keep at most 3 implementers. The user hasn't yet answered whether to allow 4; ask them. Stack a ticket on its blocker's branch once the blocker's PR is open.
2. Spawn with `scripts/agents/spawn-ticket.sh <issue> <NN-slug> <port 8088+> [base]`.
3. Implementers report with `~/Code/antler-hackathon-2026/gatehouse/scripts/agents/tell.sh main "PR #x open for #n ..."`, which arrives as typed input in your session. You reply with `scripts/agents/tell.sh t-<slug> "<message>"`.
4. **Spec check** for each new PR: run a read-only subagent (OpenCode's general agent or task tool) with the same brief as before. It reads the issue's acceptance criteria and the relevant spec sections, runs the branch in a scratch worktree with its own `COMPOSE_PROJECT_NAME` and `GATEHOUSE_PORT`, probes with curl, always runs `docker compose down -v` and removes the worktree afterwards, then posts one PR comment titled "Spec check (automated)" with a criteria table and findings ranked blocker, should-fix or nit. Pass blocker and should-fix items to the implementer, and tell the user when the PR is ready.
5. Watch PRs with `gh event listen --resource <pr-url> --event com.github.pull_request.state.changed.v1,com.github.pull_request.review.submitted.v1 --follow` instead of polling. When a review is submitted, forward its comments to the implementer.
6. **After a merge:** retarget PRs stacked on that branch with `gh pr edit <n> --base main` (this isn't automatic). Tell stacked implementers to `git merge origin/main`, never rebase. Then clean up with `rex kill t-<slug>`, `git worktree remove --force ../gatehouse-wt/<slug>`, `git branch -D <slug>` and `git push origin --delete <slug>`, and recompute the frontier.
7. Spec addenda: start a grilling session (grill-with-docs skill) in its own worktree, as was done for Addendum A in `t-addendum-a`. Then create the tickets and amend existing ones.
8. Speed matters, but only if at least 80% of hidden tests pass. Prioritise orders, payment, refunds, ledger and concurrency correctness over breadth if time runs short. Docs (ticket 17: README, HARNESS.md, DECISIONS.md) must land before 7:00 PM.

## 6. End-of-day submission (the user will ask)

The hackathon needs the harness **and the day's agent conversations**:
- Claude Code transcripts: `~/.claude/projects/-Users-main-Code-antler-hackathon-2026-gatehouse/*.jsonl` (the orchestrator and its subagents) and every `~/.claude/projects/-Users-main-Code-antler-hackathon-2026-gatehouse-wt-*/` (implementers).
- OpenCode sessions: export with `opencode session` (see `opencode session --help`).
- Render them as readable markdown. Strip secrets and personal info, and show the user before anything is published.
- HARNESS.md (ticket 17) lists the files in section 2 and describes the Claude → OpenCode switch, with this file as evidence.
- Email the repo link to the organizer before 7:00 PM with the user's name in the subject. The user does this, after checking the repo is public.
