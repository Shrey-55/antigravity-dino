# 🦖 Antigravity Dino

**Stop reaching for your phone while your AI agent thinks.**

Antigravity Dino is a **zero-dependency** macOS plugin for [Google Antigravity](https://antigravity.google) that pops up a minimalist floating fidget window while Antigravity is thinking — **auto-pauses when it needs your decision**, and **automatically vanishes the instant it finishes** so you snap straight back to work.

Built for fidgety & ADHD brains: zero npm, zero sunk-cost progression, keyboard-first, and designed to keep your brain sharp instead of rotting on your phone.

---

## ✨ 6 Minimalist Modes (`Tab` to Cycle)

- **🦖 Dino Runner** — Calmer, steady-palette Chrome Dino (no jarring color flashes, smooth speed ramp, persistent high score).
- **♟️ Chess Puzzles** — Back-to-back tactical puzzles (filtered to **Back Rank** & **Fork** by default, with a hidden `⚙` filter button for themes like Pin, Skewer, Mate in 1/2, Chess.com, and ELO brackets). Auto-resizing board, legal move indicators, `H` for hint, `N` for next.
- **🎨 Color Clash (Stroop Reflex)** — Tap the *ink color*, not the word (`1–4` or `R/B/G/Y`). Great for attention switching.
- **🔢 Quick Math / Dev Sprint** — Snappy mental math or **Dev Mode** (`2^n`, hex `0x1F`, binary `0b10110`) — type the actual number directly (auto-advances when right!).
- **🫧 Clicky Grid** — Tactile bubble-wrap / mechanical-switch board. Press *any key* or drag to pop — zero rules, zero score, keeps hands busy while your brain stays on your task.
- **🌬️ Breathe Orb** — Calm 4-4-4-4 box breathing ring. Hold `Space` to breathe along during longer waits.

---

## 🎯 Smart Lifecycle Behavior

- **Auto-Open:** Floats over Antigravity when a turn takes longer than your delay (default **1.5s**, so quick replies never flash).
- **Auto-Pause for Decisions:** When Antigravity asks a question (`ask_question`) or requests plan feedback, your Dino run is **paused in place**, the popup chimes and hides to return focus, and pops right back up where you left off once you answer.
- **Auto-Hide When You Switch Focus or Keep Typing:** Clicking into another project tab/app hides the popup for that turn, and if you start typing right after submitting a prompt, it skips opening so it never interrupts your typing. Press **`⌃⌥D`** anytime to summon it back.
- **Auto-Close When Done:** The instant `Stop` fires, it saves your high score, flashes **"✓ Antigravity is done!"**, fades out, and returns focus to Antigravity.
- **Occasional Posture Reminders (~50%):** Half the time the popup opens, a subtle non-blocking pill gently reminds you to sit tall and relax your shoulders (toggleable from the 🦖 menu bar).

---

## 🚀 Quick Install (1 Command, Zero Dependencies)

> **Requirements:** macOS + Xcode Command Line Tools (`swiftc` & `python3` — no Node.js or npm needed!).

```bash
curl -fsSL https://raw.githubusercontent.com/Shrey-55/antigravity-dino/main/install.sh | bash
```

Works globally across **all projects and workspaces** with no restart required.

---

## 🎮 Controls

| Key / Action | Effect |
| :--- | :--- |
| `⌃⌥D` *(Ctrl+Option+D)* | Summon / toggle the popup anytime (even after clicking away) |
| `Tab` / `Shift+Tab` | Cycle between the 6 modes |
| `Space` / `↑` / `↓` | Dino jump / duck · Breathe hold |
| Click / `H` / `N` | Move pieces, Hint, Next puzzle in Chess mode |
| `1–4` / `R,B,G,Y` | Answer in Color Clash |
| `0–9` / `Backspace` / `Enter` | Type answer directly in Quick Math |
| Any key / Drag | Pop bubbles in Clicky Grid |
| `P` | Pause / resume Dino manually |
| `Esc` | Dismiss popup for the rest of the current turn |

Click the **🦖** icon in your macOS menu bar anytime to **Show / Hide Popup (`⌃⌥D`)**, toggle auto-popup, **Hide on Click Away**, or **Posture Reminders (~50%)**, or adjust delay (`0s`, `1.5s`, `3s`), position (`Bottom-Right`, `Center`, `Top-Right`), and sound.

---

## 🗑️ Uninstall

```bash
~/.gemini/config/plugins/antigravity-dino/uninstall.sh
```
*(Pass `--purge-data` to also remove saved high scores/settings in `~/.gemini/antigravity-dino-data`.)*

---

## 📄 License

MIT
