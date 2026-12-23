/*
 * Game state and rules, independent of rendering.
 *
 * Time model: an onset detected at analyser time t is heard at t + LOOKAHEAD
 * + outputLatency. Game "now" is the heard time, so a note reaches the ship
 * exactly when now === note.t.
 */
import type { Frame, Onset } from '../audio/engine';
import { BAR_COUNT } from '../audio/engine';
import { Track, newSample } from './track';
import {
  type Cfg, type Options, CAM_BACK, DEFAULTS, JUMP_T, LAYOUTS, PHRASE, clamp, damp, lerp, makeCfg,
} from './config';

export type NoteKind = 'orb' | 'block';
/** 0 = coming, 1 = hit / crashed, 2 = missed / passed, 3 = skipped (tab was hidden). */
export type NoteState = 0 | 1 | 2 | 3;

export interface Note {
  id: number;
  t: number;
  lane: number;
  band: number;
  c: number; // color index
  kind: NoteKind;
  air: boolean;
  strength: number;
  state: NoteState;
  dead?: boolean;
}

export type GameEvent = 'hit' | 'miss' | 'crash' | 'hop' | 'beat' | 'milestone' | RoadEvent;
/** Road events as the ship reaches them: takeoff and landing of a glide, a rush, a corkscrew, a tunnel. */
export type RoadEvent = 'glide' | 'land' | 'rush' | 'cork' | 'tunnel';

let nextId = 1;

export class GameState {
  opts: Options = { ...DEFAULTS };
  cfg: Cfg = makeCfg(this.opts);
  track = new Track();
  notes: Note[] = [];
  /** Audio frames waiting to be heard, and the one being heard now. */
  private frames: Frame[] = [];
  frame: Frame | null = null;
  lvl = { low: 0, mid: 0, high: 0, rms: 0 };
  bars = new Float32Array(BAR_COUNT);

  // Player: x in lanes (-1..1), y 0 = road, 1 = upper level.
  px = 0;
  targetX = 0;
  vx = 0;
  py = 0;
  private holdUp = false;
  private jumpT = 0;
  /** Toggle jump: up until the next press. */
  private stayUp = false;
  /** A finger is on the upper level. */
  private thumbUp = false;
  mouseMode = false;
  /** Visualizer: the ship flies itself. */
  auto = false;
  private autoUp = false;
  private autoRate = 18;
  private graceUntil = -1;
  private mouseUp = false;
  private mouseAnchor: { x: number; y: number } | null = null;

  // Note placement.
  private layout = 0;
  private noteCount = 0;
  // Upper level comes in short runs with a rest on the road between them.
  private airMode = false;
  private airRun = 0;
  private groundRun = 0;
  private overstay = 0;
  /** Notes in a row in the current lane. */
  private streak = 0;
  /** How long the current line may get. */
  private runLimit = Infinity;
  /** The lane before the last lane change. */
  private cameFrom = 1;
  private prevNote: Note | null = null;
  private lastBlockT = -1;
  /** Gems along a glide's arc: when the last one was placed and its lane. */
  private glideGemT = -1;
  private glideLane = 1;
  private glideCount = 0;
  /** Road under the ship in the last frame, to notice events as they arrive. */
  private was = { gp: 0, rs: 0, rl: 0, tn: 0 };

  score = 0;
  combo = 0;
  maxCombo = 0;
  /** The combo the last miss put an end to. */
  broke = 0;
  hits = 0;
  total = 0;

  offset = 0;
  running = false;
  paused = false;
  startAt = 0;
  /** Wall clock (s) of the last detected note, to notice that nothing is playing. */
  lastNoteAt = 0;
  now = 0;
  private lastNow: number | undefined;

  /** Diving downhill 0..1 (drives speed effects). */
  drop = 0;
  pitch = 0;
  pulse = 0;
  shake = 0;
  /** Color of the last caught orb (ship trim). */
  glowC = 1;

  onEvent: (type: GameEvent, note: Note | null) => void = () => {};

  private tmp = newSample();
  private here = newSample();

  setOptions(o: Options) {
    this.opts = { ...o };
    this.cfg = makeCfg(this.opts);
    this.offset = o.offset;
    if (!o.mouse) this.keyInput();
    // No upper level: nothing to jump for, the ship stays on the road.
    if (!o.air) {
      this.holdUp = this.stayUp = this.thumbUp = false;
      this.jumpT = 0;
    } else if (o.jump !== 'toggle') this.stayUp = false;
  }

