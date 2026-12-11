(function () {
  const { DinoGame, StroopMode, MathMode, FidgetMode, BreatheMode, ChessMode } = window.AntigravityDino;

  const canvas = document.getElementById('dino-canvas');
  const statusDot = document.getElementById('status-dot');
  const statusText = document.getElementById('status-text');
  const timerEl = document.getElementById('elapsed');
  const doneBanner = document.getElementById('done-banner');
  const decisionBanner = document.getElementById('decision-banner');
  const decisionSub = document.getElementById('decision-sub');
  const postureToast = document.getElementById('posture-toast');
  const soundBtn = document.getElementById('sound-btn');
  const closeBtn = document.getElementById('close-btn');
  const modeBtns = Array.from(document.querySelectorAll('.mode-btn'));
  const panes = {
    dino: document.getElementById('pane-dino'),
    chess: document.getElementById('pane-chess'),
    stroop: document.getElementById('pane-stroop'),
    math: document.getElementById('pane-math'),
    fidget: document.getElementById('pane-fidget'),
    breathe: document.getElementById('pane-breathe'),
  };

  const MODE_ORDER = ['dino', 'chess', 'stroop', 'math', 'fidget', 'breathe'];
  let activeMode = 'dino';
  let turnStartedAt = Date.now();
  let isDone = false;
  let isHidden = true;
  let soundEnabled = true;
  let postureReminder = true;
  let postureTimer = null;

  const POSTURE_CUES = [
    '🪑 Sit tall · drop your shoulders',
    '🪑 Posture check · straighten your back',
    '🪑 Unclench your jaw · relax shoulders',
    '🪑 Chin back · sit up straight',
    '🪑 Quick posture reset · shoulders down',
  ];

  function maybeShowPostureToast() {
    if (postureTimer) {
      clearTimeout(postureTimer);
      postureTimer = null;
    }
    postureToast.classList.remove('visible');
    if (!postureReminder || Math.random() >= 0.5) return;

    postureToast.textContent = POSTURE_CUES[Math.floor(Math.random() * POSTURE_CUES.length)];
    requestAnimationFrame(() => postureToast.classList.add('visible'));
    postureTimer = setTimeout(() => {
      postureToast.classList.remove('visible');
      postureTimer = null;
    }, 3800);
  }

  function postNative(payload) {
    try {
      if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.dino) {
        window.webkit.messageHandlers.dino.postMessage(payload);
      }
    } catch {}
  }

  const getSound = () => soundEnabled;

  const dino = new DinoGame(canvas, {
    highScore: 0,
    soundEnabled: true,
    onScoreCommit(score, highScore) {
      postNative({ type: 'saveScore', score, highScore });
    },
  });

  const chess = new ChessMode(panes.chess, getSound, postNative);

  const controllers = {
    dino,
    chess,
    stroop: new StroopMode(panes.stroop, getSound),
    math: new MathMode(panes.math, getSound),
    fidget: new FidgetMode(panes.fidget, getSound),
    breathe: new BreatheMode(panes.breathe, getSound),
  };

  function setMode(mode, persist = true) {
    if (!MODE_ORDER.includes(mode)) mode = 'dino';
    activeMode = mode;
    for (const id of MODE_ORDER) {
      const on = id === mode;
      panes[id].classList.toggle('active', on);
      controllers[id].setActive(on && !isHidden);
    }
    modeBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === mode);
    });
    if (persist) postNative({ type: 'setMode', mode });
  }

  function updateSoundIcon() {
    soundBtn.textContent = soundEnabled ? '🔊' : '🔇';
    soundBtn.title = soundEnabled ? 'Mute sound' : 'Unmute sound';
  }

  modeBtns.forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      btn.blur();
      setMode(btn.dataset.mode, true);
    });
  });

  soundBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    soundBtn.blur();
    soundEnabled = !soundEnabled;
    dino.setSoundEnabled(soundEnabled);
    updateSoundIcon();
    postNative({ type: 'toggleSound', enabled: soundEnabled });
  });

  closeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    dino.commitScoreIfNeeded();
    postNative({ type: 'dismiss' });
  });

  window.addEventListener('keydown', (e) => {
    if (isHidden) return;
    if (e.code === 'Escape') {
      e.preventDefault();
      if (activeMode === 'chess' && chess.drawerEl && chess.drawerEl.classList.contains('open')) {
        chess.drawerEl.classList.remove('open');
        return;
      }
      dino.commitScoreIfNeeded();
      postNative({ type: 'dismiss' });
      return;
    }
    if (e.code === 'Tab') {
      e.preventDefault();
      const idx = MODE_ORDER.indexOf(activeMode);
      const next = MODE_ORDER[(idx + (e.shiftKey ? MODE_ORDER.length - 1 : 1)) % MODE_ORDER.length];
      setMode(next, true);
      return;
    }
    controllers[activeMode].handleKeyDown(e);
  });

  window.addEventListener('keyup', (e) => {
    if (isHidden) return;
    controllers[activeMode].handleKeyUp(e);
  });

  // Auto-pause Dino if user clicks back into Antigravity (e.g. to click Allow)
  window.addEventListener('blur', () => {
    if (!isHidden && !dino.frozen && activeMode === 'dino' && dino.state === 'running' && !dino.paused) {
      dino.setPaused(true, 'PAUSED — CLICK OR PRESS SPACE TO RESUME');
    }
  });

  setInterval(() => {
    if (isDone || isHidden) return;
    const secs = Math.max(0, Math.floor((Date.now() - turnStartedAt) / 1000));
    const mins = Math.floor(secs / 60);
    const rem = String(secs % 60).padStart(2, '0');
    timerEl.textContent = `${mins}:${rem}`;
  }, 250);

  // Native Swift -> JS callbacks
  window.__onPopupShow = (payload = {}) => {
    isDone = false;
    isHidden = false;
    doneBanner.classList.remove('visible');
    decisionBanner.classList.remove('visible');
    turnStartedAt = payload.turnStartedAt || Date.now();
    if (typeof payload.highScore === 'number') dino.setHighScore(payload.highScore);
    if (typeof payload.soundEnabled === 'boolean') {
      soundEnabled = payload.soundEnabled;
      dino.setSoundEnabled(soundEnabled);
      updateSoundIcon();
    }
    if (typeof payload.postureReminder === 'boolean') {
      postureReminder = payload.postureReminder;
    }
    if (Array.isArray(payload.chessThemes) || typeof payload.chessEloRange === 'string') {
      chess.applyFilterSettings(payload.chessThemes, payload.chessEloRange);
    }
    if (payload.mode && MODE_ORDER.includes(payload.mode)) {
      activeMode = payload.mode;
    }
    if (payload.isTest) {
      statusDot.className = 'dot test';
      statusText.textContent = 'Free Play';
    } else {
      statusDot.className = 'dot thinking';
      statusText.textContent = 'Thinking…';
    }

    for (const id of MODE_ORDER) controllers[id].setFrozen(false);
    dino.setHidden(false);
    setMode(activeMode, false);

    if (payload.resumed && activeMode === 'dino' && dino.state === 'running') {
      dino.setPaused(true, 'RUN SAVED — PRESS SPACE TO RESUME');
    } else if (dino.state === 'gameover') {
      dino.resetToReady();
    }
    if (!payload.resumed) {
      maybeShowPostureToast();
    }
    window.focus();
  };

  window.__onWaitingForUser = (reason) => {
    isDone = true;
    if (dino.state === 'running') dino.setPaused(true, 'PAUSED FOR YOUR DECISION');
    for (const id of MODE_ORDER) controllers[id].setFrozen(true);
    dino.playDecisionChime();
    statusDot.className = 'dot decision';
    statusText.textContent = 'Decision needed';
    decisionSub.textContent = reason || 'Paused — returning you to Antigravity…';
    decisionBanner.classList.add('visible');
  };

  window.__onAgentDone = () => {
    isDone = true;
    dino.commitScoreIfNeeded();
    for (const id of MODE_ORDER) controllers[id].setFrozen(true);
    dino.playReadyChime();
    statusDot.className = 'dot done';
    statusText.textContent = 'Ready!';
    doneBanner.classList.add('visible');
  };

  window.__onPopupHide = (preserveRun = false) => {
    isHidden = true;
    for (const id of MODE_ORDER) controllers[id].setActive(false);
    if (preserveRun) {
      dino.setHidden(true, true);
    } else {
      dino.commitScoreIfNeeded();
      dino.setHidden(true, false);
      dino.resetToReady();
    }
    doneBanner.classList.remove('visible');
    decisionBanner.classList.remove('visible');
    postureToast.classList.remove('visible');
    if (postureTimer) {
      clearTimeout(postureTimer);
      postureTimer = null;
    }
  };

  window.__applySettings = (payload = {}) => {
    if (typeof payload.highScore === 'number') dino.setHighScore(payload.highScore);
    if (typeof payload.soundEnabled === 'boolean') {
      soundEnabled = payload.soundEnabled;
      dino.setSoundEnabled(soundEnabled);
      updateSoundIcon();
    }
    if (typeof payload.postureReminder === 'boolean') {
      postureReminder = payload.postureReminder;
    }
    if (Array.isArray(payload.chessThemes) || typeof payload.chessEloRange === 'string') {
      chess.applyFilterSettings(payload.chessThemes, payload.chessEloRange);
    }
    if (payload.mode && MODE_ORDER.includes(payload.mode)) {
      setMode(payload.mode, false);
    }
  };

  window.__enqueueChessPuzzles = (puzzles, replace = false) => {
    chess.enqueuePuzzles(puzzles, replace);
  };

  updateSoundIcon();
  setMode('dino', false);
  postNative({ type: 'ready' });
})();
