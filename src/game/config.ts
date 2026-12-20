/** Shared tuning: colors, modes, geometry and the player's options. */

// Band -> lane layouts. The layout changes every phrase so the road doesn't get predictable.
export const LAYOUTS = [
  [1, 0, 2], // bass middle, mids left, highs right
  [1, 2, 0],
  [0, 1, 2],
  [2, 1, 0],
  [0, 2, 1],
  [2, 0, 1],
];
export const PHRASE = 16; // notes per layout

export interface Mode {
  label: string;
  hint: string;
  k: number;
  minGap: number;
  bandGap: number;
  speed: number;
  steep: number;
  wave: number;
  turn: number;
  blocks: boolean;
  airK: number;
  /** Notes in one flying run, and the least notes on the road between runs. */
  airRun: number;
  airRest: number;
  /** Seconds a note needs after the previous one before it may sit in another lane. */
  stepGap: number;
  /** Seconds needed before a jump across two lanes; closer notes go through the middle lane. */
  farGap: number;
  /** Notes that stay in one lane before the next lane change, unless there is a pause of `holdBreak` seconds. */
  hold: number;
  holdBreak: number;
}

export const MODES: Record<string, Mode> = {
  easy: {
    label: 'Easy',
    hint: 'Few gems in long calm lines, one lane at a time.',
    k: 2.6, minGap: 0.36, bandGap: 0.44, speed: 7, steep: 2.0, wave: 0.14, turn: 0.22, blocks: false, airK: 4.0, airRun: 2, airRest: 10,
    stepGap: 0.42, farGap: 1.1, hold: 3, holdBreak: 1.0,
  },
  medium: {
    label: 'Medium',
    hint: 'More gems and short lines. Still nothing can hurt you.',
    k: 2.1, minGap: 0.26, bandGap: 0.34, speed: 8, steep: 2.4, wave: 0.16, turn: 0.26, blocks: false, airK: 3.4, airRun: 2, airRest: 7,
    stepGap: 0.3, farGap: 0.7, hold: 2, holdBreak: 0.6,
  },
  hard: {
    label: 'Hard',
    hint: 'Dense gems that jump between lanes, steeper hills, more flying, barriers.',
    k: 1.5, minGap: 0.14, bandGap: 0.2, speed: 10, steep: 3.2, wave: 0.22, turn: 0.34, blocks: true, airK: 2.8, airRun: 3, airRest: 5,
    stepGap: 0, farGap: 0.32, hold: 1, holdBreak: 0,
  },
};

/** Modes saved by older versions. */
export const OLD_MODES: Record<string, string> = { chill: 'medium', flow: 'hard' };

// World geometry (1 unit = 1 lane width).
export const HALF_W = 1.5; // half track width
export const AIR_Y = 1.15; // height of the upper level
export const ORB_Y = 0.42; // orb center above the road
export const SHIP_Y = 0.22; // ship height above the road
export const JUMP_T = 0.5; // a tap keeps you up this long; holding keeps you flying
export const CAM_BACK = 3.4; // camera distance behind the ship
export const STRIPE = 1.6; // road stripe length
export const TAIL = 1.4; // seconds of road drawn past the spawn point, fading into fog

export interface Options {
  mode: string;
  air: boolean;
  gates: 'auto' | 'on' | 'off';
  density: 'few' | 'normal' | 'many';
  speed: 'slow' | 'normal' | 'fast';
  layouts: boolean;
  hills: 'off' | 'soft' | 'normal' | 'steep';
  turns: 'off' | 'soft' | 'normal' | 'strong';
  colors: 'lane' | 'band';
  lights: 'off' | 'calm' | 'full';
  rings: boolean;
  fx: boolean;
  shake: boolean;
  eq: boolean;
  /** World (environment): 'auto' picks one per song. */
  world: string;
  /** The ship: hull shape, paint and the color of its lights (ids from render/assets). */
  hull: string;
  paint: string;
  glow: string;
  quality: 'high' | 'low';
  hints: boolean;
  mouse: boolean;
  rumble: boolean;
  offset: number; // seconds
}

export const DEFAULTS: Options = {
  mode: 'medium',
  air: true,
  gates: 'auto', // auto = only in Hard
  density: 'normal',
  speed: 'normal',
  layouts: true,
  hills: 'normal',
  turns: 'normal',
  colors: 'lane',
  lights: 'full',
  rings: true,
  fx: true,
  shake: true,
  eq: true,
  world: 'auto',
  hull: 'dart',
  paint: 'steel',
  glow: 'auto',
  quality: 'high',
  hints: true,
  mouse: true,
  rumble: true,
  offset: 0,
};

/** Mode tuning after the player's options are applied. */
export interface Cfg extends Mode {}

export function makeCfg(o: Options): Cfg {
  const m = MODES[o.mode] || MODES[OLD_MODES[o.mode]] || MODES.medium;
  const speed = { slow: 0.8, normal: 1, fast: 1.25 }[o.speed] ?? 1;
  const hills = { off: 0, soft: 0.5, normal: 1, steep: 1.5 }[o.hills] ?? 1;
  const turns = { off: 0, soft: 0.5, normal: 1, strong: 1.5 }[o.turns] ?? 1;
  return {
    ...m,
    speed: m.speed * speed,
    steep: m.steep * hills,
    wave: m.wave * hills,
    turn: m.turn * turns,
    blocks: o.gates === 'on' ? true : o.gates === 'off' ? false : m.blocks,
  };
}

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Frame-rate independent smoothing factor for a rate in 1/s. */
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
