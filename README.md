# 🦖 Antigravity Dino

**Stop reaching for your phone while your AI agent thinks.**

Antigravity Dino is a global [Google Antigravity](https://antigravity.google) plugin that pops up the classic Chrome Dino runner while Antigravity is thinking — and **automatically disappears the instant it finishes** so you snap straight back to work.

Built for fidgety & ADHD brains who just need a 10-second dopamine bridge instead of falling into a 20-minute phone scroll.

---

## ✨ Highlights

### 1. Native macOS Floating Popup *(Primary Experience — Auto-Open, Auto-Pause & Auto-Close)*
- Uses Antigravity lifecycle hooks (`PreInvocation`, `PreToolUse`, `PostToolUse`, `Stop`) + a lightweight compiled Swift `WKWebView` panel.
- Automatically floats over Antigravity when a turn takes longer than your configured delay (default: **1.5s**, so quick replies never flash).
- **Auto-pauses when Antigravity needs your decision:** when Antigravity asks a question or requests plan feedback, your Dino run is **paused in place** (score & obstacles saved!), the popup chimes and hides to return focus to Antigravity, and it pops right back up paused where you left off once you answer.
- **Auto-pauses on focus loss:** clicking back into Antigravity (e.g., to approve a command prompt) automatically pauses your run so you never crash into a cactus.
- The millisecond Antigravity finishes, it saves your high score, flashes **"✓ Antigravity is done!"**, fades out, and returns keyboard focus directly to Antigravity.
- Lives quietly as a **🦖** icon in your macOS menu bar with quick toggles for delay, position, sound, and preview.

### 2. Optional Built-In Side Pane *(MCP App — macOS / Linux / Windows)*
- Never pops up unless you open it from the side pane **`+` menu → Dino Game** (or the left sidebar).
- Works as an optional companion settings UI + cross-platform fallback on Linux/Windows, with live thinking/decision/done sync and shared high scores.

---

## 🚀 Quick Install (1 Command)

> **Requirements:** Node.js 18+ (and Xcode Command Line Tools on macOS if you want the native floating popup — run `xcode-select --install` if you don't already have `swiftc`).

```bash
curl -fsSL https://raw.githubusercontent.com/Shrey-55/antigravity-dino/main/install.sh | bash
```

Antigravity automatically discovers plugins in `~/.gemini/config/plugins/` — **no restart required**, and it works across **all projects and workspaces**.

### Manual Install
```bash
git clone https://github.com/Shrey-55/antigravity-dino.git ~/.gemini/config/plugins/antigravity-dino
cd ~/.gemini/config/plugins/antigravity-dino
./install.sh
```

---

## 🎮 Controls

| Key / Action | Effect |
| :--- | :--- |
| `Space` / `↑` / `W` / Click | Start game, jump *(hold for higher arc)*, or resume when paused |
| `↓` / `S` | Duck under pterodactyls / fast-fall mid-air |
| `P` | Pause / resume manually |
| `Esc` *(floating popup)* | Dismiss for the rest of the current turn |

---

## ⚙️ Customization & Toggles

You can adjust everything from either the **🦖 macOS menu bar icon** or the **Dino Game side pane**:
- **Auto-Open Floating Popup:** On / Off
- **Popup Delay:** `Instant (0s)`, `1.5 seconds`, `3 seconds`
- **Popup Position:** `Bottom-Right`, `Center`, `Top-Right`
- **Auto-Pause Side Pane When Done:** On / Off
- **8-Bit Sound Effects & Ready Chime:** On / Off

You can also disable the entire plugin anytime in Antigravity under **Customizations → Antigravity Dino**.

---

## 🔧 How It Works

1. **`hooks.json`** runs `scripts/hook.sh` on `PreInvocation` and `Stop`, atomically writing `"thinking"` / `"idle"` state to `~/.gemini/antigravity-dino-data/state.json` (~70ms, non-blocking).
2. **`bin/dino-popup`** (compiled from `src/dino-popup.swift`) watches `state.json` with 0% idle CPU, opens a floating `NSPanel` after the configured delay, and fades out + restores focus to Antigravity when `"idle"` arrives.
3. **`src/mcp-server.mjs`** serves the bundled single-file MCP App (`ui://antigravity-dino/app.html`) to Antigravity's side pane & sidebar, sharing `settings.json` and high scores with the floating popup.

---

## 🗑️ Uninstall

```bash
~/.gemini/config/plugins/antigravity-dino/uninstall.sh
```
*(Pass `--purge-data` to also remove your saved high scores in `~/.gemini/antigravity-dino-data`.)*

---

## 📄 License

MIT
