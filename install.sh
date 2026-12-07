#!/usr/bin/env bash
# Zero-dependency macOS installer for Antigravity Dino.
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/Shrey-55/antigravity-dino/main/install.sh | bash
# Or from a cloned repo:
#   ./install.sh
set -euo pipefail

REPO_URL="${DINO_REPO_URL:-https://github.com/Shrey-55/antigravity-dino.git}"
PLUGIN_DIR="$HOME/.gemini/config/plugins/antigravity-dino"
DATA_DIR="$HOME/.gemini/antigravity-dino-data"

echo "🦖 Installing Antigravity Dino..."

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "❌ Antigravity Dino's native floating popup currently supports macOS only."
  exit 1
fi

if ! swiftc --version >/dev/null 2>&1; then
  echo "❌ Apple Swift compiler (swiftc) is required. Install Xcode Command Line Tools first:"
  echo "   xcode-select --install"
  exit 1
fi

SCRIPT_SOURCE="${BASH_SOURCE[0]:-}"
LOCAL_DIR=""
if [[ -n "$SCRIPT_SOURCE" && -f "$SCRIPT_SOURCE" ]]; then
  CANDIDATE_DIR="$(cd "$(dirname "$SCRIPT_SOURCE")" && pwd)"
  if [[ -f "$CANDIDATE_DIR/plugin.json" && -f "$CANDIDATE_DIR/src/dino-popup.swift" ]]; then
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

chmod +x "$PLUGIN_DIR/scripts/hook.sh" "$PLUGIN_DIR/install.sh" "$PLUGIN_DIR/uninstall.sh"

echo "→ Compiling native macOS floating popup (~2s, zero dependencies)..."
mkdir -p "$PLUGIN_DIR/bin"
swiftc -O -framework Cocoa -framework WebKit -framework Carbon \
  "$PLUGIN_DIR/src/dino-popup.swift" \
  -o "$PLUGIN_DIR/bin/dino-popup"

pkill -x "dino-popup" >/dev/null 2>&1 || true
nohup "$PLUGIN_DIR/bin/dino-popup" \
  --html "$PLUGIN_DIR/ui/popup.html" \
  --data-dir "$DATA_DIR" </dev/null >/dev/null 2>&1 &

echo ""
echo "🎉 Antigravity Dino is installed globally across all workspaces!"
echo ""
echo "  • Floating popup opens automatically when Antigravity thinks (>1.5s) and closes when done."
echo "  • Press Tab to cycle modes: 🦖 Dino · 🎨 Color Clash · 🔢 Quick Math · 🫧 Clicky Grid · 🌬️ Breathe"
echo "  • Click 🦖 in your macOS menu bar to preview or customize delay/position/sound."
echo "  • Uninstall anytime: $PLUGIN_DIR/uninstall.sh"
