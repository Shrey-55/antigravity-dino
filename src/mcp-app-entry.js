import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import { DinoGame } from './dino-engine.js';

const canvas = document.getElementById('dino-canvas');
const statusPill = document.getElementById('status-pill');
const statusText = document.getElementById('status-text');
const elapsedEl = document.getElementById('elapsed');
const readyOverlay = document.getElementById('ready-overlay');
const readyScoreEl = document.getElementById('ready-score');
const keepPlayingBtn = document.getElementById('keep-playing-btn');
const highScoreEl = document.getElementById('high-score-val');

const popupToggle = document.getElementById('popup-toggle');
const delaySelect = document.getElementById('delay-select');
const positionSelect = document.getElementById('position-select');
const soundToggle = document.getElementById('sound-toggle');
const testPopupBtn = document.getElementById('test-popup-btn');
const autoFreezeToggle = document.getElementById('autofreeze-toggle');

const app = new App({ name: 'Antigravity Dino', version: '1.0.0' }, {});

let currentStatus = 'idle';
let turnStartedAt = 0;
let autoFreezeOnDone = true;
let userUnlockedIdle = false;
let pollInFlight = false;
let settings = {
  popupEnabled: true,
  popupDelayMs: 1500,
  popupPosition: 'bottom-right',
  soundEnabled: true,
  highScore: 0,
};

const game = new DinoGame(canvas, {
  highScore: 0,
  soundEnabled: true,
  onScoreCommit(score, highScore) {
    highScoreEl.textContent = String(highScore).padStart(5, '0');
    callServer('dino_save_score', { score, highScore });
  },
});

async function callServer(name, args = {}) {
  try {
    const caps = app.getHostCapabilities();
    if (!caps || !caps.serverTools) return null;
    const res = await app.callServerTool({ name, arguments: args });
    return res && res.structuredContent ? res.structuredContent : null;
  } catch {
    return null;
  }
}

function applyThemeFromContext(ctx) {
  if (!ctx) return;
  if (ctx.theme) {
    applyDocumentTheme(ctx.theme);
    document.documentElement.dataset.theme = ctx.theme;
  }
  if (ctx.styles && ctx.styles.variables) {
    applyHostStyleVariables(ctx.styles.variables);
  }
  game.render();
}

function syncSettingsUI(s) {
  if (!s) return;
  settings = { ...settings, ...s };
  if (typeof settings.highScore === 'number') {
    game.setHighScore(settings.highScore);
    highScoreEl.textContent = String(Math.max(game.highScore, settings.highScore)).padStart(5, '0');
  }
  if (typeof settings.soundEnabled === 'boolean') {
    game.setSoundEnabled(settings.soundEnabled);
    soundToggle.checked = settings.soundEnabled;
  }
  if (typeof settings.popupEnabled === 'boolean') {
    popupToggle.checked = settings.popupEnabled;
  }
  if (typeof settings.popupDelayMs === 'number') {
    delaySelect.value = String(settings.popupDelayMs);
  }
  if (typeof settings.popupPosition === 'string') {
    positionSelect.value = settings.popupPosition;
  }
}

function applyAgentState(st) {
  if (!st) return;
  const prevStatus = currentStatus;
  const now = Date.now();
  const isStale = st.updatedAt && now - st.updatedAt > 10 * 60 * 1000;
  const nextStatus =
    (st.status === 'thinking' || st.status === 'waiting_for_user') && !isStale
      ? st.status
      : 'idle';
  currentStatus = nextStatus;

  if (nextStatus === 'waiting_for_user') {
    statusPill.className = 'pill thinking';
    statusText.textContent = 'Waiting for your decision!';
    elapsedEl.textContent = '';
    if (prevStatus !== 'waiting_for_user') {
      if (game.state === 'running') {
        game.setPaused(true, st.waitingReason || 'PAUSED FOR YOUR DECISION');
      }
      game.playDecisionChime();
    }
    return;
  }

  if (nextStatus === 'thinking') {
    turnStartedAt = st.turnStartedAt || st.updatedAt || now;
    userUnlockedIdle = false;
    statusPill.className = 'pill thinking';
    statusText.textContent = 'Antigravity is thinking…';
    readyOverlay.classList.remove('visible');
    if (game.frozen) {
      game.setFrozen(false);
    }
    if (prevStatus === 'waiting_for_user' && game.state === 'running') {
      game.setPaused(true, 'RUN SAVED — PRESS SPACE TO RESUME');
    } else if (prevStatus !== 'thinking' && game.state === 'gameover') {
      game.resetToReady();
    }
  } else {
    statusPill.className = 'pill idle';
    statusText.textContent = 'Antigravity is ready';
    elapsedEl.textContent = '';

    // Transitioned from thinking -> idle!
    if (prevStatus === 'thinking' && autoFreezeOnDone && !userUnlockedIdle) {
      const ranScore = game.score;
      game.setFrozen(true);
      game.playReadyChime();
      readyScoreEl.textContent =
        ranScore > 0 ? `Score: ${ranScore} · High: ${game.highScore}` : `High Score: ${game.highScore}`;
      readyOverlay.classList.add('visible');
    }
  }
}