  mult() {
    return Math.min(8, 1 + Math.floor(this.combo / 10));
  }

  start(t0: number, ctxTime: number) {
    this.notes = [];
    this.frames = [];
    this.frame = null;
    this.px = this.targetX = this.vx = this.py = 0;
    this.holdUp = this.stayUp = this.thumbUp = false;
    this.jumpT = 0;
    this.keyInput();
    this.layout = 0;
    this.noteCount = 0;
    this.airMode = false;
    this.airRun = 0;
    this.groundRun = 6;
    this.overstay = 0;
    this.streak = 0;
    this.cameFrom = 1;
    this.prevNote = null;
    this.lastBlockT = -1;
    this.glideGemT = -1;
    this.glideCount = 0;
    this.was = { gp: 0, rs: 0, rl: 0, tn: 0 };
    this.drop = this.pitch = this.pulse = this.shake = 0;
    this.lastNow = undefined;
    this.graceUntil = -1;
    this.track.reset(t0);
    this.resetScore();
    this.running = true;
    this.paused = false;
    this.startAt = ctxTime;
    this.lastNoteAt = performance.now() / 1000;
  }

  stop() {
    this.running = false;
    // Back on the middle lane and on the ground, so the title menu finds the ship where it expects it.
    this.px = this.targetX = this.vx = this.py = 0;
    this.holdUp = this.stayUp = this.thumbUp = false;
    this.jumpT = 0;
  }

  resetScore() {
    this.score = this.combo = this.maxCombo = this.hits = this.total = 0;
  }

  // ---- input ----------------------------------------------------------------

  /** Keys, stick or buttons were used: hand control back from the mouse. */
  keyInput() {
    this.mouseMode = false;
    this.mouseAnchor = null;
  }

  move(dir: number) {
    this.keyInput();
    this.targetX = clamp(Math.round(this.targetX) + dir, -1, 1);
  }

  /** Takes the gems and barriers off a stretch of road, uncounted. */
  clearRoad(from: number, to: number) {
    for (const n of this.notes) if (n.state === 0 && n.t >= from && n.t < to) n.dead = true;
  }

  /** Back to the middle lane, whoever is steering. The mouse has to move on purpose to take over again. */
  center() {
    this.keyInput();
    this.targetX = 0;
  }

  /** The outer lane the ship is in: -1 left, 1 right, 0 in the middle. */
  side(): -1 | 0 | 1 {
    return this.px < -0.5 ? -1 : this.px > 0.5 ? 1 : 0;
  }

  /** Number keys, Guitar Hero style: straight to lane 0, 1 or 2. */
  lane(i: number) {
    this.keyInput();
    this.targetX = clamp(i - 1, -1, 1);
  }

  /**
   * Up pressed: jump. Held: keep flying. With the toggle jump a press goes up and stays there,
   * the next press lands. Only with the upper level on. Doesn't touch steering, so it works with the mouse too.
   */
  up(down: boolean) {
    if (!this.opts.air) return;
    if (this.opts.jump === 'toggle') {
      if (down && !this.holdUp) this.stayUp = !this.stayUp;
    } else if (down && !this.holdUp) this.jumpT = JUMP_T;
    this.holdUp = down;
  }

  /** Touch: up while the finger is on the upper level, and at least a hop. The toggle jump is for keys and buttons. */
  fly(on: boolean) {
    if (!this.opts.air) return;
    if (on && !this.thumbUp) this.jumpT = JUMP_T;
    this.thumbUp = on;
  }

  /** Touch: the ship goes where the finger drags it, between the lanes too. */
  drag(x: number) {
    this.keyInput();
    this.targetX = clamp(x, -1, 1);
  }

  /** Analog stick: continuous lane position; null = released, settle on the nearest lane. */
  analog(x: number | null) {
    this.keyInput();
    if (x === null) this.targetX = clamp(Math.round(this.px), -1, 1);
    else this.targetX = clamp(x * 1.2, -1, 1);
  }

  /** Down pressed: drop back to the road right away. */
  land() {
    this.holdUp = this.stayUp = this.thumbUp = false;
    this.jumpT = 0;
  }

