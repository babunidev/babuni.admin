#!/usr/bin/env bash
# One Konsole tab of a Babuni Admin session group: resume one Claude Code
# session, then stay open as a normal shell in the same folder.
# Usage: claude-session-tab.sh <session id>   (Konsole sets the folder.)
set -u
id="${1:-}"
if [[ ! "$id" =~ ^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$ ]]; then
  echo "Not a session id: ${id}" >&2
else
  export PATH="${HOME}/.local/bin:/usr/local/bin:/usr/bin:/bin:${PATH:-}"
  claude --resume "$id"
  echo
  echo "Claude Code has ended. This tab is a normal shell now (resume again: claude --resume ${id})."
fi
exec "${SHELL:-/bin/bash}"
