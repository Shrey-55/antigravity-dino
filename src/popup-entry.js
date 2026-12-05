import { DinoGame } from './dino-engine.js';

const canvas = document.getElementById('dino-canvas');
const statusDot = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');
const timerEl = document.getElementById('elapsed');
const doneBanner = document.getElementById('done-banner');
const decisionBanner = document.getElementById('decision-banner');
const decisionSub = document.getElementById('decision-sub');
const soundBtn = document.getElementById('sound-btn');
const closeBtn = document.getElementById('close-btn');

let turnStartedAt = Date.now();
let isDone = false;
let soundEnabled = true;

function postNative(payload) {
  try {
    if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.dino) {
      window.webkit.messageHandlers.dino.postMessage(payload);
    }
  } catch {
    // Ignore when previewed outside WKWebView
  }
}

const game = new DinoGame(canvas, {
  highScore: 0,
  soundEnabled: true,
  onScoreCommit(score, highScore) {
    postNative({ type: 'saveScore', score, highScore });
  },
});

function updateSoundIcon() {
  soundBtn.textContent = soundEnabled ? '🔊' : '🔇';
  soundBtn.title = soundEnabled ? 'Mute sound' : 'Unmute sound';
}

soundBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  soundEnabled = !soundEnabled;
  game.setSoundEnabled(soundEnabled);
  updateSoundIcon();
  postNative({ type: 'toggleSound', enabled: soundEnabled });
});

closeBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  game.commitScoreIfNeeded();
  postNative({ type: 'dismiss' });
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') {
    e.preventDefault();
    game.commitScoreIfNeeded();
    postNative({ type: 'dismiss' });
  }
});

// Auto-pause if user clicks away (e.g., to approve a command dialog in Antigravity)
window.addEventListener('blur', () => {
  if (!game.hidden && !game.frozen && game.state === 'running' && !game.paused) {
    game.setPaused(true, 'PAUSED — CLICK OR PRESS SPACE TO RESUME');
  }
});

// Live elapsed wait timer
setInterval(() => {
  if (isDone) return;
  const secs = Math.max(0, Math.floor((Date.now() - turnStartedAt) / 1000));
  const mins = Math.floor(secs / 60);
  const rem = String(secs % 60).padStart(2, '0');
  timerEl.textContent = `${mins}:${rem}`;
}, 250);

// Native Swift -> JS callbacks
window.__onPopupShow = (payload = {}) => {
  isDone = false;
  doneBanner.classList.remove('visible');
  decisionBanner.classList.remove('visible');
  turnStartedAt = payload.turnStartedAt || Date.now();
  if (typeof payload.highScore === 'number') {
    game.setHighScore(payload.highScore);
  }
  if (typeof payload.soundEnabled === 'boolean') {
    soundEnabled = payload.soundEnabled;
    game.setSoundEnabled(soundEnabled);
    updateSoundIcon();
  }
  if (payload.isTest) {
    statusDot.className = 'dot test';
    statusText.textContent = 'Preview Mode (auto-closes soon)';
  } else {
    statusDot.className = 'dot thinking';
    statusText.textContent = 'Antigravity is thinking…';
  }
  game.setFrozen(false);
  game.setHidden(false);
  if (payload.resumed && game.state === 'running') {
    game.setPaused(true, 'RUN SAVED — PRESS SPACE TO RESUME');
  } else if (game.state === 'gameover') {
    game.resetToReady();
  }
  window.focus();
};

window.__onWaitingForUser = (reason) => {
  isDone = true;
  if (game.state === 'running') {
    game.setPaused(true, 'PAUSED FOR YOUR DECISION');
  }
  game.setFrozen(true);
  game.playDecisionChime();
  statusDot.className = 'dot decision';
  statusText.textContent = 'Waiting for your decision!';
  decisionSub.textContent = reason || 'Your Dino run is paused — returning you to Antigravity…';
  decisionBanner.classList.add('visible');
};

window.__onAgentDone = () => {
  isDone = true;
  game.commitScoreIfNeeded();
  game.setFrozen(true);
  game.playReadyChime();
  statusDot.className = 'dot done';
  statusText.textContent = 'Antigravity is ready!';
  doneBanner.classList.add('visible');
};

window.__onPopupHide = (preserveRun = false) => {
  if (preserveRun) {
    game.setHidden(true, true);
  } else {
    game.commitScoreIfNeeded();
    game.setHidden(true, false);
    game.resetToReady();
  }
  doneBanner.classList.remove('visible');
  decisionBanner.classList.remove('visible');
};

window.__applySettings = (payload = {}) => {
  if (typeof payload.highScore === 'number') {
    game.setHighScore(payload.highScore);
  }
  if (typeof payload.soundEnabled === 'boolean') {
    soundEnabled = payload.soundEnabled;
    game.setSoundEnabled(soundEnabled);
    updateSoundIcon();
  }
};

updateSoundIcon();
postNative({ type: 'ready' });