  /**
   * Mouse: lane from the horizontal position, fly when above the ship.
   * Takes over only after a deliberate move, so a bumped mouse doesn't steal the ship from the keys.
   */
  pointer(clientX: number, clientY: number, lanePos: number, aboveShip: boolean) {
    if (!this.mouseMode) {
      const a = this.mouseAnchor;
      if (!a) {
        this.mouseAnchor = { x: clientX, y: clientY };
        return;
      }
      if (Math.hypot(clientX - a.x, clientY - a.y) < 40) return;
    }
    this.mouseMode = true;
    this.targetX = clamp(lanePos, -1, 1);
    this.mouseUp = aboveShip;
  }

  // ---- feed from the audio engine -----------------------------------------------

  addNote(n: Onset) {
    const cfg = this.cfg;
    const ev = this.track.front;
    // A rush is fast: fewer gems, so every one can still be reached.
    if (ev === 'rush' && this.prevNote && n.t - this.prevNote.t < cfg.rushGap) return;
    this.placeNote(n, ev === 'glide' || ev === 'rush');
  }

  /** `calm`: on the road only (no upper level, no barriers) and gentle lane changes. */
  private placeNote(n: Onset, calm: boolean) {
    const cfg = this.cfg;
    if (!this.opts.layouts) this.layout = 0;
    else if (this.noteCount > 0 && this.noteCount % PHRASE === 0) {
      let next = this.layout;
      while (next === this.layout) next = (Math.random() * LAYOUTS.length) | 0;
      this.layout = next;
    }
    this.noteCount++;
    const p = this.prevNote;
    const gap = p ? n.t - p.t : 9;

    // Upper level, Beat Saber style: an accent on mids/highs starts a short flying run,
    // then the road gets a rest of several notes before the next one.
    let air = false;
    if (!this.opts.air) {
      this.airMode = false;
      this.groundRun = 4;
    } else {
      let want = this.airMode ? this.airRun > 0 : this.groundRun <= 0 && n.band !== 0 && n.strength > cfg.airK;
      // A level flip needs a breath. If the notes are too tight, hold the level a little longer (not forever).
      if (want !== this.airMode && gap < 0.24 && this.overstay < 3) {
        want = this.airMode;
        this.overstay++;
      }
      if (want !== this.airMode) {
        this.airMode = want;
        this.overstay = 0;
        if (want) this.airRun = cfg.airRun + ((Math.random() * 2) | 0);
        else this.groundRun = cfg.airRest + ((Math.random() * 4) | 0);
      }
      if (this.airMode) this.airRun--;
      else this.groundRun--;
      air = this.airMode;
    }
    if (calm && air) {
      this.airMode = air = false;
      this.groundRun = cfg.airRest;
    }

    // The band picks the lane, then it is pulled towards what the player can reach in time:
    // close notes stay in the lane, far lanes go through the middle one, and easier modes
    // keep a few notes in a row and never change the lane and the level at once.
    let lane = LAYOUTS[this.layout][n.band];
    if (p && lane !== p.lane) {
      const rested = gap >= cfg.holdBreak;
      if (gap < cfg.stepGap || (!rested && (this.streak < cfg.hold || (cfg.hold > 1 && air !== p.air)))) lane = p.lane;
      else if (Math.abs(lane - p.lane) > 1 && gap < cfg.farGap) lane = 1;
      if (calm && lane !== p.lane) {
        if (gap < cfg.calmGap) lane = p.lane;
        else if (Math.abs(lane - p.lane) > 1) lane = 1;
      }
    }
    // A steady beat is one band again and again: without this it would be one long line in one lane.
    if (p && lane === p.lane && this.streak >= this.runLimit + (gap < cfg.turnGap ? 2 : 0)) lane = this.turnFrom(p.lane, !calm && gap >= cfg.farGap);
    if (!p || lane !== p.lane) {
      if (p) this.cameFrom = p.lane;
      const [min, max] = cfg.maxRun;
      this.runLimit = min === max ? min : min + ((Math.random() * (max - min + 1)) | 0);
    }
    this.streak = p && lane === p.lane ? this.streak + 1 : 1;

    for (const o of this.notes) {
      if (o.kind === 'block' && o.lane === lane && Math.abs(o.t - n.t) < 0.35) o.dead = true;
    }
    const c = this.opts.colors === 'band' ? n.band : lane;
    const note: Note = { id: nextId++, t: n.t, lane, band: n.band, c, kind: 'orb', air, strength: n.strength, state: 0 };
    this.notes.push(note);
    this.prevNote = note;
    this.lastNoteAt = performance.now() / 1000;

    if (cfg.blocks && !calm && !air && n.strength > 2.4 && Math.random() < 0.35 && n.t - this.lastBlockT > 0.7) {
      const free = [0, 1, 2].filter(
        (l) => l !== lane && !this.notes.some((o) => o.kind === 'orb' && o.lane === l && Math.abs(o.t - n.t) < 0.35)
      );
      if (free.length) {
        const bl = free[(Math.random() * free.length) | 0];
        this.notes.push({ id: nextId++, t: n.t, lane: bl, band: n.band, c: bl, kind: 'block', air: false, strength: n.strength, state: 0 });
        this.lastBlockT = n.t;
      }
    }
  }

