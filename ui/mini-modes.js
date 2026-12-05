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
        { key: '4', name: 'AMBER', hex: '#f59e0b' },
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
      const map = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, KeyR: 0, KeyB: 1, KeyG: 2, KeyA: 3, KeyY: 3 };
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

  // 2. Quick Math / Dev Sprint
  class MathMode {
    constructor(root, getSoundEnabled) {
      this.root = root;
      this.synth = createSynth(getSoundEnabled);
      this.active = false;
      this.frozen = false;
      this.devMode = false;
      this.streak = 0;
      this.correctSlot = 0;

      this.root.innerHTML = `
        <div class="mm-wrap">
          <div class="mm-meta">
            <button class="mm-chip" id="math-dev-btn">Standard</button>
            <span class="mm-streak" id="math-streak">Streak 0</span>
          </div>
          <div class="mm-prompt mm-mono" id="math-eq">14 + 29 = ?</div>
          <div class="mm-choices mm-choices-3" id="math-btns"></div>
        </div>
      `;
      this.eqEl = this.root.querySelector('#math-eq');
      this.streakEl = this.root.querySelector('#math-streak');
      this.devBtn = this.root.querySelector('#math-dev-btn');
      const btnsEl = this.root.querySelector('#math-btns');

      this.devBtn.addEventListener('click', () => {
        this.devMode = !this.devMode;
        this.devBtn.textContent = this.devMode ? 'Dev (2ⁿ / hex / bin)' : 'Standard';
        this.devBtn.classList.toggle('active', this.devMode);
        this.nextProblem();
      });

      this.choiceButtons = [];
      for (let i = 0; i < 3; i++) {
        const btn = document.createElement('button');
        btn.className = 'mm-btn mm-mono';
        btn.addEventListener('click', () => this.answer(i));
        btnsEl.appendChild(btn);
        this.choiceButtons.push(btn);
      }
      this.nextProblem();
    }

    _genProblem() {
      if (this.devMode) {
        const kind = Math.floor(Math.random() * 3);
        if (kind === 0) {
          const p = 3 + Math.floor(Math.random() * 8);
          const ans = 1 << p;
          return { text: `2^${p} = ?`, ans, spread: [ans / 2, ans * 2, ans + 8, ans - 8] };
        }
        if (kind === 1) {
          const val = 10 + Math.floor(Math.random() * 54);
          return { text: `0x${val.toString(16).toUpperCase()} = ?`, ans: val, spread: [val + 2, val - 2, val + 16, val - 10] };
        }
        const val = 5 + Math.floor(Math.random() * 27);
        return { text: `0b${val.toString(2)} = ?`, ans: val, spread: [val + 1, val - 1, val + 2, val + 4] };
      }

      const op = Math.floor(Math.random() * 3);
      if (op === 0) {
        const a = 7 + Math.floor(Math.random() * 39);
        const b = 6 + Math.floor(Math.random() * 34);
        const ans = a + b;
        return { text: `${a} + ${b} = ?`, ans, spread: [ans + 10, ans - 10, ans + 2, ans - 2, ans + 1] };
      }
      if (op === 1) {
        const a = 24 + Math.floor(Math.random() * 65);
        const b = 7 + Math.floor(Math.random() * (a - 10));
        const ans = a - b;
        return { text: `${a} − ${b} = ?`, ans, spread: [ans + 10, ans - 10, ans + 2, ans - 2, ans + 1] };
      }
      const a = 3 + Math.floor(Math.random() * 10);
      const b = 3 + Math.floor(Math.random() * 10);
      const ans = a * b;
      return { text: `${a} × ${b} = ?`, ans, spread: [ans + a, ans - b, ans + 2, ans - 2, ans + 10] };
    }

    nextProblem() {
      const { text, ans, spread } = this._genProblem();
      this.eqEl.textContent = text;
      const distractors = [];
      for (const c of spread) {
        const n = Math.round(c);
        if (n > 0 && n !== ans && !distractors.includes(n)) distractors.push(n);
        if (distractors.length === 2) break;
      }
      while (distractors.length < 2) {
        const n = ans + distractors.length + 3;
        if (!distractors.includes(n)) distractors.push(n);
      }
      const opts = [ans, distractors[0], distractors[1]].sort(() => Math.random() - 0.5);
      this.correctSlot = opts.indexOf(ans);
      opts.forEach((val, idx) => {
        this.choiceButtons[idx].innerHTML = `<span class="mm-kbd">${idx + 1}</span><span>${val}</span>`;
      });
    }

    answer(slot) {
      if (!this.active || this.frozen) return;
      if (slot === this.correctSlot) {
        this.streak += 1;
        this.synth.tone(587.33, 0.06, 'triangle', 0.045, 0);
        this.synth.tone(783.99, 0.08, 'triangle', 0.04, 0.05);
        this.eqEl.classList.remove('mm-flash-ok', 'mm-flash-err');
        void this.eqEl.offsetWidth;
        this.eqEl.classList.add('mm-flash-ok');
      } else {
        this.streak = 0;
        this.synth.tone(175, 0.12, 'sawtooth', 0.032);
        this.eqEl.classList.remove('mm-flash-ok', 'mm-flash-err');
        void this.eqEl.offsetWidth;
        this.eqEl.classList.add('mm-flash-err');
      }
      this.streakEl.textContent = `Streak ${this.streak}`;
      this.nextProblem();
    }

    handleKeyDown(e) {
      if (!this.active || this.frozen) return false;
      const map = { Digit1: 0, Digit2: 1, Digit3: 2, ArrowLeft: 0, ArrowDown: 1, ArrowRight: 2 };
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
      this.root.querySelector('#fg-reset').addEventListener('click', () => this.refill());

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