function applyPayload(data) {
  if (!data) return;
  if (data.settings) syncSettingsUI(data.settings);
  if (data.state) applyAgentState(data.state);
}

// Register handlers BEFORE connect()
app.ontoolinput = () => {};
app.ontoolresult = (result) => {
  if (result && result.structuredContent) {
    applyPayload(result.structuredContent);
  }
};
app.onhostcontextchanged = (ctx) => {
  applyThemeFromContext(ctx);
};

// UI controls
keepPlayingBtn.addEventListener('click', () => {
  userUnlockedIdle = true;
  readyOverlay.classList.remove('visible');
  game.setFrozen(false);
  if (game.state === 'gameover') game.resetToReady();
});

popupToggle.addEventListener('change', async () => {
  const res = await callServer('dino_update_settings', {
    popupEnabled: popupToggle.checked,
  });
  if (res && res.settings) syncSettingsUI(res.settings);
});

delaySelect.addEventListener('change', async () => {
  const res = await callServer('dino_update_settings', {
    popupDelayMs: Number(delaySelect.value),
  });
  if (res && res.settings) syncSettingsUI(res.settings);
});

positionSelect.addEventListener('change', async () => {
  const res = await callServer('dino_update_settings', {
    popupPosition: positionSelect.value,
  });
  if (res && res.settings) syncSettingsUI(res.settings);
});

soundToggle.addEventListener('change', async () => {
  game.setSoundEnabled(soundToggle.checked);
  const res = await callServer('dino_update_settings', {
    soundEnabled: soundToggle.checked,
  });
  if (res && res.settings) syncSettingsUI(res.settings);
});

autoFreezeToggle.addEventListener('change', () => {
  autoFreezeOnDone = autoFreezeToggle.checked;
  if (!autoFreezeOnDone) {
    readyOverlay.classList.remove('visible');
    game.setFrozen(false);
  }
});

testPopupBtn.addEventListener('click', async () => {
  testPopupBtn.disabled = true;
  testPopupBtn.textContent = 'Launching popup…';
  await callServer('dino_test_popup', { durationSec: 10 });
  setTimeout(() => {
    testPopupBtn.disabled = false;
    testPopupBtn.textContent = 'Preview Floating Popup (10s)';
  }, 1500);
});

// Live elapsed timer when thinking
setInterval(() => {
  if (currentStatus !== 'thinking' || !turnStartedAt) return;
  const secs = Math.max(0, Math.floor((Date.now() - turnStartedAt) / 1000));
  const mins = Math.floor(secs / 60);
  const rem = String(secs % 60).padStart(2, '0');
  elapsedEl.textContent = `${mins}:${rem}`;
}, 250);

// Poll server for hook state transitions
setInterval(async () => {
  if (pollInFlight) return;
  pollInFlight = true;
  try {
    const data = await callServer('dino_get_state', {});
    if (data) applyPayload(data);
  } finally {
    pollInFlight = false;
  }
}, 450);

// Connect to Antigravity host
(async () => {
  try {
    await app.connect();
    applyThemeFromContext(app.getHostContext());
    const initial = await callServer('dino_get_state', {});
    if (initial) applyPayload(initial);
  } catch {
    // Allow standalone preview
  }
})();