  /** Another lane to go to: mostly on across the road, sometimes back. `far`: there is time to cross two lanes. */
  private turnFrom(lane: number, far: boolean): number {
    if (lane !== 1) return far && Math.random() < 0.35 ? 2 - lane : 1;
    const on = this.cameFrom === 1 ? (Math.random() < 0.5 ? 0 : 2) : 2 - this.cameFrom;
    return Math.random() < 0.7 ? on : 2 - on;
  }

  addFrame(f: Frame) {
    this.frames.push(f);
    if (this.frames.length > 600) this.frames.splice(0, this.frames.length - 600);
    this.track.push(f, this.cfg);
    // update() trims the road too, but it runs on rAF, which stops in a hidden tab while frames keep coming.
    this.track.trim(f.t - 15);
    const s = this.track.samples;
    if (s[s.length - 1].gp > 0.5) this.glideGem(f.t);
    else this.glideCount = 0;
  }

  /** Quiet parts have few notes: a glide gets a line of gems along its arc that drifts across the lanes. */
  private glideGem(t: number) {
    if (t - this.glideGemT < 0.3) return;
    if (this.notes.some((o) => Math.abs(o.t - t) < 0.2)) return;
    if (this.glideCount === 0) this.glideLane = this.prevNote ? this.prevNote.lane : 1;
    else if (this.glideCount % this.cfg.glideRun === 0) {
      const l = this.glideLane;
      this.glideLane = l === 1 ? (Math.random() < 0.5 ? 0 : 2) : 1;
    }
    this.glideCount++;
    this.glideGemT = t;
    const lane = this.glideLane;
    const c = this.opts.colors === 'band' ? 1 : lane;
    const note: Note = { id: nextId++, t, lane, band: 1, c, kind: 'orb', air: false, strength: 1, state: 0 };
    this.notes.push(note);
    this.prevNote = note;
  }

  // ---- update ---------------------------------------------------------------------

