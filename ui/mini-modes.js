// 4 Minimalist brain-warming & tactile fidget modes (zero dependencies, zero sunk-cost).
(function () {
  function createSynth(getSoundEnabled) {
    let ctx = null;
    function ensure() {
      if (!getSoundEnabled()) return null;
      try {
        if (!ctx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (AC) ctx = new AC();
        }
        if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
        return ctx;
      } catch {
        return null;
      }
    }

    return {
      tone(freq, dur = 0.08, type = 'triangle', vol = 0.045, delay = 0) {
        const c = ensure();
        if (!c) return;
        try {
          const now = c.currentTime + delay;
          const osc = c.createOscillator();
          const gain = c.createGain();
          osc.type = type;
          osc.frequency.setValueAtTime(freq, now);
          gain.gain.setValueAtTime(vol, now);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
          osc.connect(gain);
          gain.connect(c.destination);
          osc.start(now);
          osc.stop(now + dur + 0.01);
        } catch {}
      },
      thock(pitchOffset = 0) {
        const c = ensure();
        if (!c) return;
        try {
          const now = c.currentTime;
          const osc = c.createOscillator();
          const gain = c.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(210 + pitchOffset, now);
          osc.frequency.exponentialRampToValueAtTime(68, now + 0.055);
          gain.gain.setValueAtTime(0.085, now);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
          osc.connect(gain);
          gain.connect(c.destination);
          osc.start(now);
          osc.stop(now + 0.065);

          const click = c.createOscillator();
          const cGain = c.createGain();
          click.type = 'triangle';
          click.frequency.setValueAtTime(920 + pitchOffset * 2, now);
          cGain.gain.setValueAtTime(0.022, now);
          cGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);
          click.connect(cGain);
          cGain.connect(c.destination);
          click.start(now);
          click.stop(now + 0.022);
        } catch {}
      },
    };
  }

  // 1. Color Clash (Stroop Reflex)
  class StroopMode {
    constructor(root, getSoundEnabled) {
      this.root = root;
      this.synth = createSynth(getSoundEnabled);
      this.active = false;
      this.frozen = false;
      this.streak = 0;
      this.colors = [
        { key: '1', name: 'RED', hex: '#ef4444' },
        { key: '2', name: 'BLUE', hex: '#3b82f6' },
        { key: '3', name: 'GREEN', hex: '#22c55e' },
        { key: '4', name: 'YELLOW', hex: '#eab308' },
      ];
      this.targetIdx = 0;

      this.root.innerHTML = `
        <div class="mm-wrap">
          <div class="mm-meta">
            <span class="mm-label">Tap the <strong>INK color</strong></span>
            <span class="mm-streak" id="st-streak">Streak 0</span>
          </div>
          <div class="mm-prompt" id="st-word">BLUE</div>
          <div class="mm-choices mm-choices-4" id="st-btns"></div>
        </div>
      `;
      this.wordEl = this.root.querySelector('#st-word');
      this.streakEl = this.root.querySelector('#st-streak');
      const btnsEl = this.root.querySelector('#st-btns');

      this.colors.forEach((c, idx) => {
        const btn = document.createElement('button');
        btn.className = 'mm-btn';
        btn.innerHTML = `<span class="mm-kbd">${c.key}</span><span class="mm-swatch" style="background:${c.hex}"></span><span>${c.name}</span>`;
        btn.addEventListener('click', () => this.answer(idx));
        btnsEl.appendChild(btn);
      });
      this.nextTrial();
    }

    nextTrial() {
      const wordIdx = Math.floor(Math.random() * this.colors.length);
      let inkIdx = Math.floor(Math.random() * this.colors.length);
      if (Math.random() < 0.8 && inkIdx === wordIdx) {
        inkIdx = (inkIdx + 1 + Math.floor(Math.random() * 3)) % this.colors.length;
      }
      this.targetIdx = inkIdx;
      this.wordEl.textContent = this.colors[wordIdx].name;
      this.wordEl.style.color = this.colors[inkIdx].hex;
    }

    answer(idx) {
      if (!this.active || this.frozen) return;
      if (idx === this.targetIdx) {
        this.streak += 1;
        this.synth.tone(520 + Math.min(this.streak, 10) * 26, 0.07, 'triangle', 0.045);
        this._flash('ok');
      } else {
        this.streak = 0;
        this.synth.tone(175, 0.12, 'sawtooth', 0.032);
        this._flash('err');
      }
      this.streakEl.textContent = `Streak ${this.streak}`;
      this.nextTrial();
    }

    _flash(kind) {
      this.wordEl.classList.remove('mm-flash-ok', 'mm-flash-err');
      void this.wordEl.offsetWidth;
      this.wordEl.classList.add(kind === 'ok' ? 'mm-flash-ok' : 'mm-flash-err');
    }

    handleKeyDown(e) {
      if (!this.active || this.frozen) return false;
      const map = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, KeyR: 0, KeyB: 1, KeyG: 2, KeyY: 3 };
      if (e.code in map) {
        e.preventDefault();
        this.answer(map[e.code]);
        return true;
      }
      return false;
    }

    handleKeyUp() {}
    setActive(on) { this.active = on; }
    setFrozen(f) { this.frozen = f; }
  }

  // 2. Quick Math / Dev Sprint (direct number entry — Zetamac-style auto-advance!)
  class MathMode {
    constructor(root, getSoundEnabled) {
      this.root = root;
      this.synth = createSynth(getSoundEnabled);
      this.active = false;
      this.frozen = false;
      this.devMode = false;
      this.streak = 0;
      this.answerValue = 0;
      this.typed = '';

      this.root.innerHTML = `
        <div class="mm-wrap">
          <div class="mm-meta">
            <button class="mm-chip" id="math-dev-btn">Standard</button>
            <span class="mm-streak" id="math-streak">Streak 0</span>
          </div>
          <div class="mm-math-row">
            <span class="mm-prompt mm-mono" id="math-eq">14 + 29 =</span>
            <span class="mm-input-box mm-mono" id="math-input"><span class="mm-placeholder">?</span></span>
          </div>
          <div class="mm-math-hint">Type the number · auto-advances when right · <strong>Backspace</strong> to edit · <strong>Enter</strong> to skip/check</div>
        </div>
      `;
      this.eqEl = this.root.querySelector('#math-eq');
      this.inputEl = this.root.querySelector('#math-input');
      this.streakEl = this.root.querySelector('#math-streak');
      this.devBtn = this.root.querySelector('#math-dev-btn');

      this.devBtn.addEventListener('click', () => {
        this.devBtn.blur();
        this.devMode = !this.devMode;
        this.devBtn.textContent = this.devMode ? 'Dev (2ⁿ / hex / bin)' : 'Standard';
        this.devBtn.classList.toggle('active', this.devMode);
        this.nextProblem();
      });

      this.nextProblem();
    }

    _genProblem() {
      if (this.devMode) {
        const kind = Math.floor(Math.random() * 3);
        if (kind === 0) {
          const p = 4 + Math.floor(Math.random() * 9); // 2^4 .. 2^12
          return { text: `2^${p} =`, ans: 1 << p };
        }
        if (kind === 1) {
          const val = 18 + Math.floor(Math.random() * 140); // 0x12 .. 0x9D
          return { text: `0x${val.toString(16).toUpperCase()} =`, ans: val };
        }
        const val = 17 + Math.floor(Math.random() * 79); // 5-7 bit binary
        return { text: `0b${val.toString(2)} =`, ans: val };
      }

      const r = Math.random();
      if (r < 0.28) {
        const a = 14 + Math.floor(Math.random() * 66);
        const b = 13 + Math.floor(Math.random() * 56);
        return { text: `${a} + ${b} =`, ans: a + b };
      }
      if (r < 0.56) {
        const a = 45 + Math.floor(Math.random() * 90);
        const b = 14 + Math.floor(Math.random() * (a - 20));
        return { text: `${a} − ${b} =`, ans: a - b };
      }
      if (r < 0.80) {
        const a = 4 + Math.floor(Math.random() * 11); // 4..14
        const b = 4 + Math.floor(Math.random() * 9);  // 4..12
        return { text: `${a} × ${b} =`, ans: a * b };
      }
      // Clean integer division
      const divisor = 3 + Math.floor(Math.random() * 10); // 3..12
      const ans = 4 + Math.floor(Math.random() * 15);     // 4..18
      return { text: `${divisor * ans} ÷ ${divisor} =`, ans };
    }

    _renderTyped() {
      if (this.typed.length === 0) {
        this.inputEl.innerHTML = '<span class="mm-placeholder">?</span>';
      } else {
        this.inputEl.textContent = this.typed;
      }
    }

    nextProblem() {
      const { text, ans } = this._genProblem();
      this.answerValue = ans;
      this.typed = '';
      this.eqEl.textContent = text;
      this._renderTyped();
    }

    _triggerSuccess() {
      this.streak += 1;
      this.streakEl.textContent = `Streak ${this.streak}`;
      this.synth.tone(587.33, 0.06, 'triangle', 0.045, 0);
      this.synth.tone(783.99, 0.08, 'triangle', 0.04, 0.05);
      this.inputEl.classList.remove('mm-flash-ok', 'mm-flash-err');
      void this.inputEl.offsetWidth;
      this.inputEl.classList.add('mm-flash-ok');
      setTimeout(() => this.nextProblem(), 110);
    }

    _triggerWrong() {
      this.streak = 0;
      this.streakEl.textContent = `Streak ${this.streak}`;
      this.synth.tone(175, 0.12, 'sawtooth', 0.032);
      this.inputEl.classList.remove('mm-flash-ok', 'mm-flash-err');
      void this.inputEl.offsetWidth;
      this.inputEl.classList.add('mm-flash-err');
      this.typed = '';
      this._renderTyped();
    }

    handleKeyDown(e) {
      if (!this.active || this.frozen) return false;
      if (e.metaKey || e.ctrlKey || e.altKey) return false;

      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        if (this.typed.length >= 5) return true;
        this.typed += e.key;
        this._renderTyped();
        this.synth.tone(420, 0.025, 'sine', 0.018);

        const targetStr = String(this.answerValue);
        if (this.typed === targetStr) {
          this._triggerSuccess();
        }
        return true;
      }

      if (e.code === 'Backspace') {
        e.preventDefault();
        if (this.typed.length > 0) {
          this.typed = this.typed.slice(0, -1);
          this._renderTyped();
        }
        return true;
      }

      if (e.code === 'Enter' || e.code === 'NumpadEnter') {
        e.preventDefault();
        if (this.typed === '') {
          // Empty Enter skips to a fresh problem
          this.streak = 0;
          this.streakEl.textContent = 'Streak 0';
          this.nextProblem();
        } else if (this.typed === String(this.answerValue)) {
          this._triggerSuccess();
        } else {
          this._triggerWrong();
        }
        return true;
      }

      return false;
    }

    handleKeyUp() {}
    setActive(on) { this.active = on; }
    setFrozen(f) { this.frozen = f; }
  }

  // 3. Clicky Grid (Bubble Wrap / Mechanical Switch Board)
  class FidgetMode {
    constructor(root, getSoundEnabled) {
      this.root = root;
      this.synth = createSynth(getSoundEnabled);
      this.active = false;
      this.frozen = false;
      this.count = 30;
      this.cells = [];
      this.pointerDown = false;
      this.keyMap = 'QWERTYUIOPASDFGHJKL;ZXCVBNM,./'.split('');

      this.root.innerHTML = `
        <div class="mm-wrap">
          <div class="mm-meta">
            <span class="mm-label">Press <strong>any key</strong> or drag to pop — zero rules</span>
            <button class="mm-chip" id="fg-reset">Refill</button>
          </div>
          <div class="mm-grid" id="fg-grid"></div>
        </div>
      `;
      const gridEl = this.root.querySelector('#fg-grid');
      this.root.querySelector('#fg-reset').addEventListener('click', (e) => { e.currentTarget.blur(); this.refill(); });

      for (let i = 0; i < this.count; i++) {
        const cell = document.createElement('button');
        cell.className = 'mm-bubble';
        cell.setAttribute('aria-label', `Bubble ${i + 1}`);
        cell.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          this.pointerDown = true;
          this.pop(i);
        });
        cell.addEventListener('pointerenter', () => {
          if (this.pointerDown) this.pop(i);
        });
        gridEl.appendChild(cell);
        this.cells.push({ el: cell, popped: false });
      }
      window.addEventListener('pointerup', () => { this.pointerDown = false; });
    }

    pop(idx) {
      if (!this.active || this.frozen) return;
      const item = this.cells[idx];
      if (!item) return;
      if (item.popped) {
        item.popped = false;
        item.el.classList.remove('popped');
        this.synth.thock(65);
        return;
      }
      item.popped = true;
      item.el.classList.add('popped');
      this.synth.thock((idx % 10) * 12 - 30);

      if (this.cells.every((c) => c.popped)) {
        setTimeout(() => this.refill(), 240);
      }
    }

    refill() {
      this.cells.forEach((c, i) => {
        setTimeout(() => {
          c.popped = false;
          c.el.classList.remove('popped');
        }, i * 10);
      });
      this.synth.tone(440, 0.08, 'sine', 0.03, 0);
      this.synth.tone(660, 0.1, 'sine', 0.03, 0.07);
    }

    handleKeyDown(e) {
      if (!this.active || this.frozen) return false;
      if (e.metaKey || e.ctrlKey || e.altKey) return false;
      if (e.code === 'Tab' || e.code === 'Escape') return false;
      e.preventDefault();

      const ch = (e.key || '').toUpperCase();
      let idx = this.keyMap.indexOf(ch);
      if (idx === -1) {
        const unpopped = this.cells.map((c, i) => (c.popped ? -1 : i)).filter((i) => i >= 0);
        idx = unpopped.length > 0
          ? unpopped[Math.floor(Math.random() * unpopped.length)]
          : Math.floor(Math.random() * this.count);
      }
      this.pop(idx);
      return true;
    }

    handleKeyUp() {}
    setActive(on) { this.active = on; }
    setFrozen(f) { this.frozen = f; }
  }

  // 4. Breathe Orb (4-4-4-4 Box Breathing)
  class BreatheMode {
    constructor(root, getSoundEnabled) {
      this.root = root;
      this.synth = createSynth(getSoundEnabled);
      this.active = false;
      this.frozen = false;
      this.rafId = null;
      this.cycleStart = 0;
      this.lastPhase = -1;

      this.root.innerHTML = `
        <div class="mm-wrap mm-breathe">
          <div class="mm-orb-stage" id="br-stage">
            <div class="mm-orb-ring" id="br-ring"></div>
            <div class="mm-orb-core" id="br-core">
              <div class="mm-orb-phase" id="br-phase">Inhale</div>
              <div class="mm-orb-sec" id="br-sec">4</div>
            </div>
          </div>
          <div class="mm-breathe-hint">4-4-4-4 Box Breathing · Hold <strong>Space</strong> to breathe along</div>
        </div>
      `;
      this.ringEl = this.root.querySelector('#br-ring');
      this.coreEl = this.root.querySelector('#br-core');
      this.phaseEl = this.root.querySelector('#br-phase');
      this.secEl = this.root.querySelector('#br-sec');

      this.root.querySelector('#br-stage').addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.coreEl.classList.add('holding');
      });
      window.addEventListener('pointerup', () => {
        this.coreEl.classList.remove('holding');
      });
    }

    _startLoop() {
      if (this.rafId) return;
      this.cycleStart = performance.now();
      this.lastPhase = -1;
      const tick = (now) => {
        if (!this.active || this.frozen) {
          this.rafId = null;
          return;
        }
        const elapsed = ((now - this.cycleStart) / 1000) % 16;
        const phase = Math.floor(elapsed / 4);
        const t = (elapsed % 4) / 4;
        const secsLeft = Math.ceil(4 - (elapsed % 4));
        const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * x);

        let scale = 0.58;
        let label = 'Inhale';
        if (phase === 0) { scale = 0.58 + 0.52 * ease(t); label = 'Inhale'; }
        else if (phase === 1) { scale = 1.10; label = 'Hold'; }
        else if (phase === 2) { scale = 1.10 - 0.52 * ease(t); label = 'Exhale'; }
        else { scale = 0.58; label = 'Rest'; }

        if (phase !== this.lastPhase) {
          this.lastPhase = phase;
          const notes = [392, 493.88, 329.63, 293.66];
          this.synth.tone(notes[phase], 0.18, 'sine', 0.02);
        }

        this.ringEl.style.transform = `scale(${scale.toFixed(3)})`;
        this.phaseEl.textContent = label;
        this.secEl.textContent = String(secsLeft);
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }

    _stopLoop() {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    }

    handleKeyDown(e) {
      if (!this.active || this.frozen) return false;
      if (e.code === 'Space') {
        e.preventDefault();
        this.coreEl.classList.add('holding');
        return true;
      }
      return false;
    }

    handleKeyUp(e) {
      if (e.code === 'Space') this.coreEl.classList.remove('holding');
    }

    setActive(on) {
      this.active = on;
      if (on && !this.frozen) this._startLoop();
      else this._stopLoop();
    }

    setFrozen(f) {
      this.frozen = f;
      if (f) this._stopLoop();
      else if (this.active) this._startLoop();
    }
  }

  window.AntigravityDino = window.AntigravityDino || {};
  window.AntigravityDino.StroopMode = StroopMode;
  window.AntigravityDino.MathMode = MathMode;
  window.AntigravityDino.FidgetMode = FidgetMode;
  window.AntigravityDino.BreatheMode = BreatheMode;
})();
