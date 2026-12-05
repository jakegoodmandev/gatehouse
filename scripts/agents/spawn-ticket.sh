#!/usr/bin/env bash
# Start an implementer for one ticket: a git worktree plus a Rex session running Claude Code.
# Usage: scripts/agents/spawn-ticket.sh <issue-number> <branch-slug> <port> [base-branch]
set -euo pipefail
issue="$1"; slug="$2"; port="$3"; base="${4:-main}"
repo="$(git rev-parse --show-toplevel)"
wt="$(dirname "$repo")/gatehouse-wt/$slug"
git -C "$repo" fetch -q origin
git -C "$repo" worktree add -q "$wt" -b "$slug" "origin/$base"
rex new "t-$slug" -c "$wt" \
  --env GATEHOUSE_PORT="$port" \
  --env GATEHOUSE_URL="http://localhost:$port" \
  --env COMPOSE_PROJECT_NAME="gh-$slug" \
  -- claude -n "t-$slug" --permission-mode auto "/work-ticket $issue (orchestrator session: ${ORCHESTRATOR:-gatehouse-26})"
echo "spawned t-$slug in $wt on :$port (base $base)"
