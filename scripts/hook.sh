#!/usr/bin/env bash
# Zero-dependency lifecycle hook for Antigravity Dino (macOS).
# Tracks thinking, waiting_for_user (decision/feedback pause), and idle states in state.json.
set -euo pipefail

PLUGIN_DIR="${PLUGIN_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}"
DATA_DIR="${DINO_DATA_DIR:-$HOME/.gemini/antigravity-dino-data}"
mkdir -p "$DATA_DIR"

PYTHON_BIN="python3"
if [[ -x "/usr/bin/python3" ]]; then
  PYTHON_BIN="/usr/bin/python3"
elif command -v python3 >/dev/null 2>&1; then
  PYTHON_BIN="$(command -v python3)"
fi

EVENT_NAME="$(
  DINO_DATA_DIR="$DATA_DIR" "$PYTHON_BIN" -c '
import json, os, sys, time

data_dir = os.environ["DINO_DATA_DIR"]
state_path = os.path.join(data_dir, "state.json")
settings_path = os.path.join(data_dir, "settings.json")

raw = sys.stdin.read()
try:
    inp = json.loads(raw) if raw.strip() else {}
except Exception:
    inp = {}

event = inp.get("hookEventName", "")
tool_call = inp.get("toolCall") or {}
tool_name = tool_call.get("name", "")
tool_args = tool_call.get("args") or {}
conv_id = inp.get("conversationId", "")
now = int(time.time() * 1000)

try:
    with open(state_path, "r", encoding="utf-8") as f:
        prev = json.load(f)
except Exception:
    prev = {}

nxt = dict(prev)
changed = False

if event == "PreInvocation":
    same_conv = (
        prev.get("status") in ("thinking", "waiting_for_user")
        and prev.get("conversationId") == conv_id
        and prev.get("turnStartedAt")
    )
    nxt["status"] = "thinking"
    nxt["updatedAt"] = now
    nxt["turnStartedAt"] = prev["turnStartedAt"] if same_conv else now
    nxt["conversationId"] = conv_id or prev.get("conversationId", "")
    nxt["invocationNum"] = inp.get("invocationNum", 1)
    nxt.pop("waitingReason", None)
    changed = True
elif event == "PreToolUse" and tool_name == "ask_question":
    nxt["status"] = "waiting_for_user"
    nxt["updatedAt"] = now
    nxt["conversationId"] = conv_id or prev.get("conversationId", "")
    nxt["waitingReason"] = "Antigravity asked you a question — your run is paused!"
    changed = True
elif (
    event == "PostToolUse"
    and tool_name in ("write_file", "edit_file")
    and isinstance(tool_args.get("ArtifactMetadata"), dict)
    and tool_args["ArtifactMetadata"].get("RequestFeedback") is True
):
    nxt["status"] = "waiting_for_user"
    nxt["updatedAt"] = now
    nxt["conversationId"] = conv_id or prev.get("conversationId", "")
    nxt["waitingReason"] = "Plan ready for your review — your run is paused!"
    changed = True
elif event == "PostToolUse":
    nxt["status"] = "thinking"
    nxt["updatedAt"] = now
    if not nxt.get("turnStartedAt"):
        nxt["turnStartedAt"] = now
    nxt["conversationId"] = conv_id or prev.get("conversationId", "")
    nxt.pop("waitingReason", None)
    changed = True
elif event == "Stop":
    nxt["status"] = "idle"
    nxt["updatedAt"] = now
    nxt["conversationId"] = conv_id or prev.get("conversationId", "")
    nxt["terminationReason"] = inp.get("terminationReason", "")
    nxt.pop("waitingReason", None)
    changed = True

if changed:
    tmp = f"{state_path}.tmp.{os.getpid()}"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(nxt, f)
    os.replace(tmp, state_path)

popup_enabled = True
try:
    with open(settings_path, "r", encoding="utf-8") as f:
        st = json.load(f)
    if isinstance(st.get("popupEnabled"), bool):
        popup_enabled = st["popupEnabled"]
except Exception:
    pass

sys.stdout.write(f"{event}|{1 if popup_enabled else 0}")
' 2>/dev/null || echo "unknown|0"
)"

EVENT="${EVENT_NAME%%|*}"
POPUP_ENABLED="${EVENT_NAME##*|}"

if [[ "$(uname -s)" == "Darwin" && "$EVENT" == "PreInvocation" && "$POPUP_ENABLED" == "1" ]]; then
  POPUP_BIN="$PLUGIN_DIR/bin/dino-popup"
  if [[ -x "$POPUP_BIN" ]]; then
    if ! pgrep -x "dino-popup" >/dev/null 2>&1; then
      nohup "$POPUP_BIN" --html "$PLUGIN_DIR/ui/popup.html" --data-dir "$DATA_DIR" </dev/null >/dev/null 2>&1 &
    fi
  fi
fi

if [[ "$EVENT" == "Stop" || "$EVENT" == "PreToolUse" ]]; then
  printf '{"decision":"allow"}\n'
else
  printf '{}\n'
fi
