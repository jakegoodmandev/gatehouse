#!/usr/bin/env bash
# Type a message into another agent's Rex session and press Enter. Works for any agent CLI (Claude Code, OpenCode).
# Usage: scripts/agents/tell.sh <rex-session-label> "<message>"
set -euo pipefail
rex send -s "$1" "$2"
sleep 0.3
rex send-key -s "$1" enter
