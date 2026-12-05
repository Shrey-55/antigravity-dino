#!/usr/bin/env bash
# Ultra-fast lifecycle hook for Antigravity Dino.
# Tracks thinking, waiting_for_user (decision/feedback pause), and idle states in state.json.
set -euo pipefail

PLUGIN_DIR="${PLUGIN_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}"
DATA_DIR="${DINO_DATA_DIR:-$HOME/.gemini/antigravity-dino-data}"
mkdir -p "$DATA_DIR"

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

# Read hook JSON payload from stdin
PAYLOAD="$(cat || true)"

# Fast state update via node (atomic write) + decide response JSON
EVENT_NAME="$(
  DINO_DATA_DIR="$DATA_DIR" DINO_PAYLOAD="$PAYLOAD" "$NODE_BIN" -e '
const fs = require("fs");
const path = require("path");

const dataDir = process.env.DINO_DATA_DIR;
const statePath = path.join(dataDir, "state.json");
const settingsPath = path.join(dataDir, "settings.json");

let input = {};
try { input = JSON.parse(process.env.DINO_PAYLOAD || "{}"); } catch {}

const event = input.hookEventName || "";
const toolName = (input.toolCall && input.toolCall.name) || "";
const toolArgs = (input.toolCall && input.toolCall.args) || {};
const now = Date.now();

let prev = {};
try { prev = JSON.parse(fs.readFileSync(statePath, "utf8")); } catch {}

let next = { ...prev };
let changed = false;

if (event === "PreInvocation") {
  const sameConvActive =
    (prev.status === "thinking" || prev.status === "waiting_for_user") &&
    prev.conversationId === input.conversationId &&
    prev.turnStartedAt;
  next.status = "thinking";
  next.updatedAt = now;
  next.turnStartedAt = sameConvActive ? prev.turnStartedAt : now;
  next.conversationId = input.conversationId || prev.conversationId || "";
  next.invocationNum = input.invocationNum || 1;
  delete next.waitingReason;
  changed = true;
} else if (event === "PreToolUse" && toolName === "ask_question") {
  next.status = "waiting_for_user";
  next.updatedAt = now;
  next.conversationId = input.conversationId || prev.conversationId || "";
  next.waitingReason = "Antigravity asked you a question — your Dino run is saved!";
  changed = true;
} else if (event === "PostToolUse" && toolName === "ask_question") {
  next.status = "thinking";
  next.updatedAt = now;
  next.conversationId = input.conversationId || prev.conversationId || "";
  delete next.waitingReason;
  changed = true;
} else if (
  event === "PostToolUse" &&
  (toolName === "write_file" || toolName === "edit_file") &&
  toolArgs.ArtifactMetadata &&
  toolArgs.ArtifactMetadata.RequestFeedback === true
) {
  next.status = "waiting_for_user";
  next.updatedAt = now;
  next.conversationId = input.conversationId || prev.conversationId || "";
  next.waitingReason = "Plan ready for your review — your Dino run is saved!";
  changed = true;
} else if (event === "Stop") {
  next.status = "idle";
  next.updatedAt = now;
  next.conversationId = input.conversationId || prev.conversationId || "";
  next.terminationReason = input.terminationReason || "";
  delete next.waitingReason;
  changed = true;
}

if (changed) {
  const tmp = statePath + ".tmp." + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(next));
  fs.renameSync(tmp, statePath);
}

let popupEnabled = true;
try {
  const settings = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
  if (typeof settings.popupEnabled === "boolean") popupEnabled = settings.popupEnabled;
} catch {}

process.stdout.write(event + "|" + (popupEnabled ? "1" : "0"));
' 2>/dev/null || echo "unknown|0"
)"

EVENT="${EVENT_NAME%%|*}"
POPUP_ENABLED="${EVENT_NAME##*|}"

# Ensure the macOS floating popup daemon is running when thinking & enabled
if [[ "$(uname -s)" == "Darwin" && "$EVENT" == "PreInvocation" && "$POPUP_ENABLED" == "1" ]]; then
  POPUP_BIN="$PLUGIN_DIR/bin/dino-popup"
  if [[ -x "$POPUP_BIN" ]]; then
    if ! pgrep -x "dino-popup" >/dev/null 2>&1; then
      nohup "$POPUP_BIN" --html "$PLUGIN_DIR/dist/popup.html" --data-dir "$DATA_DIR" </dev/null >/dev/null 2>&1 &
    fi
  fi
fi

# Emit valid hook JSON contract on stdout
if [[ "$EVENT" == "Stop" || "$EVENT" == "PreToolUse" ]]; then
  printf '{"decision":"allow"}\n'
else
  printf '{}\n'
fi
