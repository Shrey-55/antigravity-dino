// Faithful, delta-time Chrome Dino game engine (100% self-contained, zero external assets).
// Works in both the macOS WKWebView floating popup (Option 2) and the Antigravity MCP App side pane (Option 3).

export class DinoGame {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.options = options;

    this.width = 600;
    this.height = 170;
    this.groundY = 142;

    // Responsive HiDPI canvas scaling
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = this.width * this.dpr;
    this.canvas.height = this.height * this.dpr;

    // Game state: 'ready' | 'running' | 'gameover'
    this.state = 'ready';
    this.paused = false;
    this.pauseMessage = '';
    this.frozen = false;
    this.freezeMessage = '';
    this.hidden = false;

    // Score & progression
    this.distance = 0;
    this.score = 0;
    this.highScore = Math.max(0, Number(options.highScore || 0));
    this.lastMilestone = 0;
    this.milestoneFlashTimer = 0;
    this.milestoneScore = 0;
    this.soundEnabled = options.soundEnabled !== false;

    // Speed & physics (tuned for 60fps reference, scaled by dt)
    this.baseSpeed = 6.2;
    this.maxSpeed = 14.5;
    this.speed = this.baseSpeed;
    this.gravity = 0.62;
    this.jumpVelocity = -11.4;

    // Dino state
    this.dino = {
      x: 46,
      y: this.groundY - 46,
      w: 42,
      h: 46,
      duckW: 56,
      duckH: 28,
      vy: 0,
      onGround: true,
      ducking: false,
      legFrame: 0,
      legTimer: 0,
      blinkTimer: 2.5,
      blinking: false,
    };

    // World entities
    this.obstacles = [];
    this.clouds = [];
    this.groundDots = [];
    this.stars = [];
    this.spawnTimer = 0;
    this.nightMix = 0; // 0 = day, 1 = night

    // Input state
    this.keys = { up: false, down: false };
    this.audioCtx = null;
    this.rafId = null;
    this.lastTime = 0;
    this.scoreCommittedForRun = false;

