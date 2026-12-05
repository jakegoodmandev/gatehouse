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