  update(now: number, dt: number) {
    this.now = now;
    if (this.auto) this.steer(now);
    const prevX = this.px;
    this.px += (this.targetX - this.px) * damp(this.auto ? this.autoRate : 18, dt);
    this.vx = dt > 0 ? (this.px - prevX) / dt : 0;

    // Road events as they reach the ship. A glide flies by itself: no jumping until it lands.
    const here = this.track.at(now, this.cfg.speed, this.here);
    const gliding = here.lf > 0.02 || here.gp > 0.5;
    this.roadEvents(here);

    // Vertical: quick rise, a touch slower fall, so a jump reads as an arc.
    this.jumpT = Math.max(0, this.jumpT - dt);
    const keyUp = this.thumbUp || this.jumpT > 0 || (this.opts.jump === 'toggle' ? this.stayUp : this.holdUp);
    const wantUp = gliding ? false : this.auto ? this.autoUp : this.opts.air && (keyUp || (this.mouseMode && this.mouseUp));
    const ty = wantUp ? 1 : 0;
    this.py += (ty - this.py) * damp(this.auto ? 20 : ty > this.py ? 16 : 10, dt);

    // Audio frame being heard right now.
    while (this.frames.length && this.frames[0].t <= now) this.frame = this.frames.shift()!;
    const f = this.frame;
    if (f) {
      const a = damp(12, dt);
      this.lvl.low = lerp(this.lvl.low, f.low, a);
      this.lvl.mid = lerp(this.lvl.mid, f.mid, a);
      this.lvl.high = lerp(this.lvl.high, f.high, a);
      this.lvl.rms = lerp(this.lvl.rms, f.rms, a);
      const b = damp(20, dt);
      for (let i = 0; i < this.bars.length; i++) this.bars[i] = lerp(this.bars[i], f.bars[i], b);
    }

    // Slope around the ship: diving downhill drives speed effects.
    const sp = this.cfg.speed;
    const behind = this.track.at(now - CAM_BACK / sp, sp, this.tmp).h;
    const ahead = this.track.at(now + 0.5, sp, this.tmp).h;
    const slope = (ahead - behind) / (CAM_BACK + 0.5 * sp);
    this.pitch = lerp(this.pitch, clamp(slope, -0.4, 0.4), damp(3, dt));
    const dropTarget = this.opts.fx ? clamp((-this.pitch - 0.06) * 5, 0, 1) : 0;
    this.drop = lerp(this.drop, dropTarget, damp(1.6, dt));
    this.track.trim(now - CAM_BACK / sp - 1.5);

    // Coming back from a hidden tab: let old notes go without punishing.
    const skip = this.lastNow !== undefined && now - this.lastNow > 0.5;
    // A frame that came late gave the autopilot no time to steer: it keeps the gems of that frame
    // and of the moment after it, while the ship catches up.
    if (this.auto && this.lastNow !== undefined && now - this.lastNow > 0.05) this.graceUntil = now + 0.15;
    const stalled = this.auto && now <= this.graceUntil;
    this.lastNow = now;

    for (const n of this.notes) {
      if (n.state !== 0 || n.dead || n.t > now) continue;
      if (skip) {
        n.state = 3;
        continue;
      }
      this.onEvent('beat', n);
      const d = Math.abs(this.px - (n.lane - 1));
      const up = this.py > 0.5;
      if (n.kind === 'orb') {
        this.total++;
        if ((d < 0.55 && up === n.air) || stalled) {
          n.state = 1;
          this.hit(n);
        } else {
          n.state = 2;
          this.broke = this.combo;
          this.combo = 0;
          this.onEvent('miss', n);
        }
      } else if (d < 0.42 && this.py < 0.45 && !stalled) {
        n.state = 1;
        this.combo = 0;
        this.shake = 0.35;
        this.score = Math.max(0, this.score - 30);
        this.onEvent('crash', n);
      } else {
        n.state = 2;
        if (d < 0.42) {
          this.score += 20 * this.mult();
          this.onEvent('hop', n);
        }
      }
    }
    this.notes = this.notes.filter((n) => !n.dead && n.t > now - 1.5);

    this.shake = Math.max(0, this.shake - dt);
    this.pulse = Math.max(0, this.pulse - dt * 3);
  }

  private roadEvents(s: { gp: number; rs: number; rl: number; tn: number }) {
    const w = this.was;
    if (this.running) {
      if (s.gp > 0.5 && w.gp <= 0.5) this.onEvent('glide', null);
      if (s.gp <= 0.5 && w.gp > 0.5) {
        // Toggle jump: a landing starts on the road, not in the air.
        this.stayUp = false;
        this.shake = Math.max(this.shake, 0.3);
        this.pulse = 1;
        this.onEvent('land', null);
      }
      if (s.rs > 0.5 && w.rs <= 0.5) this.onEvent('rush', null);
      if (s.rl !== 0 && w.rl === 0) this.onEvent('cork', null);
      if (s.tn > 0.5 && w.tn <= 0.5) this.onEvent('tunnel', null);
    }
    w.gp = s.gp;
    w.rs = s.rs;
    w.rl = s.rl;
    w.tn = s.tn;
  }

  private hit(n: Note) {
    this.combo++;
    this.hits++;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.score += 10 * this.mult();
    this.glowC = n.c;
    this.pulse = 1;
    this.onEvent('hit', n);
    if (this.combo % 25 === 0) this.onEvent('milestone', n);
  }

  /**
   * Visualizer autopilot: go for the next gem, glide when there is time and snap when there is not,
   * rise shortly before a floating gem, hop over a barrier that is in the way.
   */
  private steer(now: number) {
    const n = this.nextOrb();
    let up = false;
    this.autoRate = 7;
    if (n) {
      const left = n.t - now;
      this.targetX = n.lane - 1;
      this.autoRate = clamp(4 / Math.max(left, 0.02), 7, 30);
      up = n.air && (left < 0.3 || (this.py > 0.5 && left < 0.9));
    }
    if (!up && (!n || n.air || n.t - now > 0.25)) {
      up = this.notes.some(
        (o) => o.kind === 'block' && o.state === 0 && !o.dead && o.t - now < 0.2 && Math.abs(this.px - (o.lane - 1)) < 0.5
      );
    }
    this.autoUp = up;
  }

  /** The next coming orb (for the level hint). */
  nextOrb(): Note | undefined {
    return this.notes.find((n) => n.state === 0 && n.kind === 'orb' && !n.dead);
  }
}
