# Harness

How Gatehouse was built: one human reviewing every PR, one orchestrator agent, and up to three implementer agents working tickets in parallel. Everything specific to Gatehouse (app code, schema, tests, docs) was written during the event. The harness (skills, agent scripts, conventions) is listed below, and all of its project files are in this repo.

## The loop

```text
                     SPEC.md (+ addenda)
                            │  /to-spec, /to-tickets, /grill-with-docs
                            ▼
              GitHub issue #1 with sub-issues (tickets),
              native blocked-by links, GLOSSARY, DECISIONS, ADRs
                            │
   ┌────────────────────────┴──────────────────────────┐
   │ Orchestrator (Rex session `main`)                  │
   │  computes the ticket frontier, spawns implementers,│
   │  runs a spec check per PR, relays review comments  │
   └──────┬───────────────────┬──────────────────┬──────┘
          │ spawn-ticket.sh   │                  │ tell.sh
          ▼                   ▼                  ▼
   t-<slug> session     t-<slug> session    t-<slug> session    (≤ 3 at once)
   own git worktree     own worktree        own worktree
   own compose stack    own port            own port
   /work-ticket <n>:  read docs → /tdd at the HTTP seam → verify → /code-review → PR (/pr)
          │
          ▼
   PR → spec-check subagent comment → human review → merge (merge commit, never squash)
```

### Roles

- **The human** (repo owner) reviews and merges every PR. No agent merges. Review comments go back through the orchestrator to the ticket's implementer, which still has its context.
- **Orchestrator.** The agent in the Rex session `main`. It never writes app code and never reads whole diffs. It tracks the frontier (`gh api repos/{owner}/{repo}/issues/1/sub_issues`), starts implementers, runs spec checks, forwards reviews, retargets stacked PRs after merges, cleans up worktrees, and turns spec addenda into tickets. Its rules are in [`docs/agents/orchestration.md`](docs/agents/orchestration.md).
- **Implementers.** One agent per ticket, in its own Rex session (`t-<slug>`) and git worktree (`../gatehouse-wt/<slug>`), running the [`work-ticket`](.claude/skills/work-ticket/SKILL.md) skill. Each gets its own `GATEHOUSE_PORT`, `GATEHOUSE_URL` and `COMPOSE_PROJECT_NAME`, so several `docker compose` stacks run side by side without touching each other. It builds test-first through the HTTP API, runs `bun run verify` on a fresh `down -v && up`, self-reviews, opens a PR with `Closes #<n>`, and reports `PR #x open for #n` to `main`.
- **Spec checker.** A fresh read-only subagent per PR. It reads the ticket's acceptance criteria, `SPEC.md`, `DECISIONS.md` and the ADRs, runs the branch in a scratch worktree on its own port, probes it with curl, and posts one PR comment titled "Spec check (automated)" with findings ranked blocker, should-fix or nit. The money tickets (payment, refunds, waitlist, cancellation) got a stronger model.

### Rules that made parallel work safe

- **Tickets are vertical slices** with native GitHub blocked-by links. A ticket starts when its blockers are closed, or when its only open blocker has a PR: then it branches from that PR's branch (stacked PRs). Merge commits keep the stacks clean.
- **One seam.** Every integration test talks HTTP to `GATEHOUSE_URL`, the same way the hidden test suite does, so tests survive refactors and agents can't test through private functions.
- **Shared vocabulary and decisions.** `GLOSSARY.md` fixes the terms (an agent writes "Hold", never "reservation"). Every open judgment call becomes one bullet in `DECISIONS.md`, and decisions with real trade-offs become ADRs. Tickets point at these files instead of repeating them.
- **Messages are pointers.** Agents exchange issue, PR and commit numbers, not pasted content.
- **Push after every green slice**, so a dead session can be resumed from the branch and its issue comments.

## Addendum A: Teams

