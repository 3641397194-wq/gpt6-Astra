#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
if command -v node >/dev/null 2>&1; then
  exec node "$DIR/cockpit-server.cjs" "$@"
else
  echo "[COLDCOFFEE] Node.js not found; open $DIR/cockpit.html in your browser."
fi
