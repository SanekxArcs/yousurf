/*
 * YouSurf: game state and rendering (Canvas 2D, pseudo-3D road).
 *
 * Time model: a note detected at analyser time t is heard at
 * t + LOOKAHEAD + outputLatency. Game "now" is the heard time, so a note
 * reaches the player exactly when (now === note.t).
 */
(() => {
  'use strict';

  const YS = (window.YS = window.YS || {});

  const COLORS = ['#ff5fa2', '#5ee7ff', '#ffd166']; // low, mid, high
  // Band -> lane layouts. The layout changes every phrase so the road doesn't get predictable.
  const LAYOUTS = [
    [1, 0, 2], // bass middle, mids left, highs right
    [1, 2, 0],
    [0, 1, 2],
    [2, 1, 0],
    [0, 2, 1],
    [2, 0, 1],
  ];
  const PHRASE = 16; // notes per layout
  const MODES = {
    chill: {
      label: 'Chill', hint: 'Only orbs. Nothing can hurt you.',
      k: 2.1, minGap: 0.26, bandGap: 0.34, speed: 7, steep: 2.4, wave: 0.16, turn: 0.26, blocks: false, airK: 3.4, airRun: 2,
    },
    flow: {
      label: 'Flow', hint: 'Denser notes, steeper hills, more flying, gates to dodge or jump.',
      k: 1.5, minGap: 0.14, bandGap: 0.2, speed: 9, steep: 3.2, wave: 0.22, turn: 0.34, blocks: true, airK: 2.6, airRun: 4,
    },
  };
  YS.MODES = MODES;

  const Z0 = 2.5; // player depth
  const NEAR = 0.75; // closest drawn depth
  const CAM_H = 1.9; // camera height
  const HOR = 0.32; // base horizon, fraction of height
  const HALF_W = 1.5; // half track width (3 lanes of width 1)
  const STRIPE = 1.4; // road stripe length
  const SUB = 3; // road segments per stripe (smoother hills)
  const AIR_Y = 1.0; // height of the upper level
  const JUMP_T = 0.5; // a tap keeps you up this long; holding keeps you flying
  const FONT = 'ui-rounded, "SF Pro Rounded", "Segoe UI", system-ui, sans-serif';

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;

  function rgba(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }

  function glowSprite(color) {
    const size = 128;
    const r = size / 2;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(r, r, 0, r, r, r);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.16, rgba(color, 1));
    g.addColorStop(0.42, rgba(color, 0.32));
    g.addColorStop(1, rgba(color, 0));
    x.fillStyle = g;
    x.fillRect(0, 0, size, size);
    return c;
  }

  /**
   * A glass marble, Smash Hit style, shaded so it reads as a ball, not a disc:
   * lit from the upper left, a dark core edge on the far side, the sunset horizon
   * reflected across its belly, light focused through it at the bottom, and a sharp highlight.
   */
  function glassSprite(color) {
    const S = 192;
    const r = S / 2;
    const R = r * 0.92;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const x = c.getContext('2d');
    const n = parseInt(color.slice(1), 16);
    const [cr, cg, cb] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    const tint = (k, a) => `rgba(${Math.round(cr * k)},${Math.round(cg * k)},${Math.round(cb * k)},${a})`;
    x.save();
    x.beginPath();
    x.arc(r, r, R, 0, Math.PI * 2);
    x.clip();

    // Volume: bright tinted glass towards the light, deep tint at the far edge.
    let g = x.createRadialGradient(r - R * 0.35, r - R * 0.4, R * 0.05, r, r, R);
    g.addColorStop(0, tint(1.15, 0.35));
    g.addColorStop(0.45, tint(0.9, 0.42));
    g.addColorStop(0.8, tint(0.55, 0.7));
    g.addColorStop(1, tint(0.3, 0.95));
    x.fillStyle = g;
    x.fillRect(0, 0, S, S);

    // Reflected world, squashed by the curvature: dark sky up top, a hot horizon line, the road below.
    const hy = r + R * 0.12;
    g = x.createLinearGradient(0, r - R, 0, r + R);
    g.addColorStop(0, 'rgba(20,8,50,0.35)');
    g.addColorStop((hy - (r - R)) / (2 * R) - 0.08, 'rgba(120,50,150,0.15)');
    g.addColorStop((hy - (r - R)) / (2 * R), 'rgba(255,170,200,0.55)');
    g.addColorStop((hy - (r - R)) / (2 * R) + 0.05, 'rgba(60,20,90,0.25)');
    g.addColorStop(1, 'rgba(10,4,30,0.45)');
    x.fillStyle = g;
    x.beginPath();
    x.ellipse(r, r, R, R, 0, 0, Math.PI * 2);
    x.fill();

    // Light focused through the ball onto its lower inside (caustic).
    g = x.createRadialGradient(r + R * 0.22, r + R * 0.5, 0, r + R * 0.22, r + R * 0.5, R * 0.5);
    g.addColorStop(0, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.35, tint(1.2, 0.55));
    g.addColorStop(1, tint(1, 0));
    x.globalCompositeOperation = 'lighter';
    x.fillStyle = g;
    x.fillRect(0, 0, S, S);
    x.globalCompositeOperation = 'source-over';

    // Shadow side: lower right turns away from the light.
    g = x.createRadialGradient(r - R * 0.45, r - R * 0.5, R * 0.6, r - R * 0.2, r - R * 0.2, R * 1.45);
    g.addColorStop(0, 'rgba(10,0,30,0)');
    g.addColorStop(1, 'rgba(10,0,30,0.55)');
    x.fillStyle = g;
    x.fillRect(0, 0, S, S);
    x.restore();

    // Fresnel rim: thin and bright, strongest on the lit side.
    g = x.createLinearGradient(r - R, r - R, r + R, r + R);
    g.addColorStop(0, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.5, tint(1.3, 0.55));
    g.addColorStop(1, 'rgba(255,255,255,0.25)');
    x.strokeStyle = g;
    x.lineWidth = S * 0.022;
    x.beginPath();
    x.arc(r, r, R - x.lineWidth / 2, 0, Math.PI * 2);
    x.stroke();

    // Window-like highlight: a soft glow and a sharp core.
    x.save();
    x.translate(r - R * 0.38, r - R * 0.45);
    x.rotate(-0.65);
    g = x.createRadialGradient(0, 0, 0, 0, 0, R * 0.36);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.35)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.scale(1, 0.5);
    x.beginPath();
    x.arc(0, 0, R * 0.36, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = 'rgba(255,255,255,0.95)';
    x.beginPath();
    x.arc(0, 0, R * 0.12, 0, Math.PI * 2);
    x.fill();
    x.restore();
    // Small second glint where the light leaves the ball.
    x.fillStyle = 'rgba(255,255,255,0.8)';
    x.beginPath();
    x.arc(r + R * 0.48, r + R * 0.36, R * 0.045, 0, Math.PI * 2);
    x.fill();
    return c;
  }

  const easeOutBack = (t) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);

  function fit(g, text, max) {
    if (g.measureText(text).width <= max) return text;
    let s = text;
    while (s.length > 1 && g.measureText(s + '…').width > max) s = s.slice(0, -1);
    return s + '…';
  }

  class Game {
    constructor(canvas, engine) {
      this.canvas = canvas;
      this.g = canvas.getContext('2d');
      this.engine = engine;
      this.sprites = COLORS.map(glowSprite);
      this.glass = COLORS.map(glassSprite);
      this.softSprite = glowSprite('#b18cff');
      this.redSprite = glowSprite('#ff4d6d');
      // Unit-circle radial gradient, scaled per orb for the contact shadow.
      this.shadowGrad = this.g.createRadialGradient(0, 0, 0, 0, 0, 1);
      this.shadowGrad.addColorStop(0, 'rgba(4,0,16,0.9)');
      this.shadowGrad.addColorStop(1, 'rgba(4,0,16,0)');
      this.stars = Array.from({ length: 150 }, () => ({
        x: Math.random(),
        y: Math.random(),
        r: Math.random() * 1.3 + 0.4,
        p: Math.random() * Math.PI * 2,
      }));
      this.mode = 'chill';
      this.opts = {
        air: true, gates: 'auto', speed: 'normal', hills: 'normal', turns: 'normal', colors: 'lane', layouts: true,
        orbs: 'glass', fx: true, shake: true, eq: true, hints: true, mouse: true,
      };
      this.applyCfg();
      this.offset = 0;
      this.offsetShownUntil = 0;
      this.song = null;
      this.best = 0;
      this.running = false;
      this.paused = false;
      this.raf = 0;
      this.W = 0;
      this.H = 0;
      this.F = 1;
      this.hor = 0;
      this.hill = 0;
      this.startAt = 0;
      this.lastNoteAt = 0;
      this.lvl = { low: 0, mid: 0, high: 0, rms: 0 };
      this.bars = new Float32Array(32);
      this.Fbase = 1;
      this.streaks = Array.from({ length: 36 }, () => this.newStreak(Math.random()));
      this.resetRun();
      this.resetScore();
      this.loop = this.loop.bind(this);
      new ResizeObserver(() => this.resize()).observe(canvas);
    }

    resetRun() {
      this.notes = [];
      this.frames = [];
      this.frame = null;
      this.particles = [];
      this.popups = [];
      this.px = 0;
      this.targetX = 0;
      this.vx = 0;
      // Vertical: 0 = road, 1 = upper level.
      this.py = 0;
      this.camH = CAM_H;
      this.holdUp = false;
      this.jumpT = 0;
      this.mouseUp = false;
      this.keyInput();
      // Note placement.
      this.layout = 0;
      this.noteCount = 0;
      this.airLeft = 0;
      this.prevNote = null;
      // Drop effects.
      this.drop = 0;
      this.slopeS = 0;
      this.shake = 0;
      this.pulse = 0;
      this.glowBand = 0;
      this.lastBlockT = -1;
      this.lastNow = undefined;
      this.lastTs = 0;
      this.ps = { x: 0, y: 0, s: 1 };
      // Road height profile, built from loudness: loud parts go downhill, calm parts climb.
      this.track = [];
      this.hCum = 0;
      this.hNow = undefined;
      // Left/right bends: the road's heading swings with the music and is integrated into a lateral offset.
      this.turnPhase = Math.random() * 6.28;
      this.headS = 0;
      this.xCum = 0;
      this.xNow = undefined;
      this.headNow = 0;
      this.turnRate = 0;
      this.tr = { h: 0, x: 0, hd: 0 };
      this.wavePhase = 0;
      this.travel = 0;
      this.nowT = 0;
      this.pitch = 0;
      this.intFast = 0;
      this.intSlow = 0.5;
      this.rmsPeak = 1e-3;
      this.lastFrameT = 0;
      this.occl = [];
    }

    resetScore() {
      this.score = 0;
      this.combo = 0;
      this.maxCombo = 0;
      this.hits = 0;
      this.total = 0;
    }

    setMode(mode) {
      this.mode = MODES[mode] ? mode : 'chill';
      this.applyCfg();
    }

    /** Player settings from the panel (see DEFAULTS in overlay.js). */
    setOptions(opts, mode) {
      this.opts = { ...this.opts, ...opts };
      if (mode) this.mode = MODES[mode] ? mode : 'chill';
      this.applyCfg();
      if (!this.opts.mouse) this.mouseMode = false;
    }

    applyCfg() {
      const m = MODES[this.mode];
      const o = this.opts;
      const speed = { slow: 0.8, normal: 1, fast: 1.25 }[o.speed] || 1;
      const hills = { off: 0, soft: 0.5, normal: 1, steep: 1.5 }[o.hills] ?? 1;
      const turns = { off: 0, soft: 0.5, normal: 1, strong: 1.5 }[o.turns] ?? 1;
      this.cfg = {
        ...m,
        speed: m.speed * speed,
        steep: m.steep * hills,
        wave: m.wave * hills,
        turn: m.turn * turns,
        blocks: o.gates === 'on' ? true : o.gates === 'off' ? false : m.blocks,
      };
    }

    resize() {
      const r = this.canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      this.W = r.width;
      this.H = r.height;
      this.canvas.width = Math.max(1, Math.round(r.width * dpr));
      this.canvas.height = Math.max(1, Math.round(r.height * dpr));
      this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.Fbase = Math.min(this.W * 0.3, this.H * 0.55);
      this.F = this.Fbase;
      this.hor = this.H * HOR;
    }

    // ---- input -------------------------------------------------------------

    /** Keys, stick or buttons were used: hand control back from the mouse. */
    keyInput() {
      this.mouseMode = false;
      this.mouseAnchor = null;
    }

    move(dir) {
      this.keyInput();
      this.targetX = clamp(Math.round(this.targetX) + dir, -1, 1);
    }

    /** Number keys, Guitar Hero style: jump straight to lane 0, 1 or 2. */
    lane(i) {
      this.keyInput();
      this.targetX = clamp(i - 1, -1, 1);
    }

    /** Up pressed: jump. Held: keep flying. */
    up(down) {
      this.keyInput();
      if (down && !this.holdUp) this.jumpT = JUMP_T;
      this.holdUp = down;
    }

    /** Analog stick: continuous lane position; null = released, settle on the nearest lane. */
    analog(x) {
      this.keyInput();
      if (x === null) this.targetX = clamp(Math.round(this.px), -1, 1);
      else this.targetX = clamp(x * 1.2, -1, 1);
    }

    /** Down pressed: drop back to the road right away. */
    land() {
      this.keyInput();
      this.holdUp = false;
      this.jumpT = 0;
    }

    pointer(clientX, clientY) {
      if (!this.mouseMode) {
        // Take over only after a deliberate move, so a bumped mouse doesn't steal the ship from the keys.
        const a = this.mouseAnchor;
        if (!a) {
          this.mouseAnchor = { x: clientX, y: clientY };
          return;
        }
        if (Math.hypot(clientX - a.x, clientY - a.y) < 40) return;
      }
      const r = this.canvas.getBoundingClientRect();
      this.mouseMode = true;
      const roadX = this.W ? this.proj(0, 0, Z0).x : this.W / 2;
      this.targetX = clamp((clientX - r.left - roadX) / (this.F / Z0), -1, 1);
      // Mouse above the ship's road line (with a little dead zone) = fly.
      this.mouseUp = clientY - r.top < this.groundY - (this.F / Z0) * 0.55;
    }

    // ---- feed from the audio engine ----------------------------------------

    addNote(n) {
      const cfg = this.cfg;
      if (!this.opts.layouts) this.layout = 0;
      else if (this.noteCount > 0 && this.noteCount % PHRASE === 0) {
        let next = this.layout;
        while (next === this.layout) next = (Math.random() * LAYOUTS.length) | 0;
        this.layout = next;
      }
      this.noteCount++;
      const lane = LAYOUTS[this.layout][n.band];

      // Upper level: accents on mids/highs start a short flying run, Beat Saber style.
      let air = false;
      if (!this.opts.air) this.airLeft = 0;
      else if (this.airLeft > 0) {
        air = true;
        this.airLeft--;
      } else if (n.band !== 0 && n.strength > cfg.airK) {
        air = true;
        this.airLeft = cfg.airRun - 1;
      }
      // No instant level flips: give the player time to go up or come down.
      const p = this.prevNote;
      if (this.opts.air && p && p.air !== air && n.t - p.t < 0.3) {
        air = p.air;
        if (air) this.airLeft = Math.max(this.airLeft, 1);
      }

      for (const o of this.notes) {
        if (o.kind === 'block' && o.lane === lane && Math.abs(o.t - n.t) < 0.35) o.dead = true;
      }
      // Color: fixed per lane (Guitar Hero style) or by sound (bass / mids / highs).
      const c = this.opts.colors === 'band' ? n.band : lane;
      const note = { t: n.t, lane, band: n.band, c, kind: 'orb', air, state: 0 };
      this.notes.push(note);
      this.prevNote = note;
      this.lastNoteAt = this.engine.ctx.currentTime;

      if (cfg.blocks && !air && n.strength > 2.4 && Math.random() < 0.35 && n.t - this.lastBlockT > 0.7) {
        const free = [0, 1, 2].filter(
          (l) => l !== lane && !this.notes.some((o) => o.kind === 'orb' && o.lane === l && Math.abs(o.t - n.t) < 0.35)
        );
        if (free.length) {
          this.notes.push({ t: n.t, lane: free[(Math.random() * free.length) | 0], kind: 'block', state: 0 });
          this.lastBlockT = n.t;
        }
      }
    }

    addFrame(f) {
      this.frames.push(f);
      if (this.frames.length > 600) this.frames.splice(0, this.frames.length - 600);

      const dt = this.lastFrameT ? clamp(f.t - this.lastFrameT, 0, 0.05) : 0;
      this.lastFrameT = f.t;
      // Silence (between songs, quiet intros): glide on flat and keep the loudness memory as it was,
      // otherwise the gap reads as a very calm part and the road shoots up a cliff.
      const silent = f.rms < 0.004;
      this.rmsPeak = Math.max(f.rms, this.rmsPeak * 0.9997);
      const inten = clamp(f.rms / this.rmsPeak, 0, 1);
      if (!this.track.length) this.intFast = this.intSlow = inten; // start flat
      if (!silent) {
        this.intFast = lerp(this.intFast, inten, 1 - Math.exp(-dt / 0.7));
        this.intSlow = lerp(this.intSlow, inten, 1 - Math.exp(-dt / 5));
      }
      // Two parts: a drop (louder than usual) dives downhill, a calm part climbs;
      // on top, rolling hills whose size and pace follow the energy.
      this.wavePhase += dt * (0.5 + 1.4 * this.intFast);
      const swell = (this.intSlow - this.intFast) * this.cfg.steep;
      const roll = this.cfg.wave * (0.35 + this.intFast) * Math.sin(this.wavePhase);
      const slope = silent ? 0 : clamp(swell + roll, -0.42, 0.42);
      // Extra low-pass on the slope: no kinks, only smooth crests and valleys.
      this.slopeS = lerp(this.slopeS, slope, 1 - Math.exp(-dt / 0.45));
      this.hCum += this.slopeS * dt * this.cfg.speed;
      // Bends: a slow swing whose size and pace follow the energy; it holds still in silence.
      if (!silent) {
        this.turnPhase += dt * (0.22 + 0.5 * this.intFast);
        const p = this.turnPhase;
        const target = this.cfg.turn * (0.45 + 0.8 * this.intFast) * (0.75 * Math.sin(p) + 0.25 * Math.sin(p * 2.7 + 1.3));
        this.headS = lerp(this.headS, target, 1 - Math.exp(-dt / 0.8));
      }
      this.xCum += this.headS * dt * this.cfg.speed;
      this.track.push({ t: f.t, h: this.hCum, x: this.xCum, hd: this.headS });
    }

    /** Road height, lateral offset and heading at heard time t (reuses one object). */
    trackAt(t) {
      const out = this.tr;
      const tr = this.track;
      const n = tr.length;
      if (!n) {
        out.h = out.x = out.hd = 0;
        return out;
      }
      let a = tr[0];
      let b = a;
      let k = 0;
      if (t >= tr[n - 1].t) {
        // Past the newest sample: keep going straight along the last heading.
        a = b = tr[n - 1];
        out.h = a.h;
        out.x = a.x + a.hd * (t - a.t) * this.cfg.speed;
        out.hd = a.hd;
        return out;
      }
      if (t > a.t) {
        let lo = 0;
        let hi = n - 1;
        while (hi - lo > 1) {
          const mid = (lo + hi) >> 1;
          if (tr[mid].t <= t) lo = mid;
          else hi = mid;
        }
        a = tr[lo];
        b = tr[hi];
        k = (t - a.t) / (b.t - a.t || 1);
      }
      out.h = a.h + (b.h - a.h) * k;
      out.x = a.x + (b.x - a.x) * k;
      out.hd = a.hd + (b.hd - a.hd) * k;
      return out;
    }

    heightAt(t) {
      return this.trackAt(t).h;
    }

    // ---- loop --------------------------------------------------------------

    now() {
      const c = this.engine.ctx;
      return c.currentTime - this.engine.lookahead - (c.outputLatency || c.baseLatency || 0) + this.offset;
    }

    start() {
      this.resetRun();
      this.resetScore();
      this.running = true;
      this.paused = false;
      this.startAt = this.engine.ctx.currentTime;
      this.lastNoteAt = this.startAt;
      cancelAnimationFrame(this.raf);
      this.raf = requestAnimationFrame(this.loop);
    }

    stop() {
      this.running = false;
      cancelAnimationFrame(this.raf);
    }

    loop(ts) {
      if (!this.running) return;
      this.raf = requestAnimationFrame(this.loop);
      const dt = this.lastTs ? Math.min(0.1, (ts - this.lastTs) / 1000) : 0.016;
      this.lastTs = ts;
      const now = this.now();
      if (!this.paused) this.update(now, dt);
      this.draw(now);
    }

    mult() {
      return Math.min(8, 1 + Math.floor(this.combo / 10));
    }

    update(now, dt) {
      const prevX = this.px;
      this.px += (this.targetX - this.px) * (1 - Math.exp(-dt * 18));
      this.vx = dt > 0 ? (this.px - prevX) / dt : 0;

      // Vertical: quick rise, a touch slower fall, so a jump reads as an arc.
      this.jumpT = Math.max(0, this.jumpT - dt);
      const wantUp = this.mouseMode ? this.mouseUp : this.holdUp || this.jumpT > 0;
      const targetY = wantUp ? 1 : 0;
      this.py += (targetY - this.py) * (1 - Math.exp(-dt * (targetY > this.py ? 16 : 10)));
      // The camera follows most of the way up, so the ship stays in view instead of hitting the horizon.
      this.camH = CAM_H + this.py * AIR_Y * 0.75;

      // Audio frame that is being heard right now.
      while (this.frames.length && this.frames[0].t <= now) this.frame = this.frames.shift();
      const f = this.frame;
      if (f) {
        const a = 1 - Math.exp(-dt * 12);
        this.lvl.low = lerp(this.lvl.low, f.low, a);
        this.lvl.mid = lerp(this.lvl.mid, f.mid, a);
        this.lvl.high = lerp(this.lvl.high, f.high, a);
        this.lvl.rms = lerp(this.lvl.rms, f.rms, a);
        const b = 1 - Math.exp(-dt * 20);
        for (let i = 0; i < this.bars.length; i++) this.bars[i] = lerp(this.bars[i], f.bars[i], b);
      }

      // The camera rides the road (it sits Z0 behind the player), and pitches with
      // the slope around the player, so climbs and drops feel physical.
      this.nowT = now;
      const camT = now - Z0 / this.cfg.speed;
      const cam = this.trackAt(camT);
      const target = cam.h;
      const camX = cam.x;
      const camHd = cam.hd;
      const follow = 1 - Math.exp(-dt * 8);
      const fresh = this.hNow === undefined || !Number.isFinite(this.hNow);
      this.hNow = fresh ? target : lerp(this.hNow, target, follow);
      // The camera sits on the road and looks along it, so bends sweep the horizon sideways.
      this.xNow = fresh || !Number.isFinite(this.xNow) ? camX : lerp(this.xNow, camX, follow);
      const prevHead = this.headNow;
      this.headNow = lerp(this.headNow, camHd, 1 - Math.exp(-dt * 4));
      this.turnRate = lerp(this.turnRate, dt > 0 ? (this.headNow - prevHead) / dt : 0, 1 - Math.exp(-dt * 3));
      while (this.track.length > 2 && this.track[1].t < camT - 1) this.track.shift();
      const slope = (this.heightAt(now + 0.5) - this.hNow) / (Z0 + 0.5 * this.cfg.speed);
      this.pitch = lerp(this.pitch, clamp(slope, -0.4, 0.4), 1 - Math.exp(-dt * 3));
      // Half compensation: you see the road tip over a crest or rise in front of you.
      this.hor = clamp(this.H * HOR + this.pitch * this.F * 0.5, this.H * 0.24, this.H * 0.46);
      // Road texture rushes faster downhill and slows on climbs.
      this.travel += dt * this.cfg.speed * clamp(1 - this.pitch * 2.2, 0.5, 2);
      // Diving: speed lines, a wider field of view and a warmer sky.
      const dropTarget = this.opts.fx ? clamp((-this.pitch - 0.05) * 4, 0, 1) : 0;
      this.drop = lerp(this.drop, dropTarget, 1 - Math.exp(-dt * 4));
      this.F = this.Fbase * (1 - 0.08 * this.drop);
      for (const s of this.streaks) {
        s.r += dt * s.v * (0.4 + this.drop * 2.2);
        if (s.r > 1.2) Object.assign(s, this.newStreak(0));
      }

      // Coming back from a hidden tab: let old notes go without punishing.
      const skip = this.lastNow !== undefined && now - this.lastNow > 0.5;
      this.lastNow = now;

      for (const n of this.notes) {
        if (n.state !== 0 || n.dead || n.t > now) continue;
        if (skip) {
          n.state = 3;
          continue;
        }
        const d = Math.abs(this.px - (n.lane - 1));
        const up = this.py > 0.5;
        if (n.kind === 'orb') {
          this.total++;
          if (d < 0.55 && up === n.air) {
            n.state = 1;
            this.hit(n);
          } else {
            n.state = 2;
            this.combo = 0;
          }
        } else if (d < 0.42 && this.py < 0.45) {
          n.state = 1;
          this.crash();
        } else {
          n.state = 2;
          if (d < 0.42) {
            // Jumped over a gate.
            this.score += 20 * this.mult();
            this.popups.push({ text: 'hop!', x: this.ps.x, y: this.ps.y - 60, life: 0.8, max: 0.8, color: '#ffffff', size: 20 });
          }
        }
      }
      this.notes = this.notes.filter((n) => !n.dead && n.t > now - 1);

      for (const p of this.particles) {
        p.life -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 380 * dt;
        p.vx *= 1 - 2 * dt;
        if (p.shard) p.rot += p.vr * dt;
      }
      this.particles = this.particles.filter((p) => p.life > 0);
      for (const p of this.popups) {
        p.life -= dt;
        p.y -= 38 * dt;
      }
      this.popups = this.popups.filter((p) => p.life > 0);

      this.shake = Math.max(0, this.shake - dt);
      this.pulse = Math.max(0, this.pulse - dt * 3);
    }

    hit(n) {
      this.combo++;
      this.hits++;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      const pts = 10 * this.mult();
      this.score += pts;
      this.glowBand = n.c;
      if (this.onFx) this.onFx(this.combo % 25 === 0 ? 'milestone' : 'hit');
      this.pulse = 1;
      const c = COLORS[n.c];
      const { x, y } = this.ps;
      // Glass breaks into shards; neon orbs burst into sparks.
      this.shatter(x, y - this.ps.s * 0.1, c, n.c, this.opts.orbs === 'glow' ? 0 : 14, this.opts.orbs === 'glow' ? 14 : 5);
      this.popups.push({ text: `+${pts}`, x: x + (Math.random() - 0.5) * 30, y: y - 50, life: 0.8, max: 0.8, color: c, size: 18 });
      if (this.combo % 25 === 0) {
        this.popups.push({ text: `${this.combo} combo!`, x: this.W / 2, y: this.H * 0.3, life: 1.4, max: 1.4, color: '#ffffff', size: 34 });
      }
    }

    crash() {
      this.combo = 0;
      this.shake = 0.35;
      if (this.onFx) this.onFx('crash');
      this.score = Math.max(0, this.score - 30);
      const { x, y } = this.ps;
      this.shatter(x, y - this.ps.s * 0.2, '#ff6b85', -1, 22);
      this.popups.push({ text: 'bonk', x, y: y - 60, life: 0.8, max: 0.8, color: '#ff4d6d', size: 20 });
    }

    /** Glass breaking: spinning shards plus a few soft sparks. */
    shatter(x, y, color, band, count, sparks = 5) {
      const k = this.ps.s / 130; // scale with ship size on screen
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = (120 + Math.random() * 320) * k;
        this.particles.push({
          shard: true, x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 160 * k,
          rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 14,
          size: (6 + Math.random() * 14) * k, life: 0.55 + Math.random() * 0.45, max: 1, color,
        });
      }
      if (band >= 0) {
        for (let i = 0; i < sparks; i++) {
          const a = Math.random() * Math.PI * 2;
          const v = (60 + Math.random() * (sparks > 5 ? 260 : 120)) * k;
          this.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60 * k, life: 0.4, max: 0.4, band, size: (14 + Math.random() * 14) * k });
        }
      }
    }

    // ---- rendering ---------------------------------------------------------

    proj(x, y, z) {
      const tr = this.trackAt(this.nowT + (z - Z0) / this.cfg.speed);
      const s = this.F / z;
      // Lateral offset relative to the camera's position and heading.
      const rx = tr.x - (this.xNow || 0) - this.headNow * z;
      return {
        x: this.W / 2 + (x + rx) * s,
        y: this.hor + (this.camH - y - (tr.h - this.hNow)) * s,
        s,
      };
    }

    /** Screen x of things infinitely far away (sun, stars, grid): they swing opposite to the heading. */
    vpx() {
      return this.W / 2 - clamp(this.headNow, -0.6, 0.6) * this.F;
    }

    /** True when the road surface at depth z is hidden behind a nearer crest. */
    hidden(z, screenY) {
      const o = this.occl;
      let i = -1;
      for (let j = 0; j < o.length && o[j].z <= z; j++) i = j;
      return i >= 0 && screenY > o[i].minY + 3;
    }

    /** Depth where notes are born (LOOKAHEAD seconds ahead). */
    far() {
      return Z0 + this.cfg.speed * this.engine.lookahead;
    }

    /** The road is drawn a bit further and fades out. */
    roadFar() {
      return this.far() + this.cfg.speed * 1.2;
    }

    draw(now) {
      const g = this.g;
      if (!this.W || !this.H) return;
      g.save();
      g.clearRect(0, 0, this.W, this.H);
      if (this.shake > 0 && this.opts.shake) {
        const k = 18 * this.shake;
        g.translate((Math.random() - 0.5) * k, (Math.random() - 0.5) * k);
      }
      this.drawSky(now);
      this.drawGround(now);
      this.drawTrack(now);
      this.drawNotes(now);
      this.drawPlayer(now);
      this.drawFx();
      g.restore();
      this.drawHud();
    }

    drawSky(now) {
      const { g, W, H, hor, lvl } = this;
      const sky = g.createLinearGradient(0, 0, 0, hor);
      sky.addColorStop(0, 'rgba(8,6,26,0.86)');
      sky.addColorStop(0.7, 'rgba(34,16,72,0.76)');
      sky.addColorStop(1, 'rgba(96,34,112,0.82)');
      g.fillStyle = sky;
      g.fillRect(0, 0, W, hor);
      if (this.drop > 0.01) {
        const tint = g.createLinearGradient(0, 0, 0, hor);
        tint.addColorStop(0, 'rgba(255,95,162,0)');
        tint.addColorStop(1, `rgba(255,95,162,${0.28 * this.drop})`);
        g.fillStyle = tint;
        g.fillRect(0, 0, W, hor);
      }

      g.fillStyle = '#ffffff';
      const skyShift = this.vpx() - W / 2;
      for (const s of this.stars) {
        const tw = 0.35 + 0.65 * Math.abs(Math.sin(now * 0.7 + s.p));
        g.globalAlpha = tw * (0.3 + lvl.high * 0.5);
        const sx = (((s.x * W + skyShift) % W) + W) % W;
        g.fillRect(sx, s.y * hor * 0.92, s.r, s.r);
      }
      g.globalAlpha = 1;

      // Sun, breathing with the bass.
      const R = Math.min(W, H) * 0.17 * (1 + lvl.low * 0.06);
      const cx = this.vpx();
      const cy = hor - R * 0.28;
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.22 + lvl.low * 0.22;
      g.drawImage(this.sprites[0], cx - R * 2.4, cy - R * 2.4, R * 4.8, R * 4.8);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';

      g.save();
      g.beginPath();
      g.rect(0, 0, W, hor);
      g.clip();
      const sg = g.createLinearGradient(0, cy - R, 0, cy + R);
      sg.addColorStop(0, '#ffe3a3');
      sg.addColorStop(0.5, '#ff8fb1');
      sg.addColorStop(1, '#b14cff');
      g.fillStyle = sg;
      g.beginPath();
      g.arc(cx, cy, R, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(62,24,96,0.95)';
      const drift = (now * 0.04) % 1;
      for (let i = 0; i < 7; i++) {
        const k = (i + drift) / 7;
        g.fillRect(cx - R, cy + R * (0.05 + k * 0.95), R * 2, R * (0.015 + k * 0.07));
      }
      g.restore();

      // Equalizer around the sun: bass close to it, highs further out.
      if (!this.opts.eq) return;
      const n = this.bars.length;
      const bw = (W * 0.5 - R * 1.2) / n;
      g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < n; i++) {
        const v = this.bars[i];
        const h = v * v * H * 0.14;
        if (h < 1) continue;
        g.fillStyle = rgba(i < n / 3 ? COLORS[0] : i < (2 * n) / 3 ? COLORS[1] : COLORS[2], 0.06 + 0.2 * v);
        g.fillRect(cx + R * 1.2 + i * bw, hor - h, bw * 0.65, h);
        g.fillRect(cx - R * 1.2 - (i + 1) * bw + bw * 0.35, hor - h, bw * 0.65, h);
      }
      g.globalCompositeOperation = 'source-over';
    }

    drawGround(now) {
      const { g, W, H, hor, F } = this;
      const gr = g.createLinearGradient(0, hor, 0, H);
      gr.addColorStop(0, 'rgba(40,14,72,0.95)');
      gr.addColorStop(1, 'rgba(6,4,18,0.98)');
      g.fillStyle = gr;
      g.fillRect(0, hor, W, H - hor);
      g.fillStyle = rgba('#ff5fa2', 0.45 + this.lvl.low * 0.4);
      g.fillRect(0, hor - 1, W, 2);

      g.strokeStyle = 'rgba(177,140,255,0.12)';
      g.lineWidth = 1;
      g.beginPath();
      const vx = this.vpx();
      for (let i = -16; i <= 16; i++) {
        const x = i * 1.6;
        g.moveTo(vx + (x * F) / NEAR, hor + (this.camH * F) / NEAR);
        g.lineTo(vx + (x * F) / 80, hor + (this.camH * F) / 80);
      }
      const step = 3;
      const off = this.travel % step;
      for (let z = NEAR + step - off; z < 80; z += step) {
        const y = hor + (this.camH * F) / z;
        g.moveTo(0, y);
        g.lineTo(W, y);
      }
      g.stroke();
    }

    drawTrack(now) {
      const g = this.g;
      // The road goes on past the spawn point and dissolves into haze.
      const far = this.roadFar();
      const fogLen = far * 0.35;
      const fog = (z) => {
        const t = clamp((far - z) / fogLen, 0, 1);
        return t * t * (3 - 2 * t);
      };
      const travel = this.travel;
      // Segment boundaries sit on fixed world positions, so stripes scroll smoothly.
      // Each stripe is split into SUB segments so hills bend smoothly.
      const step = STRIPE / SUB;
      const jStart = Math.ceil((travel + NEAR - Z0) / step);
      const pts = [{ z: NEAR, k: Math.floor((jStart - 1) / SUB) }];
      for (let j = jStart; ; j++) {
        const z = j * step - travel + Z0;
        if (z >= far) break;
        pts.push({ z, k: Math.floor(j / SUB) });
      }
      pts.push({ z: far, k: pts[pts.length - 1].k });
      const pr = pts.map((p) => ({
        l: this.proj(-HALF_W, 0, p.z),
        r: this.proj(HALF_W, 0, p.z),
        a: this.proj(-0.5, 0, p.z),
        b: this.proj(0.5, 0, p.z),
      }));
      let minY = Infinity;
      this.occl = pts.map((p, i) => {
        minY = Math.min(minY, (pr[i].l.y + pr[i].r.y) / 2);
        return { z: p.z, minY };
      });

      for (let i = pts.length - 2; i >= 0; i--) {
        const n = pr[i];
        const f = pr[i + 1];
        const fade = clamp(1 - (pts[i].z - Z0) / (far - Z0), 0, 1);
        const fg = fog(pts[i + 1].z);
        if (fg <= 0.01) continue;
        const odd = pts[i].k & 1;
        g.fillStyle = odd ? `rgba(48,26,100,${(0.55 + 0.35 * fade) * fg})` : `rgba(30,18,68,${(0.55 + 0.35 * fade) * fg})`;
        g.beginPath();
        g.moveTo(n.l.x, n.l.y + 0.5);
        g.lineTo(n.r.x, n.r.y + 0.5);
        g.lineTo(f.r.x, f.r.y);
        g.lineTo(f.l.x, f.l.y);
        g.closePath();
        g.fill();
        if (odd) {
          g.strokeStyle = `rgba(210,190,255,${(0.12 + 0.3 * fade) * fg})`;
          g.lineWidth = Math.max(1, n.a.s * 0.025);
          g.beginPath();
          g.moveTo(n.a.x, n.a.y);
          g.lineTo(f.a.x, f.a.y);
          g.moveTo(n.b.x, n.b.y);
          g.lineTo(f.b.x, f.b.y);
          g.stroke();
        }
      }

      // Neon rails.
      // Drawn per segment so they can fade into the haze too.
      const rail = (side, color, level) => {
        for (let i = 1; i < pr.length; i++) {
          const a = pr[i - 1][side];
          const b = pr[i][side];
          if (b.y > this.occl[i - 1].minY + 2) break; // the rest is behind a crest
          const fg = fog(pts[i].z);
          if (fg <= 0.01) break;
          g.beginPath();
          g.moveTo(a.x, a.y);
          g.lineTo(b.x, b.y);
          g.strokeStyle = rgba(color, (0.18 + level * 0.25) * fg);
          g.lineWidth = 8;
          g.stroke();
          g.strokeStyle = rgba(color, (0.75 + level * 0.25) * fg);
          g.lineWidth = 2;
          g.stroke();
        }
      };
      g.globalCompositeOperation = 'lighter';
      const byLane = this.opts.colors !== 'band';
      rail('l', COLORS[0], this.lvl.low);
      rail('r', byLane ? COLORS[2] : COLORS[1], this.lvl.mid);

      // Catch line.
      const a = this.proj(-HALF_W, 0, Z0);
      const b = this.proj(HALF_W, 0, Z0);
      g.strokeStyle = `rgba(255,255,255,${0.12 + this.pulse * 0.3})`;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();

      // Strike pads on the catch line, Guitar Hero style: one per lane, the current one lit, keys 1 2 3 under them.
      const cur = Math.round(this.px) + 1;
      g.textAlign = 'center';
      g.textBaseline = 'top';
      for (let l = 0; l < 3; l++) {
        const p = this.proj(l - 1, 0, Z0);
        const col = byLane ? COLORS[l] : '#ffffff';
        const on = l === cur;
        g.strokeStyle = rgba(col, on ? 0.75 + this.pulse * 0.25 : 0.28);
        g.lineWidth = on ? 3 : 2;
        g.beginPath();
        g.ellipse(p.x, p.y, p.s * 0.34, p.s * 0.075, 0, 0, Math.PI * 2);
        g.stroke();
        if (this.opts.hints) {
          g.font = `700 ${Math.max(11, Math.round(p.s * 0.08))}px ${FONT}`;
          g.fillStyle = rgba(col, on ? 0.8 : 0.4);
          g.fillText(String(l + 1), p.x, p.y + p.s * 0.1);
        }
      }
      g.globalCompositeOperation = 'source-over';
    }

    drawNotes(now) {
      const g = this.g;
      const far = this.far();
      const sp = this.cfg.speed;
      const lv = [this.lvl.low, this.lvl.mid, this.lvl.high];
      for (let i = this.notes.length - 1; i >= 0; i--) {
        const n = this.notes[i];
        if (n.state === 1 || n.state === 3 || n.dead) continue;
        const z = Z0 + (n.t - now) * sp;
        if (z < NEAR || z > far) continue;
        // Materialize: grow in with a little overshoot over the first ~0.6 s of the trip.
        const born = clamp((far - z) / (sp * 0.6), 0, 1);
        const grow = born < 1 ? Math.max(0, easeOutBack(born)) : 1;
        // Passed notes fade out quickly instead of blobbing past the camera.
        const passed = n.state === 2 ? 0.15 * clamp((z - NEAR) / (Z0 - NEAR), 0, 1) : 1;
        const alpha = clamp(born * 1.6, 0, 1) * passed;
        if (alpha <= 0.01 || grow <= 0.01) continue;
        const x = n.lane - 1;
        if (n.kind === 'orb') {
          const p = this.proj(x, 0.32 + (n.air ? AIR_Y : 0), z);
          if (this.hidden(z, p.y)) continue; // behind a hill
          const size = 0.8 * p.s * grow * (1 + lv[n.band] * 0.12);
          const q = this.proj(x, 0, z);
          const c = COLORS[n.c];
          g.globalCompositeOperation = 'lighter';
          // Contact shadow on the road grounds the ball (fainter under floating ones).
          g.globalCompositeOperation = 'source-over';
          g.globalAlpha = alpha * (n.air ? 0.25 : 0.55);
          g.fillStyle = this.shadowGrad;
          g.save();
          g.translate(q.x, q.y);
          g.scale(size * 0.5, size * 0.12);
          g.beginPath();
          g.arc(0, 0, 1, 0, Math.PI * 2);
          g.fill();
          g.restore();
          g.globalCompositeOperation = 'lighter';
          if (born < 1) {
            // Birth ring expanding out of the haze.
            const rr = p.s * (0.3 + born * 0.9);
            g.globalAlpha = (1 - born) * 0.8;
            g.strokeStyle = rgba(c, 0.9);
            g.lineWidth = Math.max(1, p.s * 0.025);
            g.beginPath();
            g.arc(p.x, p.y, rr, 0, Math.PI * 2);
            g.stroke();
          }
          if (n.air) {
            // A light beam marks the lane, a ring on the road says "up here".
            const beam = g.createLinearGradient(0, q.y, 0, p.y);
            beam.addColorStop(0, rgba(c, 0));
            beam.addColorStop(1, rgba(c, 0.45));
            g.globalAlpha = alpha;
            g.fillStyle = beam;
            const bw = Math.max(1.5, p.s * 0.05);
            g.fillRect(p.x - bw / 2, p.y, bw, q.y - p.y);
            g.strokeStyle = rgba(c, 0.5);
            g.lineWidth = Math.max(1, p.s * 0.02);
            g.beginPath();
            g.ellipse(q.x, q.y, size * 0.32, size * 0.08, 0, 0, Math.PI * 2);
            g.stroke();
          }
          if (this.opts.orbs === 'glow') {
            // Classic neon orb.
            g.globalAlpha = alpha;
            const glow = size * 1.25;
            g.drawImage(this.sprites[n.c], p.x - glow / 2, p.y - glow / 2, glow, glow);
          } else {
            // Soft colored halo so the glass still reads on a dark road, then the glass itself.
            g.globalAlpha = alpha * 0.5;
            const halo = size * 1.7;
            g.drawImage(this.sprites[n.c], p.x - halo / 2, p.y - halo / 2, halo, halo);
            g.globalCompositeOperation = 'source-over';
            g.globalAlpha = alpha;
            g.drawImage(this.glass[n.c], p.x - size / 2, p.y - size / 2, size, size);
          }
          if (!n.air) {
            // Reflection on the road.
            g.globalCompositeOperation = 'lighter';
            g.globalAlpha = alpha * 0.25;
            g.drawImage(this.sprites[n.c], q.x - size * 0.55, q.y - size * 0.1, size * 1.1, size * 0.2);
          }
        } else {
          if (this.hidden(z, this.proj(x, 0.62, z).y)) continue;
          // A pane of red glass standing on the road.
          const hw = 0.4 * grow;
          const a = this.proj(x - hw, 0, z);
          const b = this.proj(x + hw, 0.7 * grow, z);
          const w = b.x - a.x;
          const h = a.y - b.y;
          g.globalCompositeOperation = 'lighter';
          g.globalAlpha = alpha * 0.45;
          g.drawImage(this.redSprite, a.x - w * 0.3, b.y - h * 0.3, w * 1.6, h * 1.6);
          g.globalCompositeOperation = 'source-over';
          g.globalAlpha = alpha;
          const glassFill = g.createLinearGradient(a.x, b.y, b.x, a.y);
          glassFill.addColorStop(0, 'rgba(255,120,150,0.30)');
          glassFill.addColorStop(1, 'rgba(255,60,100,0.14)');
          g.fillStyle = glassFill;
          g.fillRect(a.x, b.y, w, h);
          // Diagonal sheen.
          g.fillStyle = 'rgba(255,255,255,0.22)';
          g.beginPath();
          g.moveTo(a.x + w * 0.12, a.y);
          g.lineTo(a.x + w * 0.32, a.y);
          g.lineTo(a.x + w * 0.62, b.y);
          g.lineTo(a.x + w * 0.42, b.y);
          g.closePath();
          g.fill();
          g.strokeStyle = 'rgba(255,190,205,0.9)';
          g.lineWidth = Math.max(1.2, a.s * 0.02);
          g.strokeRect(a.x, b.y, w, h);
        }
      }
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }

    drawPlayer(now) {
      const g = this.g;
      const bob = Math.sin(now * 3) * 0.03 + this.lvl.low * 0.05;
      const p = this.proj(this.px, 0.16 + bob + this.py * AIR_Y, Z0);
      const q = this.proj(this.px, 0, Z0);
      this.ps = p;
      this.groundY = q.y;
      const s = p.s;

      // Hint: the next orb is on the other level.
      const next = this.notes.find((n) => n.state === 0 && n.kind === 'orb' && !n.dead);
      if (this.opts.hints && next && next.air !== this.py > 0.5 && next.t - now < 0.9) {
        const k = 0.5 + 0.5 * Math.sin(now * 14);
        const dir = next.air ? -1 : 1;
        const ay = p.y + dir * s * (0.32 + 0.05 * k);
        g.strokeStyle = `rgba(255,255,255,${0.45 + 0.4 * k})`;
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(p.x - s * 0.1, ay - dir * s * 0.06);
        g.lineTo(p.x, ay);
        g.lineTo(p.x + s * 0.1, ay - dir * s * 0.06);
        g.stroke();
      }

      // Shadow on the road, smaller and fainter the higher we fly.
      const sh = 1 - this.py * 0.45;
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = (0.45 + this.pulse * 0.55) * sh;
      g.drawImage(this.sprites[this.glowBand], q.x - s * 0.7 * sh, q.y - s * 0.12 * sh, s * 1.4 * sh, s * 0.24 * sh);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
      this.drawShip(now, bob);
    }

    /**
     * Low-poly metal ship built in world space and projected like everything else,
     * so on a side lane it points along the lane (towards the vanishing point).
     */
    drawShip(now, bob) {
      const g = this.g;
      // Bank with lane changes and lean into the bends.
      const roll = clamp(-this.vx * 0.22 - this.turnRate * 1.4, -0.6, 0.6);
      const pitch = (this.py - this.lastPy || 0) * 4; // nose up while climbing to the upper level
      this.lastPy = this.py;
      const baseY = 0.16 + bob + this.py * AIR_Y;
      const cr = Math.cos(roll);
      const sr = Math.sin(roll);
      const V = (x, y, z) => {
        const ry = y + z * clamp(pitch, -0.3, 0.3);
        return this.proj(this.px + x * cr - ry * sr, baseY + x * sr + ry * cr, Z0 + z);
      };
      const N = V(0, 0.03, 0.62); // nose
      const P = V(0, 0.17, 0.02); // spine / cockpit ridge
      const L = V(-0.46, 0, -0.18); // left wingtip
      const R = V(0.46, 0, -0.18); // right wingtip
      const T = V(0, 0.04, -0.24); // tail
      const C = V(0, 0.12, 0.22); // canopy point

      const face = (pts, c0, c1) => {
        const grad = g.createLinearGradient(pts[0].x, pts[0].y, pts[pts.length - 1].x, pts[pts.length - 1].y);
        grad.addColorStop(0, c0);
        grad.addColorStop(1, c1);
        g.fillStyle = grad;
        g.beginPath();
        g.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
        g.closePath();
        g.fill();
      };
      // Light from the sun ahead and above: the side facing it gets the bright chrome.
      const lit = 0.5 + roll * 0.6;
      const shade = (v) => {
        const k = clamp(v, 0, 1);
        const c = Math.round(70 + 170 * k);
        return `rgb(${c},${c + 4},${Math.min(255, c + 22)})`;
      };
      face([N, P, L], shade(0.95 - (1 - lit) * 0.4), shade(0.45 - (1 - lit) * 0.3));
      face([N, R, P], shade(0.75 - lit * 0.35), shade(0.3 - lit * 0.2));
      face([P, T, L], shade(0.35), shade(0.15));
      face([P, R, T], shade(0.25), shade(0.08));

      // Cockpit glass.
      g.fillStyle = 'rgba(120,220,255,0.75)';
      g.beginPath();
      g.moveTo(C.x, C.y);
      g.lineTo(P.x + (L.x - P.x) * 0.12, P.y + (L.y - P.y) * 0.12);
      g.lineTo(P.x, P.y);
      g.lineTo(P.x + (R.x - P.x) * 0.12, P.y + (R.y - P.y) * 0.12);
      g.closePath();
      g.fill();

      // Specular glint running along the ridge.
      g.strokeStyle = `rgba(255,255,255,${0.55 + 0.35 * Math.sin(now * 2.3)})`;
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(N.x, N.y);
      g.lineTo(P.x, P.y);
      g.lineTo(T.x, T.y);
      g.stroke();

      // Neon trim on the wing edges, in the color of the last orb.
      g.globalCompositeOperation = 'lighter';
      g.strokeStyle = rgba(COLORS[this.glowBand], 0.55 + this.pulse * 0.45);
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(L.x, L.y);
      g.lineTo(N.x, N.y);
      g.lineTo(R.x, R.y);
      g.stroke();

      // Engine glow at the tail.
      g.globalAlpha = 0.6 + Math.random() * 0.25;
      const flame = T.s * (0.3 + this.lvl.rms * 0.6);
      g.drawImage(this.softSprite, T.x - flame / 2, T.y - flame * 0.35, flame, flame);
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }

    newStreak(r) {
      return { a: Math.random() * Math.PI * 2, r, v: 0.5 + Math.random() * 0.8 };
    }

    /** Speed lines flying out of the vanishing point while diving downhill. */
    drawStreaks() {
      if (this.drop < 0.03) return;
      const { g, W, H, hor } = this;
      const R = Math.max(W, H) * 0.75;
      g.globalCompositeOperation = 'lighter';
      g.lineWidth = 2;
      for (const s of this.streaks) {
        const r0 = s.r * R;
        const r1 = r0 + 20 + this.drop * 140 * s.v;
        const ca = Math.cos(s.a);
        const sa = Math.sin(s.a);
        if (Math.abs(ca) < 0.25) continue; // keep the road area clear
        g.strokeStyle = `rgba(255,220,240,${0.3 * this.drop * clamp(s.r * 2, 0, 1)})`;
        g.beginPath();
        g.moveTo(W / 2 + ca * r0, hor + sa * r0 * 0.6);
        g.lineTo(W / 2 + ca * r1, hor + sa * r1 * 0.6);
        g.stroke();
      }
      g.globalCompositeOperation = 'source-over';
    }

    drawFx() {
      const g = this.g;
      this.drawStreaks();
      for (const p of this.particles) {
        g.globalAlpha = clamp(p.life / p.max, 0, 1);
        if (p.shard) {
          // Glass shard: a thin tinted triangle with a bright edge.
          g.globalCompositeOperation = 'source-over';
          g.save();
          g.translate(p.x, p.y);
          g.rotate(p.rot);
          const s = p.size;
          g.beginPath();
          g.moveTo(-s * 0.5, -s * 0.3);
          g.lineTo(s * 0.55, -s * 0.1);
          g.lineTo(-s * 0.1, s * 0.5);
          g.closePath();
          g.fillStyle = rgba(p.color, 0.35);
          g.fill();
          g.strokeStyle = 'rgba(255,255,255,0.8)';
          g.lineWidth = 1;
          g.stroke();
          g.restore();
        } else {
          g.globalCompositeOperation = 'lighter';
          g.drawImage(this.sprites[p.band], p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
        }
      }
      g.globalCompositeOperation = 'source-over';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (const p of this.popups) {
        g.globalAlpha = clamp(p.life / p.max, 0, 1);
        g.font = `700 ${p.size}px ${FONT}`;
        g.fillStyle = p.color;
        g.fillText(p.text, p.x, p.y);
      }
      g.globalAlpha = 1;
    }

    drawHud() {
      const { g, W, H } = this;
      const ctx = this.engine.ctx;
      const t = ctx.currentTime;

      g.textAlign = 'left';
      g.textBaseline = 'top';
      g.fillStyle = '#ffffff';
      g.font = `700 34px ${FONT}`;
      g.fillText(this.score.toLocaleString(), 28, 22);
      g.font = `600 14px ${FONT}`;
      g.fillStyle = 'rgba(255,255,255,0.75)';
      const acc = this.total ? Math.round((this.hits / this.total) * 100) : 100;
      g.fillText(`×${this.mult()}   combo ${this.combo}   ${acc}%`, 30, 64);
      if (this.best) {
        g.fillStyle = 'rgba(255,255,255,0.5)';
        g.fillText(`best ${this.best.toLocaleString()}`, 30, 86);
      }

      if (this.song) {
        g.textAlign = 'center';
        g.font = `600 15px ${FONT}`;
        g.fillStyle = 'rgba(255,255,255,0.88)';
        g.fillText(fit(g, this.song.title, W * 0.4), W / 2, 22);
        g.font = `500 13px ${FONT}`;
        g.fillStyle = 'rgba(255,255,255,0.5)';
        g.fillText(fit(g, this.song.artist || '', W * 0.4), W / 2, 42);
      }

      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const since = t - this.startAt;
      const L = this.engine.lookahead;
      let msg = '';
      if (since < L) {
        g.font = `700 64px ${FONT}`;
        g.fillStyle = 'rgba(255,255,255,0.92)';
        g.fillText(String(Math.ceil(L - since)), W / 2, H * 0.62);
        msg = 'Get ready, the road is filling up';
      } else if (this.engine.blocked) {
        msg = "Can't read the audio of this tab. Another audio extension may be in the way.";
      } else if (t - this.lastNoteAt > 5) {
        msg = 'Play a song to start surfing ♪';
      }
      if (msg) {
        g.font = `600 17px ${FONT}`;
        g.fillStyle = 'rgba(255,255,255,0.8)';
        g.fillText(msg, W / 2, H * 0.74);
      }

      // Controls line: for the first 20 s, and again for a while after a gamepad connects.
      const left = Math.max(20 - since, (this.padHintUntil || 0) - t);
      if (left > 0 && this.opts.hints) {
        g.globalAlpha = clamp(left / 3, 0, 1) * 0.65;
        g.font = `500 13px ${FONT}`;
        g.fillStyle = '#ffffff';
        const text = this.gamepad
          ? '🎮  Stick / D-pad move   ·   A or RT jump, hold to fly   ·   B land   ·   Y pause   ·   Start settings   ·   Back close'
          : '← → or 1 2 3 lanes   ·   ↑ / W / Space jump, hold to fly   ·   P pause   ·   O settings   ·   Esc close';
        g.fillText(text, W / 2, H - 22);
        g.globalAlpha = 1;
      }
      if (this.offsetShownUntil > t) {
        g.font = `600 15px ${FONT}`;
        g.fillStyle = '#ffd166';
        const ms = Math.round(this.offset * 1000);
        g.fillText(`sync ${ms > 0 ? '+' : ''}${ms} ms`, W / 2, H - 46);
      }
      if (this.paused) {
        g.fillStyle = 'rgba(7,5,26,0.55)';
        g.fillRect(0, 0, W, H);
        g.fillStyle = '#ffffff';
        g.font = `800 56px ${FONT}`;
        g.fillText('Paused', W / 2, H * 0.45);
        g.font = `500 15px ${FONT}`;
        g.fillStyle = 'rgba(255,255,255,0.7)';
        g.fillText(this.gamepad ? 'Press Y or play the song to continue' : 'Press P or play the song to continue', W / 2, H * 0.45 + 50);
      }
    }
  }

  YS.Game = Game;
})();