Addendum A arrived partway through the day. The orchestrator started a grilling session (`/grill-with-docs`) in its own worktree, which produced the verbatim `SPEC-ADDENDUM-A.md`, the "Teams" section of `GLOSSARY.md`, the "Teams (Addendum A)" section of `DECISIONS.md` and [ADR 0003](docs/adr/0003-event-scope.md) (PR #23). It then filed tickets 18 to 21 (issues #24 to #27: Teams, team scope on Events, Lead refunds, Lead Webhooks) and appended an "Addendum A changes" section to every open ticket the addendum affected, then told the running implementers.

The key design move was to add the Event Scope seam (`findEventInScope`, scope resolved in `requireMember`) to ticket 05 (issue #6) before Teams existed, so later tickets were written against the seam and Teams only had to fill in the real scope functions. That seam came out of a review of the first Addendum A plan, which had each ticket add its own scope checks; the correction is commit `ede1bfe` in PR #23, recorded as a revised "Addendum A changes" section on the affected tickets.

## Docs at the end of the day

The docs ticket (17, issue #18) started early, against `main` plus the open PRs. Its final pass ran once every feature had merged or was in spec check: three read-only audit subagents each checked part of `DECISIONS.md`, `GLOSSARY.md` and the ADRs against the code, and reported each stale claim with the file and line that contradicted it. The implementer then corrected the docs, so they describe the code as shipped, not as planned.

Ticket numbers (`NN:` in issue and PR titles) are the order from `/to-tickets`. GitHub issue numbers differ, because PRs share the same counter.

## Claude Code → OpenCode

The day started on Claude Code: the orchestrator and implementers were Claude Code sessions, and implementers used `SendMessage` to report. At about 13:45 ET the Claude usage allowance was running out, so the orchestrator wrote [`docs/agents/handoff-opencode.md`](docs/agents/handoff-opencode.md) (live state, the ticket graph, how to resume a dead implementer) and the work continued on OpenCode with the same files:

- `AGENTS.md` is a symlink to `CLAUDE.md`, and `.agents/skills` is a symlink to `.claude/skills`, so both agents read the same rules and skills.
- `scripts/agents/tell.sh` replaced `SendMessage`: it types a message into another agent's Rex session.
- `scripts/agents/spawn-ticket.sh` defaults to `AGENT=opencode` (`AGENT=claude` still works).

## OpenCode → Claude Code

At about 15:57 ET, once every ticket had merged and the Claude allowance had reset, the OpenCode orchestrator wrote [`docs/agents/handoff-claude.md`](docs/agents/handoff-claude.md), and a fresh Claude Code orchestrator finished the submission: it confirmed the final check of `main`, closed issue #1, and rendered the transcripts (its own transcript is included, with some parts omitted).

Before submitting, it ran two last checks that mimic the graders:

- **Fresh clone:** clone the public repo into an empty folder and run plain `docker compose up`. `GET /api/health` answered in 3.3 s, against a 60 s limit.
- **Blind spec probe:** a subagent that was allowed to read only `SPEC.md` and `SPEC-ADDENDUM-A.md`, never the code or tests, wrote about 600 black-box checks against that stack. They covered status and error codes, check precedence, cross-tenant 404s, malformed input, pagination, every business rule, webhooks (including signatures, retries and blocking private addresses), Teams, and concurrency. It found no real mismatches. This is the closest stand-in for the hidden suite, because it tests an independent reading of the spec rather than ours.

## Rex

Rex is a terminal multiplexer that agents can drive. Each agent runs in a named Rex session (`main`, `t-08-webhooks`, ...). `rex new` starts one in a worktree with its environment, `rex send` and `rex send-key` type into it, and `rex kill` ends it. This is what lets one agent start, message and clean up others, whatever the agent CLI.

## Harness files

| Path | What it is |
| --- | --- |
| [`CLAUDE.md`](CLAUDE.md) (`AGENTS.md` → symlink) | Project rules for every agent: stack, where code belongs, correctness and security rules, style, workflow |
| [`.claude/skills/`](.claude/skills/) (`.agents/skills` → symlink) | Skills. Matt Pocock's skills, vendored at a pinned commit (`SOURCE-mattpocock-skills`, `LICENSE-mattpocock-skills`), plus our own `work-ticket` |
| [`.claude/skills/work-ticket/SKILL.md`](.claude/skills/work-ticket/SKILL.md) | The implementer's whole job: orient, TDD, verify, self-review, PR, report, stay available |
| [`.claude/settings.json`](.claude/settings.json) | Claude Code permission rules for the orchestrator's cleanup commands |
| [`docs/agents/orchestration.md`](docs/agents/orchestration.md) | Orchestrator roles, rules and loop |
| [`docs/agents/handoff-opencode.md`](docs/agents/handoff-opencode.md) | The mid-day Claude Code → OpenCode handoff, as written |
| [`docs/agents/handoff-claude.md`](docs/agents/handoff-claude.md) | The late-day OpenCode → Claude Code handoff, as written |
| [`scripts/agents/render-transcript.py`](scripts/agents/render-transcript.py) | Renders Claude Code JSONL and OpenCode exports to redacted Markdown in [`transcripts/`](transcripts/) |
| [`docs/agents/issue-tracker.md`](docs/agents/issue-tracker.md), [`triage-labels.md`](docs/agents/triage-labels.md), [`domain.md`](docs/agents/domain.md) | How the skills use GitHub Issues, labels and the domain docs |
| [`docs/agents/memory/`](docs/agents/memory/) | The orchestrator's Claude Code memory notes (role, PR review workflow, stack baseline, end-of-day submission), copied from `~/.claude/projects/…/memory/` |
| [`scripts/agents/spawn-ticket.sh`](scripts/agents/spawn-ticket.sh) | Worktree + Rex session + agent for one ticket, with an isolated port and compose project |
| [`scripts/agents/tell.sh`](scripts/agents/tell.sh) | Message another agent's Rex session |
| [`GLOSSARY.md`](GLOSSARY.md), [`DECISIONS.md`](DECISIONS.md), [`docs/adr/`](docs/adr/) | Domain docs every ticket points to |
| `SPEC.md`, `SPEC-ADDENDUM-A.md` | The contract, kept verbatim |

### Skills used most

| Skill | Used for |
| --- | --- |
| `work-ticket` (ours) | Every implementer session |
| `tdd` | Red-green slices at the HTTP seam |
| `pr` | PR bodies: summary, before/after evidence, merge danger |
| `code-review` | Implementer self-review before opening a PR (a Claude Code built-in, not vendored) |
| `to-spec`, `to-tickets` | `SPEC.md` → issue #1 and its sub-issues |
| `grill-with-docs`, `grilling`, `domain-modeling` | Resolving ambiguities into `GLOSSARY.md`, `DECISIONS.md` and ADRs (including Addendum A) |
| `triage` | Spec addenda and review findings → tickets |

## Conversations

The day's agent transcripts are in [`transcripts/`](transcripts/README.md): Claude Code sessions from `~/.claude/projects/` (orchestrator and one directory per implementer worktree) and OpenCode sessions exported with `opencode session export`, with all subagents. They are rendered as Markdown with secrets and personal details removed.
