import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
fs.mkdirSync(distDir, { recursive: true });

async function bundleJS(entryPath) {
  const result = await esbuild.build({
    entryPoints: [entryPath],
    bundle: true,
    minify: true,
    format: 'iife',
    target: ['es2022'],
    write: false,
  });
  return result.outputFiles[0].text;
}

function escapeInlineScript(code) {
  return code.replace(/<\/script>/gi, '<\\/script>');
}

// 1. Build Option 2: Native macOS WKWebView Floating Popup HTML
const popupJS = await bundleJS(path.join(rootDir, 'src/popup-entry.js'));
const popupHTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Antigravity Dino</title>
<style>
  * { box-sizing: border-box; user-select: none; -webkit-user-select: none; }
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
    background: #161b22;
    color: #e6edf3;
  }
  @media (prefers-color-scheme: light) {
    html, body { background: #f7f7f7; color: #1f2328; }
    .topbar { background: #ffffff; border-bottom-color: rgba(0,0,0,0.08); }
    .icon-btn:hover { background: rgba(0,0,0,0.06); }
    .hint { color: #656d76; }
  }
  .shell {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
  }
  .topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 34px;
    padding: 0 10px 0 12px;
    background: #0d1117;
    border-bottom: 1px solid rgba(255,255,255,0.08);
    font-size: 12px;
    font-weight: 500;
    cursor: grab;
  }
  .topbar-left {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #f59e0b;
    flex-shrink: 0;
  }
  .dot.thinking {
    background: #f59e0b;
    box-shadow: 0 0 8px rgba(245, 158, 11, 0.75);
    animation: pulse 1.2s ease-in-out infinite;
  }
  .dot.done {
    background: #22c55e;
    box-shadow: 0 0 8px rgba(34, 197, 94, 0.8);
  }
  .dot.decision {
    background: #f59e0b;
    box-shadow: 0 0 8px rgba(245, 158, 11, 0.9);
  }
  .dot.test {
    background: #38bdf8;
    box-shadow: 0 0 8px rgba(56, 189, 248, 0.8);
  }
  @keyframes pulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: 0.45; transform: scale(0.82); }
  }
  #elapsed {
    font-variant-numeric: tabular-nums;
    opacity: 0.6;
    font-size: 11px;
  }
  .topbar-right {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .hint {
    font-size: 10.5px;
    opacity: 0.55;
    margin-right: 4px;
  }
  .icon-btn {
    border: none;
    background: transparent;
    color: inherit;
    width: 24px;
    height: 24px;
    border-radius: 6px;
    cursor: pointer;
    display: grid;
    place-items: center;
    font-size: 12px;
    padding: 0;
  }
  .icon-btn:hover { background: rgba(255,255,255,0.12); }
  .stage {
    position: relative;
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
  }
  #dino-canvas {
    width: 100%;
    height: 100%;
    display: block;
    cursor: pointer;
  }
  .done-banner {
    position: absolute;
    inset: 0;
    background: rgba(22, 163, 74, 0.9);
    color: #fff;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.14s ease;
    font-weight: 700;
    font-size: 16px;
    letter-spacing: -0.01em;
  }
  .done-banner.visible { opacity: 1; }
  .done-sub { font-size: 12px; font-weight: 500; opacity: 0.9; }
  .decision-banner {
    position: absolute;
    inset: 0;
    background: rgba(217, 119, 6, 0.93);
    color: #fff;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 4px;
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.14s ease;
    font-weight: 700;
    font-size: 15px;
    letter-spacing: -0.01em;
    text-align: center;
    padding: 0 16px;
  }
  .decision-banner.visible { opacity: 1; }
</style>
</head>
<body>
  <div class="shell">
    <div class="topbar">
      <div class="topbar-left">
        <span id="status-dot" class="dot thinking"></span>
        <span id="status-text">Antigravity is thinking…</span>
        <span id="elapsed">0:00</span>
      </div>
      <div class="topbar-right">
        <span class="hint">Space jump · ↓ duck · P pause · Esc hide</span>
        <button id="sound-btn" class="icon-btn" title="Mute sound">🔊</button>
        <button id="close-btn" class="icon-btn" title="Hide for this turn (Esc)">✕</button>
      </div>
    </div>
    <div class="stage">
      <canvas id="dino-canvas"></canvas>
      <div id="done-banner" class="done-banner">
        <div>✓ Antigravity is done!</div>
        <div class="done-sub">Returning you to your chat…</div>
      </div>
      <div id="decision-banner" class="decision-banner">
        <div>⏸ Antigravity needs your decision!</div>
        <div id="decision-sub" class="done-sub">Your Dino run is paused — returning you to Antigravity…</div>
      </div>
    </div>
  </div>
  <script>${escapeInlineScript(popupJS)}</script>
