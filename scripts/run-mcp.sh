#!/usr/bin/env bash
set -euo pipefail

PLUGIN_DIR="$(cd "$(dirname "$0")/.." && pwd)"

find_node() {
  if command -v node >/dev/null 2>&1; then
    command -v node
    return
  fi
  for candidate in \
    "$HOME/.nvm/current/bin/node" \
    "$HOME/.volta/bin/node" \
    "$HOME/.asdf/shims/node" \
    "$HOME/.fnm/current/bin/node" \
    "$HOME/.local/share/fnm/aliases/default/bin/node" \
    "/opt/homebrew/bin/node" \
    "/usr/local/bin/node" \
    "/usr/bin/node"; do
    if [[ -x "$candidate" ]]; then
      echo "$candidate"
      return
    fi
  done
  if [[ -d "$HOME/.nvm/versions/node" ]]; then
    local latest_nvm
    latest_nvm="$(ls -1d "$HOME/.nvm/versions/node/"*/bin/node 2>/dev/null | sort -V | tail -n 1 || true)"
    if [[ -n "$latest_nvm" && -x "$latest_nvm" ]]; then
      echo "$latest_nvm"
      return
    fi
  fi
  echo "node"
}

NODE_BIN="$(find_node)"
exec "$NODE_BIN" "$PLUGIN_DIR/src/mcp-server.mjs"
