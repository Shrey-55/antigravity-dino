#!/usr/bin/env bash
# One-command installer for Antigravity Dino.
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/Shrey-55/antigravity-dino/main/install.sh | bash
# Or from a cloned repo:
#   ./install.sh
set -euo pipefail

REPO_URL="${DINO_REPO_URL:-https://github.com/Shrey-55/antigravity-dino.git}"
PLUGIN_DIR="$HOME/.gemini/config/plugins/antigravity-dino"
DATA_DIR="$HOME/.gemini/antigravity-dino-data"

echo "🦖 Installing Antigravity Dino..."

# Check Node.js
if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "❌ Node.js (v18+) and npm are required. Install Node.js first: https://nodejs.org"
  exit 1
fi

# Determine whether we're running from a local clone or via curl | bash
SCRIPT_SOURCE="${BASH_SOURCE[0]:-}"
LOCAL_DIR=""
if [[ -n "$SCRIPT_SOURCE" && -f "$SCRIPT_SOURCE" ]]; then
  CANDIDATE_DIR="$(cd "$(dirname "$SCRIPT_SOURCE")" && pwd)"
  if [[ -f "$CANDIDATE_DIR/plugin.json" && -f "$CANDIDATE_DIR/src/mcp-server.mjs" ]]; then
    LOCAL_DIR="$CANDIDATE_DIR"
  fi
fi

mkdir -p "$(dirname "$PLUGIN_DIR")" "$DATA_DIR"

if [[ -n "$LOCAL_DIR" && "$LOCAL_DIR" == "$PLUGIN_DIR" ]]; then
  echo "→ Using existing plugin directory at $PLUGIN_DIR"
elif [[ -n "$LOCAL_DIR" ]]; then
  echo "→ Copying plugin files to $PLUGIN_DIR"
  rm -rf "$PLUGIN_DIR"
  cp -R "$LOCAL_DIR" "$PLUGIN_DIR"
else
  if ! command -v git >/dev/null 2>&1; then
    echo "❌ git is required for remote install."
    exit 1
  fi
  if [[ -d "$PLUGIN_DIR/.git" ]]; then
    echo "→ Updating existing install in $PLUGIN_DIR"
    git -C "$PLUGIN_DIR" pull --ff-only
  else
    echo "→ Cloning $REPO_URL into $PLUGIN_DIR"
    rm -rf "$PLUGIN_DIR"
    git clone --depth 1 "$REPO_URL" "$PLUGIN_DIR"
  fi
fi

chmod +x "$PLUGIN_DIR/scripts/hook.sh" "$PLUGIN_DIR/scripts/run-mcp.sh" "$PLUGIN_DIR/install.sh" "$PLUGIN_DIR/uninstall.sh"

echo "→ Installing dependencies..."
npm --prefix "$PLUGIN_DIR" install --no-audit --no-fund

echo "→ Bundling Dino UIs..."
npm --prefix "$PLUGIN_DIR" run build:ui

# macOS: compile native Swift floating popup
if [[ "$(uname -s)" == "Darwin" ]]; then
  if command -v swiftc >/dev/null 2>&1; then
    echo "→ Compiling native macOS floating popup..."
    mkdir -p "$PLUGIN_DIR/bin"
    swiftc -O -framework Cocoa -framework WebKit \
      "$PLUGIN_DIR/src/dino-popup.swift" \
      -o "$PLUGIN_DIR/bin/dino-popup"

    # Restart daemon cleanly if already running
    pkill -x "dino-popup" >/dev/null 2>&1 || true
    nohup "$PLUGIN_DIR/bin/dino-popup" \
      --html "$PLUGIN_DIR/dist/popup.html" \
      --data-dir "$DATA_DIR" </dev/null >/dev/null 2>&1 &
    echo "✓ Native macOS floating popup started (look for 🦖 in your menu bar!)"
  else
    echo "⚠️  swiftc not found — skipping macOS floating popup (Side Pane mode still works!)."
    echo "   To enable the floating popup later, run: xcode-select --install && $PLUGIN_DIR/install.sh"
  fi
else
  echo "ℹ️  Non-macOS detected: Side Pane MCP App mode is ready! (Floating popup is macOS-only.)"
fi

echo ""
echo "🎉 Antigravity Dino is installed globally across all workspaces!"
echo ""
echo "How to use:"
echo "  • Side Pane Mode:   In Antigravity, click '+' in the side pane → Dino Game"
echo "  • Floating Popup:   Automatically pops up when Antigravity thinks (>1.5s) and closes when done."
echo "                      Click 🦖 in your macOS menu bar to test or customize delay/position."
echo "  • Uninstall:        $PLUGIN_DIR/uninstall.sh"