</body>
</html>`;

fs.writeFileSync(path.join(distDir, 'popup.html'), popupHTML, 'utf8');

// 2. Build Option 3: Antigravity MCP App Side Pane Single-File HTML
const mcpAppJS = await bundleJS(path.join(rootDir, 'src/mcp-app-entry.js'));
const mcpAppHTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Antigravity Dino</title>
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    background: var(--color-background-primary, #161b22);
    color: var(--color-text-primary, #e6edf3);
    font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
    font-size: 13px;
  }
  .container {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px;
    max-width: 720px;
    margin: 0 auto;
    min-height: 100%;
  }
  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }
  .pill {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 5px 11px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 600;
    background: var(--color-background-secondary, rgba(127,127,127,0.14));
    border: 1px solid var(--color-border-primary, rgba(127,127,127,0.22));
  }
  .pill .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #22c55e;
  }
  .pill.thinking .dot {
    background: #f59e0b;
    box-shadow: 0 0 8px rgba(245, 158, 11, 0.7);
    animation: pulse 1.2s ease-in-out infinite;
  }
  @keyframes pulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.4; }
  }
  .hi-badge {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 12px;
    color: var(--color-text-secondary, #8b949e);
  }
  .stage-card {
    position: relative;
    border-radius: 12px;
    overflow: hidden;
    border: 1px solid var(--color-border-primary, rgba(127,127,127,0.25));
    background: var(--color-background-secondary, #0d1117);
  }
  #dino-canvas {
    width: 100%;
    aspect-ratio: 600 / 170;
    display: block;
    cursor: pointer;
  }
  .ready-overlay {
    position: absolute;
    inset: 0;
    background: rgba(15, 23, 42, 0.84);
    backdrop-filter: blur(3px);
    color: #fff;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.18s ease;
    text-align: center;
    padding: 12px;
  }
  .ready-overlay.visible {
    opacity: 1;
    pointer-events: auto;
  }
  .ready-title {
    font-size: 16px;
    font-weight: 700;
    color: #4ade80;
  }
  .ready-sub {
    font-size: 12px;
    opacity: 0.85;
  }
  .btn-ghost {
    margin-top: 2px;
    border: 1px solid rgba(255,255,255,0.28);
    background: rgba(255,255,255,0.1);
    color: #fff;
    border-radius: 8px;
    padding: 5px 12px;
    font-size: 11.5px;
    font-weight: 600;
    cursor: pointer;
  }
  .btn-ghost:hover { background: rgba(255,255,255,0.18); }
  .controls-hint {
    font-size: 11.5px;
    color: var(--color-text-secondary, #8b949e);
    display: flex;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }
  .settings-card {
    border-radius: 12px;
    border: 1px solid var(--color-border-primary, rgba(127,127,127,0.22));
    background: var(--color-background-secondary, rgba(127,127,127,0.06));
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .settings-title {
    font-size: 11.5px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--color-text-secondary, #8b949e);
  }
  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .row label {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .row .desc {
    font-size: 11px;
    color: var(--color-text-secondary, #8b949e);
  }
  select {
    background: var(--color-background-primary, #161b22);
    color: var(--color-text-primary, #e6edf3);
    border: 1px solid var(--color-border-primary, rgba(127,127,127,0.35));
    border-radius: 7px;
    padding: 4px 8px;
    font-size: 12px;
  }
  input[type="checkbox"] {
    width: 16px;
    height: 16px;
    accent-color: #22c55e;
    cursor: pointer;
  }
  .btn-primary {
    border: 1px solid var(--color-border-primary, rgba(127,127,127,0.35));
    background: var(--color-background-primary, #1f2937);
    color: var(--color-text-primary, #e6edf3);
    border-radius: 8px;
    padding: 7px 12px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    width: 100%;
  }
  .btn-primary:hover { filter: brightness(1.08); }
  .btn-primary:disabled { opacity: 0.6; cursor: default; }
</style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div id="status-pill" class="pill idle">
        <span class="dot"></span>
        <span id="status-text">Antigravity is ready</span>
        <span id="elapsed"></span>
      </div>
      <div class="hi-badge">BEST <span id="high-score-val">00000</span></div>
    </div>

    <div class="stage-card">
      <canvas id="dino-canvas"></canvas>
      <div id="ready-overlay" class="ready-overlay">
        <div class="ready-title">✓ Antigravity is done — back to work!</div>
        <div id="ready-score" class="ready-sub"></div>
        <button id="keep-playing-btn" class="btn-ghost">Keep playing anyway</button>
      </div>
    </div>

    <div class="controls-hint">
      <span><strong>Space / ↑ / Click</strong> to jump · <strong>↓</strong> to duck / fast-fall</span>
      <span>Auto-unlocks next turn</span>
    </div>

    <div class="settings-card">
      <div class="settings-title">Settings (Shared with Floating Popup)</div>

      <div class="row">
        <label for="popup-toggle">
          <span>Auto-Open Floating Popup (Option 2)</span>
          <span class="desc">Pops up over Antigravity while thinking &amp; closes on finish</span>
        </label>
        <input id="popup-toggle" type="checkbox" checked />
      </div>

      <div class="row">
        <label for="delay-select">
          <span>Popup Delay</span>
          <span class="desc">Skip popup on super-quick replies</span>
        </label>
        <select id="delay-select">
          <option value="0">Instant (0s)</option>
          <option value="1500" selected>1.5 seconds</option>
          <option value="3000">3 seconds</option>
        </select>
      </div>

      <div class="row">
        <label for="position-select">
          <span>Floating Popup Position</span>
        </label>
        <select id="position-select">
          <option value="bottom-right" selected>Bottom-Right</option>
          <option value="center">Center</option>
          <option value="top-right">Top-Right</option>
        </select>
      </div>

      <div class="row">
        <label for="autofreeze-toggle">
          <span>Auto-Pause Side Pane When Done</span>
          <span class="desc">Freezes this game when Antigravity finishes so you notice</span>
        </label>
        <input id="autofreeze-toggle" type="checkbox" checked />
      </div>

      <div class="row">
        <label for="sound-toggle">
          <span>8-Bit Sound Effects &amp; Ready Chime</span>
        </label>
        <input id="sound-toggle" type="checkbox" checked />
      </div>

      <button id="test-popup-btn" class="btn-primary">Preview Floating Popup (10s)</button>
    </div>
  </div>
  <script>${escapeInlineScript(mcpAppJS)}</script>
</body>
</html>`;

fs.writeFileSync(path.join(distDir, 'mcp-app.html'), mcpAppHTML, 'utf8');
console.log('Built dist/popup.html and dist/mcp-app.html');
