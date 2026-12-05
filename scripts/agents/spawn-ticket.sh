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
