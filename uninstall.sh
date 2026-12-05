#!/usr/bin/env bash
set -euo pipefail

PLUGIN_DIR="$HOME/.gemini/config/plugins/antigravity-dino"
DATA_DIR="$HOME/.gemini/antigravity-dino-data"

echo "🦖 Uninstalling Antigravity Dino..."

pkill -x "dino-popup" >/dev/null 2>&1 || true
rm -rf "$PLUGIN_DIR"

if [[ "${1:-}" == "--purge-data" ]]; then
  rm -rf "$DATA_DIR"
  echo "✓ Removed plugin and saved high scores/settings."
else
  echo "✓ Removed plugin. Your high score was kept in $DATA_DIR (pass --purge-data to delete it too)."
fi