    this._initScenery();
    this._bindEvents();
    this.render();
    this._startLoop();
  }

  _initScenery() {
    this.clouds = [
      { x: 130, y: 36, speed: 0.5 },
      { x: 340, y: 24, speed: 0.4 },
      { x: 520, y: 44, speed: 0.55 },
    ];
    this.groundDots = [];
    for (let i = 0; i < 42; i++) {
      this.groundDots.push({
        x: Math.random() * this.width,
        y: this.groundY + 4 + Math.floor(Math.random() * 14),
        w: 2 + Math.floor(Math.random() * 6),
      });
    }
    this.stars = [];
    for (let i = 0; i < 14; i++) {
      this.stars.push({
        x: 30 + Math.random() * (this.width - 60),
        y: 16 + Math.random() * 56,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  _bindEvents() {
    this._onKeyDown = (e) => {
      if (this.hidden) return;
      // Don't hijack typing inside inputs/selects
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

      if (e.code === 'KeyP') {
        if (this.frozen || this.state !== 'running') return;
        e.preventDefault();
        this.setPaused(!this.paused, this.paused ? '' : 'PAUSED — PRESS SPACE OR P');
        return;
      }

      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        if (this.frozen) return;
        if (this.paused) {
          this.setPaused(false);
          return;
        }
        this.keys.up = true;
        this.triggerJumpOrStart();
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        if (this.frozen || this.paused) return;
        this.keys.down = true;
        if (this.state === 'running') {
          this.dino.ducking = true;
          if (!this.dino.onGround && this.dino.vy < 6) {
            this.dino.vy = 7.5; // crisp fast-fall
          }
        }
      }
    };

    this._onKeyUp = (e) => {
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        this.keys.up = false;
        // Variable jump height: releasing early trims upward velocity
        if (this.dino.vy < -5.5) {
          this.dino.vy = -5.5;
        }
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        this.keys.down = false;
        this.dino.ducking = false;
      }
    };

    this._onPointerDown = (e) => {
      if (this.frozen || this.hidden) return;
      e.preventDefault();
      if (this.paused) {
        this.setPaused(false);
        return;
      }
      this.triggerJumpOrStart();
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    this.canvas.addEventListener('pointerdown', this._onPointerDown);
  }

  destroy() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    this.canvas.removeEventListener('pointerdown', this._onPointerDown);
  }

  _ensureAudio() {
    if (!this.soundEnabled) return null;
    try {
      if (!this.audioCtx) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (AudioContext) this.audioCtx = new AudioContext();
      }
      if (this.audioCtx && this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
      return this.audioCtx;
    } catch {
      return null;
    }
  }

  _beep(freq, duration, type = 'square', gainVal = 0.045, delay = 0) {
    const ctx = this._ensureAudio();
    if (!ctx) return;
    try {
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(gainVal, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.01);
    } catch {
      // Ignore WebAudio autoplay restrictions
    }
  }

  playJumpSound() {
    this._beep(520, 0.075, 'square', 0.035);
  }

  playMilestoneSound() {
    this._beep(587.33, 0.07, 'square', 0.04, 0);
    this._beep(880, 0.14, 'square', 0.04, 0.08);
  }

  playCrashSound() {
    this._beep(180, 0.16, 'sawtooth', 0.045, 0);
    this._beep(120, 0.22, 'sawtooth', 0.04, 0.09);
  }

  playReadyChime() {
    this._beep(523.25, 0.09, 'triangle', 0.05, 0);
    this._beep(659.25, 0.09, 'triangle', 0.05, 0.08);
    this._beep(783.99, 0.16, 'triangle', 0.05, 0.16);
  }

  playDecisionChime() {
    this._beep(659.25, 0.08, 'triangle', 0.05, 0);
    this._beep(523.25, 0.12, 'triangle', 0.05, 0.09);
  }

  setPaused(paused, message = 'PAUSED — PRESS SPACE TO RESUME') {
    this.paused = Boolean(paused);
    this.pauseMessage = this.paused ? message : '';
    if (!this.paused) {
      this.lastTime = 0;
    }
    this.render();
  }

  setHighScore(score) {
    const num = Math.max(0, Math.floor(Number(score) || 0));
    if (num > this.highScore) {
      this.highScore = num;
    }
  }

  setSoundEnabled(enabled) {
    this.soundEnabled = Boolean(enabled);
  }

  setFrozen(frozen, message = '') {
    const wasFrozen = this.frozen;
    this.frozen = Boolean(frozen);
    this.freezeMessage = message;
    if (this.frozen && !wasFrozen) {
      this.commitScoreIfNeeded();
    }
    this.render();
  }

  setHidden(hidden, preserveRun = false) {
    this.hidden = Boolean(hidden);
    if (this.hidden) {
      if (!preserveRun) {
        this.commitScoreIfNeeded();
      } else if (this.state === 'running') {
        this.paused = true;
        this.pauseMessage = 'PAUSED — PRESS SPACE TO RESUME';
      }
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    } else {
      this.lastTime = 0;
      if (!this.rafId) this._startLoop();
    }
  }

  resetToReady() {
    this.commitScoreIfNeeded();
    this.state = 'ready';
    this.paused = false;
    this.pauseMessage = '';
    this.distance = 0;
    this.score = 0;
    this.lastMilestone = 0;
    this.milestoneFlashTimer = 0;
    this.speed = this.baseSpeed;
    this.obstacles = [];
    this.nightMix = 0;
    this.dino.y = this.groundY - this.dino.h;
    this.dino.vy = 0;
    this.dino.onGround = true;
    this.dino.ducking = false;
    this.keys.up = false;
    this.keys.down = false;
    this.scoreCommittedForRun = false;
    this.render();
  }

  triggerJumpOrStart() {
    if (this.state === 'ready') {
      this._startNewRun(true);
      return;
    }
    if (this.state === 'gameover') {
      this._startNewRun(true);
      return;
    }
    if (this.state === 'running' && this.dino.onGround) {
      this.dino.vy = this.jumpVelocity;
      this.dino.onGround = false;
      this.dino.ducking = false;
      this.playJumpSound();
    }
  }

  _startNewRun(withJump) {
    this.state = 'running';
    this.distance = 0;
    this.score = 0;
    this.lastMilestone = 0;
    this.milestoneFlashTimer = 0;
    this.speed = this.baseSpeed;
    this.obstacles = [];
    this.spawnTimer = 0.75;
    this.nightMix = 0;
    this.dino.y = this.groundY - this.dino.h;
    this.dino.vy = withJump ? this.jumpVelocity : 0;
    this.dino.onGround = !withJump;
    this.dino.ducking = false;
    this.scoreCommittedForRun = false;
    if (withJump) this.playJumpSound();
    if (this.options.onRunStart) this.options.onRunStart();
  }

  commitScoreIfNeeded() {
    if (this.scoreCommittedForRun || this.score <= 0) return;
    this.scoreCommittedForRun = true;
    const isNewHigh = this.score > this.highScore;
    if (isNewHigh) {
      this.highScore = this.score;
    }
    if (this.options.onScoreCommit) {
      this.options.onScoreCommit(this.score, this.highScore, isNewHigh);
    }
  }

  _startLoop() {
    const tick = (now) => {
      if (this.hidden) {
        this.rafId = null;
        return;
      }
      if (!this.lastTime) this.lastTime = now;
      const dtSec = Math.min((now - this.lastTime) / 1000, 0.05);
      this.lastTime = now;

      this.update(dtSec);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  update(dtSec) {
    const step = dtSec * 60; // normalized to 60fps

    // Idle eye blink in ready state
    if (this.state === 'ready') {
      this.dino.blinkTimer -= dtSec;
      if (this.dino.blinkTimer <= 0) {
        this.dino.blinking = !this.dino.blinking;
        this.dino.blinkTimer = this.dino.blinking ? 0.14 : 2.2 + Math.random() * 2.5;
      }
      return;
    }

    if (this.state !== 'running' || this.frozen || this.paused) return;

    // Speed ramp
    this.speed = Math.min(this.maxSpeed, this.baseSpeed + this.score * 0.0024);

    // Distance & score
    this.distance += this.speed * step * 0.16;
    const newScore = Math.floor(this.distance);
    if (newScore !== this.score) {
      this.score = newScore;
      if (this.score > this.highScore) {
        this.highScore = this.score;
      }
      const milestone = Math.floor(this.score / 100);
      if (milestone > this.lastMilestone && this.score >= 100) {
        this.lastMilestone = milestone;
        this.milestoneScore = milestone * 100;
        this.milestoneFlashTimer = 1.2;
        this.playMilestoneSound();
      }
    }

    if (this.milestoneFlashTimer > 0) {
      this.milestoneFlashTimer = Math.max(0, this.milestoneFlashTimer - dtSec);
    }

    // Day/night cycle every 700 pts (night lasts 240 pts)
    const cyclePos = this.score % 700;
    const targetNight = this.score >= 460 && cyclePos >= 460 ? 1 : 0;
    this.nightMix += (targetNight - this.nightMix) * Math.min(1, dtSec * 3.5);

    // Dino physics
    const currentH = this.dino.ducking && this.dino.onGround ? this.dino.duckH : this.dino.h;
    if (!this.dino.onGround) {
      const grav = this.keys.down ? this.gravity * 1.9 : this.gravity;
      this.dino.vy += grav * step;
      this.dino.y += this.dino.vy * step;
      if (this.dino.y >= this.groundY - this.dino.h) {
        this.dino.y = this.groundY - this.dino.h;
        this.dino.vy = 0;
        this.dino.onGround = true;
        if (this.keys.down) this.dino.ducking = true;
      }
    } else {
      this.dino.y = this.groundY - currentH;
    }

    // Leg animation
    this.dino.legTimer += dtSec * (this.speed / 6);
    if (this.dino.legTimer >= 0.09) {
      this.dino.legTimer = 0;
      this.dino.legFrame = 1 - this.dino.legFrame;
    }

    // Clouds & ground dots
    for (const c of this.clouds) {
      c.x -= (c.speed + this.speed * 0.1) * step;
      if (c.x < -60) {
        c.x = this.width + 30 + Math.random() * 90;
        c.y = 18 + Math.random() * 44;
      }
    }
    for (const g of this.groundDots) {
      g.x -= this.speed * step;
      if (g.x + g.w < 0) {
        g.x = this.width + Math.random() * 30;
        g.y = this.groundY + 4 + Math.floor(Math.random() * 14);
        g.w = 2 + Math.floor(Math.random() * 6);
      }
    }

    // Spawn obstacles
    this.spawnTimer -= dtSec;
    if (this.spawnTimer <= 0) {
      this._spawnObstacle();
      const minGap = Math.max(0.62, 1.38 - (this.speed - this.baseSpeed) * 0.065);
      this.spawnTimer = minGap + Math.random() * 0.72;
    }

    // Move obstacles & check collision
    const dinoBox = this._getDinoHitbox();
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const ob = this.obstacles[i];
      ob.x -= (this.speed + (ob.extraSpeed || 0)) * step;
      if (ob.type === 'ptero') {
        ob.wingTimer += dtSec;
        if (ob.wingTimer >= 0.16) {
          ob.wingTimer = 0;
          ob.wingFrame = 1 - ob.wingFrame;
        }
      }
      if (ob.x + ob.w < -20) {
        this.obstacles.splice(i, 1);
        continue;
      }
      const obBox = this._getObstacleHitbox(ob);
      if (this._intersects(dinoBox, obBox)) {
        this.state = 'gameover';
        this.playCrashSound();
        this.commitScoreIfNeeded();
        if (this.options.onGameOver) this.options.onGameOver(this.score, this.highScore);
        break;
      }
    }
  }

  _spawnObstacle() {
    const canPtero = this.score >= 250 && Math.random() < 0.26;
    if (canPtero) {
      // Three classic altitudes: high (head-level, duck under), mid (duck or jump), low (jump over)
      const lanes = [this.groundY - 58, this.groundY - 40, this.groundY - 26];
      const y = lanes[Math.floor(Math.random() * lanes.length)];
      this.obstacles.push({
        type: 'ptero',
        x: this.width + 20,
        y,
        w: 44,
        h: 28,
        wingFrame: 0,
        wingTimer: 0,
        extraSpeed: 0.7,
      });
      return;
    }

    const variants = [
      { kind: 'small1', w: 18, h: 34 },
      { kind: 'tall1', w: 24, h: 48 },
      { kind: 'small2', w: 34, h: 34 },
      { kind: 'mixed', w: 46, h: 46 },
    ];
    const maxIdx = this.score < 80 ? 2 : variants.length;
    const v = variants[Math.floor(Math.random() * maxIdx)];
    this.obstacles.push({
      type: 'cactus',
      kind: v.kind,
      x: this.width + 20,
      y: this.groundY - v.h,
      w: v.w,
      h: v.h,
    });
  }

  _getDinoHitbox() {
    const isDuck = this.dino.ducking && this.dino.onGround;
    if (isDuck) {
      return {
        x: this.dino.x + 8,
        y: this.dino.y + 6,
        w: this.dino.duckW - 14,
        h: this.dino.duckH - 8,
      };
    }
    return {
      x: this.dino.x + 10,
      y: this.dino.y + 6,
      w: this.dino.w - 18,
      h: this.dino.h - 10,
    };
  }

  _getObstacleHitbox(ob) {
    if (ob.type === 'ptero') {
      return { x: ob.x + 6, y: ob.y + 7, w: ob.w - 12, h: ob.h - 12 };
    }
    return { x: ob.x + 4, y: ob.y + 5, w: ob.w - 8, h: ob.h - 6 };
  }

  _intersects(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  _getPalette() {
    const darkHost = document.documentElement.dataset.theme === 'dark' ||
      (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches && document.documentElement.dataset.theme !== 'light');
    // Invert between light & dark during night cycle
    const isNightView = darkHost ? this.nightMix < 0.5 : this.nightMix >= 0.5;
    if (isNightView) {
      return {
        bg: '#161b22',
        fg: '#d0d7de',
        muted: '#484f58',
        cloud: '#30363d',
        accent: '#4ade80',
        eyeBg: '#161b22',
        showStars: this.nightMix > 0.2 || darkHost,
      };
    }
    return {
      bg: '#f7f7f7',
      fg: '#535353',
      muted: '#9e9e9e',
      cloud: '#dcdcdc',
      accent: '#16a34a',
      eyeBg: '#f7f7f7',
      showStars: false,
    };
  }

  render() {
    const ctx = this.ctx;
    const p = this._getPalette();

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Background
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, this.width, this.height);

    // Stars & crescent moon
    if (p.showStars) {
      ctx.fillStyle = p.muted;
      for (const s of this.stars) {
        ctx.fillRect(Math.round(s.x), Math.round(s.y), 2, 2);
      }
      // Crescent moon
      ctx.beginPath();
      ctx.arc(470, 34, 10, 0, Math.PI * 2);
      ctx.fillStyle = p.muted;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(475, 31, 9, 0, Math.PI * 2);
      ctx.fillStyle = p.bg;
      ctx.fill();
    }

    // Clouds
    ctx.fillStyle = p.cloud;
    for (const c of this.clouds) {
      this._drawCloud(ctx, Math.round(c.x), Math.round(c.y));
    }

    // Ground horizon line + bumpy pebbles
    ctx.fillStyle = p.fg;
    ctx.fillRect(0, this.groundY, this.width, 2);
    ctx.fillStyle = p.muted;
    for (const g of this.groundDots) {
      ctx.fillRect(Math.round(g.x), g.y, g.w, 2);
    }

    // Obstacles
    for (const ob of this.obstacles) {
      if (ob.type === 'cactus') {
        this._drawCactus(ctx, ob, p.fg);
      } else {
        this._drawPtero(ctx, ob, p.fg);
      }
    }

    // Dino
    this._drawDino(ctx, p);

    // Score HUD (classic right-aligned HI 00000 00000)
    ctx.font = 'bold 14px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
    ctx.textAlign = 'right';
    const hiStr = `HI ${String(this.highScore).padStart(5, '0')}`;
    const showMilestone = this.milestoneFlashTimer > 0;
    const blinkHide = showMilestone && Math.floor(this.milestoneFlashTimer * 8) % 2 === 0;
    const scoreVal = showMilestone ? this.milestoneScore : this.score;
    const scoreStr = String(scoreVal).padStart(5, '0');

    ctx.fillStyle = p.muted;
    ctx.fillText(hiStr, this.width - 78, 26);
    if (!blinkHide) {
      ctx.fillStyle = showMilestone ? p.accent : p.fg;
      ctx.fillText(scoreStr, this.width - 16, 26);
    }

    // State overlays
    ctx.textAlign = 'center';
    if (this.state === 'ready' && !this.frozen) {
      ctx.fillStyle = p.muted;
      ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText('PRESS SPACE OR TAP TO JUMP', this.width / 2, 74);
    } else if (this.paused && this.state === 'running' && !this.frozen) {
      ctx.fillStyle = p.fg;
      ctx.font = 'bold 14px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText('⏸  P A U S E D', this.width / 2, 68);
      ctx.fillStyle = p.muted;
      ctx.font = '600 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText(this.pauseMessage || 'PRESS SPACE OR TAP TO RESUME', this.width / 2, 92);
    } else if (this.state === 'gameover' && !this.frozen) {
      ctx.fillStyle = p.fg;
      ctx.font = 'bold 16px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText('G A M E   O V E R', this.width / 2, 68);
      // Classic restart icon
      this._drawRestartIcon(ctx, this.width / 2, 92, p.fg);
      ctx.fillStyle = p.muted;
      ctx.font = '500 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillText('Space or click to restart', this.width / 2, 122);
    }

    ctx.restore();
  }

  _drawCloud(ctx, x, y) {
    ctx.fillRect(x + 8, y + 6, 30, 6);
    ctx.fillRect(x + 14, y + 2, 16, 4);
    ctx.fillRect(x + 2, y + 9, 40, 4);
  }

  _drawRestartIcon(ctx, cx, cy, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, 9, 0.35 * Math.PI, 1.95 * Math.PI);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(cx + 9, cy - 5);
    ctx.lineTo(cx + 12, cy + 2);
    ctx.lineTo(cx + 4, cy + 1);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _drawDino(ctx, p) {
    const x = Math.round(this.dino.x);
    const y = Math.round(this.dino.y);
    const dead = this.state === 'gameover';
    const duck = this.dino.ducking && this.dino.onGround && !dead;

    ctx.fillStyle = p.fg;

    if (duck) {
      // Crouching T-Rex (56 x 28)
      // Tail
      ctx.fillRect(x, y + 4, 8, 8);
      ctx.fillRect(x + 6, y + 6, 10, 12);
      // Horizontal torso
      ctx.fillRect(x + 14, y + 4, 22, 16);
      // Forward head
      ctx.fillRect(x + 34, y + 2, 22, 14);
      ctx.fillRect(x + 42, y + 14, 12, 3);
      // Eye
      ctx.fillStyle = p.eyeBg;
      ctx.fillRect(x + 40, y + 5, 3, 3);
      ctx.fillStyle = p.fg;
      // Legs
      if (this.dino.legFrame === 0) {
        ctx.fillRect(x + 16, y + 20, 5, 8);
        ctx.fillRect(x + 16, y + 26, 8, 2);
        ctx.fillRect(x + 28, y + 20, 5, 5);
      } else {
        ctx.fillRect(x + 16, y + 20, 5, 5);
        ctx.fillRect(x + 28, y + 20, 5, 8);
        ctx.fillRect(x + 28, y + 26, 8, 2);
      }
      return;
    }

    // Standing / Running / Jumping T-Rex (42 x 46)
    // Head
    ctx.fillRect(x + 20, y, 20, 15);
    ctx.fillRect(x + 18, y + 2, 24, 11);
    // Mouth cutout
    ctx.fillStyle = p.bg;
    ctx.fillRect(x + 30, y + 11, 12, 2);
    // Eye
    if (dead) {
      ctx.fillStyle = p.eyeBg;
      ctx.fillRect(x + 24, y + 3, 5, 5);
      ctx.fillStyle = p.fg;
      ctx.fillRect(x + 26, y + 5, 2, 2);
    } else if (!this.dino.blinking) {
      ctx.fillStyle = p.eyeBg;
      ctx.fillRect(x + 25, y + 4, 3, 3);
    }

    ctx.fillStyle = p.fg;
    // Neck & body
    ctx.fillRect(x + 14, y + 15, 14, 18);
    ctx.fillRect(x + 8, y + 19, 18, 16);
    ctx.fillRect(x + 4, y + 22, 8, 11);
    // Tail
    ctx.fillRect(x, y + 16, 4, 10);
    ctx.fillRect(x + 2, y + 19, 4, 10);
    // Tiny arm
    ctx.fillRect(x + 28, y + 20, 6, 3);
    ctx.fillRect(x + 32, y + 22, 2, 4);

    // Legs
    if (this.state !== 'running' || !this.dino.onGround) {
      // Both legs down
      ctx.fillRect(x + 10, y + 35, 5, 11);
      ctx.fillRect(x + 10, y + 44, 8, 2);
      ctx.fillRect(x + 20, y + 35, 5, 11);
      ctx.fillRect(x + 20, y + 44, 8, 2);
    } else if (this.dino.legFrame === 0) {
      ctx.fillRect(x + 10, y + 35, 5, 11);
      ctx.fillRect(x + 10, y + 44, 8, 2);
      ctx.fillRect(x + 20, y + 35, 5, 6);
      ctx.fillRect(x + 20, y + 39, 8, 2);
    } else {
      ctx.fillRect(x + 10, y + 35, 5, 6);
      ctx.fillRect(x + 10, y + 39, 8, 2);
      ctx.fillRect(x + 20, y + 35, 5, 11);
      ctx.fillRect(x + 20, y + 44, 8, 2);
    }
  }

  _drawSingleCactus(ctx, x, y, h, scale = 1) {
    const trunkW = Math.round(6 * scale);
    const armW = Math.round(4 * scale);
    const cx = x + armW + 2;
    // Trunk
    ctx.fillRect(cx, y + 2, trunkW, h - 2);
    ctx.fillRect(cx + 1, y, trunkW - 2, 3);
    // Left arm
    const leftY = y + Math.round(h * 0.28);
    ctx.fillRect(x, leftY, armW, Math.round(h * 0.34));
    ctx.fillRect(x, leftY + Math.round(h * 0.34) - armW, armW + 4, armW);
    // Right arm
    const rightY = y + Math.round(h * 0.18);
    const rx = cx + trunkW + 2;
    ctx.fillRect(rx, rightY, armW, Math.round(h * 0.34));
    ctx.fillRect(cx + trunkW - 1, rightY + Math.round(h * 0.34) - armW, armW + 3, armW);
  }

  _drawCactus(ctx, ob, color) {
    ctx.fillStyle = color;
    const x = Math.round(ob.x);
    const y = Math.round(ob.y);
    if (ob.kind === 'small1') {
      this._drawSingleCactus(ctx, x, y, ob.h, 0.9);
    } else if (ob.kind === 'tall1') {
      this._drawSingleCactus(ctx, x + 2, y, ob.h, 1.15);
    } else if (ob.kind === 'small2') {
      this._drawSingleCactus(ctx, x, y + 2, ob.h - 2, 0.85);
      this._drawSingleCactus(ctx, x + 16, y, ob.h, 0.9);
    } else {
      this._drawSingleCactus(ctx, x, y + 10, ob.h - 10, 0.85);
      this._drawSingleCactus(ctx, x + 15, y, ob.h, 1.05);
      this._drawSingleCactus(ctx, x + 31, y + 12, ob.h - 12, 0.8);
    }
  }

  _drawPtero(ctx, ob, color) {
    ctx.fillStyle = color;
    const x = Math.round(ob.x);
    const y = Math.round(ob.y);
    // Beak & head (pointing left)
    ctx.fillRect(x, y + 10, 12, 4);
    ctx.fillRect(x + 8, y + 6, 10, 8);
    // Body & tail
    ctx.fillRect(x + 16, y + 10, 18, 8);
    ctx.fillRect(x + 34, y + 12, 10, 4);
    // Flapping wing
    if (ob.wingFrame === 0) {
      ctx.fillRect(x + 16, y, 10, 10);
      ctx.fillRect(x + 18, y - 3, 5, 4);
    } else {
      ctx.fillRect(x + 16, y + 18, 10, 10);
      ctx.fillRect(x + 18, y + 27, 5, 3);
    }
  }
}
