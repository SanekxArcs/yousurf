/*
 * Worlds: each one is a full look for the road and everything around it
 * (lane colors, sky, the body in the sky, lighting, the land under the road,
 * the road pattern, the arches you fly through and the scenery along the road).
 */

export interface Theme {
  id: string;
  name: string;
  /** One line for the picker. */
  blurb: string;
  /** Lane colors, left to right: the strongest colors in the world, so the gems always read first. */
  lanes: [string, string, string];
  gate: string;
  /** Deep background, for the darkest shadows. */
  bg: string;
  sky: {
    /** The colors of the air itself: zenith, middle and horizon, and the light around the body in the sky. */
    top: string;
    mid: string;
    hor: string;
    glow: string;
    /** Two accent colors for nebula clouds, aurora curtains and lit windows. */
    a: string;
    b: string;
    nebula: number;
    aurora: number;
    /** High thin clouds, 0..1. */
    clouds: number;
    /** Stars brightness; `below` also shows them under the horizon (open space). */
    stars: number;
    below: boolean;
    skyline: 'none' | 'mountains' | 'city';
    silhouette: string;
  };
  /** Distance at which things are mostly lost in the air. */
  haze: number;
  body: {
    kind: 'sun' | 'planet' | 'moon';
    a: string;
    b: string;
    /** Radius, height above the horizon and sideways offset, in far-plane units (distance 800). */
    size: number;
    height: number;
    side: number;
  };
  /** The key light comes from the side of the body in the sky; the sky and the ground fill the shadows. */
  light: { sun: string; intensity: number; sky: string; ground: string; fill: number };
  /**
   * What lies under the road. `terrain` is a low-poly landscape with a valley along the road:
   * colors from the valley floor to the peaks, peak height, feature size, and mesa steps (0 = smooth slopes).
   * `clouds` is the same mesh as a soft rolling sea of clouds.
   * `water` floods it up to a level (0..1 of the peak height). `plaza` is a wet city floor.
   */
  ground: {
    kind: 'terrain' | 'clouds' | 'plaza' | 'none';
    low: string;
    high: string;
    amp: number;
    scale: number;
    terrace: number;
    water: { color: string; level: number } | null;
  };
  road: { style: 'bands' | 'chevrons' | 'cells'; base: string; line: string };
  /** The gates the road goes through. */
  frame: 'stone' | 'ring' | 'gantry' | 'ice' | 'halo';
  /** Scenery standing along the road, and its color. */
  props: 'spires' | 'asteroids' | 'towers' | 'shards' | 'stacks';
  rock: string;
  /** Color of the score beside the ship: dark in worlds with a bright sky. */
  ink: '#ffffff' | '#101c48';
}

export const THEMES: Theme[] = [
  {
    id: 'sunset',
    name: 'Golden mesas',
    blurb: 'Red rock and long shadows in the last hour of light',
    lanes: ['#ff3d71', '#18cfe6', '#ffd23a'],
    gate: '#ff2e3f',
    bg: '#2a1220',
    sky: {
      top: '#2f5c9c', mid: '#9c9fc0', hor: '#ffc896', glow: '#ff8c3c', a: '#ff9a6b', b: '#ffd9a0',
      nebula: 0, aurora: 0, clouds: 0.75, stars: 0, below: false, skyline: 'mountains', silhouette: '#7d5068',
    },
    haze: 210,
    body: { kind: 'sun', a: '#fff3cf', b: '#ffc46b', size: 46, height: 92, side: -170 },
    light: { sun: '#ffc08a', intensity: 3.6, sky: '#8ba6ea', ground: '#84506a', fill: 1.3 },
    ground: { kind: 'terrain', low: '#84504c', high: '#d68d62', amp: 34, scale: 80, terrace: 5, water: null },
    road: { style: 'bands', base: '#2b1c2c', line: '#ffe2c4' },
    frame: 'stone',
    props: 'spires',
    rock: '#b8745a',
    ink: '#ffffff',
  },
  {
    id: 'clouds',
    name: 'Above the clouds',
    blurb: 'A bright morning over a sea of clouds',
    lanes: ['#ff2f77', '#0a9dff', '#ff9d14'],
    gate: '#e8213f',
    bg: '#1f2a55',
    sky: {
      top: '#2f78cf', mid: '#8fc0ee', hor: '#ffe4d2', glow: '#ffdca8', a: '#ffffff', b: '#ffd8c8',
      nebula: 0, aurora: 0, clouds: 0.5, stars: 0, below: false, skyline: 'none', silhouette: '#9db4dc',
    },
    haze: 260,
    body: { kind: 'sun', a: '#ffffff', b: '#fff0cf', size: 34, height: 190, side: 210 },
    light: { sun: '#fff0d8', intensity: 3.4, sky: '#a8cdf8', ground: '#c9b6dc', fill: 1.35 },
    ground: { kind: 'clouds', low: '#8ea9dc', high: '#fff8f2', amp: 24, scale: 60, terrace: 0, water: null },
    road: { style: 'bands', base: '#232c55', line: '#ffffff' },
    frame: 'halo',
    props: 'stacks',
    rock: '#a3968f',
    ink: '#101c48',
  },
  {
    id: 'cosmos',
    name: 'Cosmos',
    blurb: 'An asteroid field by a ringed planet',
    lanes: ['#a57dff', '#3ef0d6', '#ffa03c'],
    gate: '#ff4058',
    bg: '#04040e',
    sky: {
      top: '#04061a', mid: '#0a0d2c', hor: '#141a48', glow: '#c9703f', a: '#2650c4', b: '#b8456a',
      nebula: 0.7, aurora: 0, clouds: 0, stars: 1.7, below: true, skyline: 'none', silhouette: '#000000',
    },
    haze: 420,
    body: { kind: 'planet', a: '#f3c295', b: '#8a4a62', size: 250, height: 190, side: 330 },
    light: { sun: '#ffdcb4', intensity: 3.6, sky: '#5a66d8', ground: '#4a2058', fill: 0.75 },
    ground: { kind: 'none', low: '#000000', high: '#000000', amp: 0, scale: 1, terrace: 0, water: null },
    road: { style: 'cells', base: '#10122a', line: '#a9b8ff' },
    frame: 'ring',
    props: 'asteroids',
    rock: '#8a7f92',
    ink: '#ffffff',
  },
  {
    id: 'city',
    name: 'Night city',
    blurb: 'Wet streets at dusk, windows that light up with the song',
    lanes: ['#ff5a4a', '#38b0ff', '#d9f03f'],
    gate: '#ff3b30',
    bg: '#070d1c',
    sky: {
      top: '#081632', mid: '#2a5282', hor: '#c99a95', glow: '#e8743c', a: '#ffc878', b: '#bfe0ff',
      nebula: 0, aurora: 0, clouds: 0.6, stars: 0.35, below: false, skyline: 'city', silhouette: '#1b2b45',
    },
    haze: 130,
    body: { kind: 'moon', a: '#fff6e6', b: '#d8c8b8', size: 26, height: 270, side: 250 },
    light: { sun: '#ffb890', intensity: 1.8, sky: '#5f8cc8', ground: '#2a2c4a', fill: 1.2 },
    ground: { kind: 'plaza', low: '#0b1526', high: '#ffb060', amp: 0, scale: 1, terrace: 0, water: null },
    road: { style: 'chevrons', base: '#121a2c', line: '#cfe4ff' },
    frame: 'gantry',
    props: 'towers',
    rock: '#1c2c48',
    ink: '#ffffff',
  },
  {
    id: 'aurora',
    name: 'Aurora',
    blurb: 'A still fjord and snow peaks under northern lights',
    lanes: ['#3dff9e', '#5cb2ff', '#ff78c2'],
    gate: '#ff5348',
    bg: '#050d1c',
    sky: {
      top: '#040a1e', mid: '#0e2747', hor: '#3a7690', glow: '#6aa6c8', a: '#35f09a', b: '#8a5cff',
      nebula: 0, aurora: 1, clouds: 0, stars: 1.2, below: false, skyline: 'mountains', silhouette: '#16314e',
    },
    haze: 230,
    body: { kind: 'moon', a: '#ffffff', b: '#c4d6ea', size: 24, height: 250, side: 230 },
    light: { sun: '#cfe4ff', intensity: 2.5, sky: '#4f88c8', ground: '#16405a', fill: 1.0 },
    ground: { kind: 'terrain', low: '#274565', high: '#e6f1ff', amp: 46, scale: 95, terrace: 0, water: { color: '#0a2036', level: 0.1 } },
    road: { style: 'bands', base: '#101f33', line: '#d4f4ff' },
    frame: 'ice',
    props: 'shards',
    rock: '#9cc8e8',
    ink: '#ffffff',
  },
];

export const themeById = (id: string): Theme => THEMES.find((t) => t.id === id) || THEMES[0];

/** A stable world for a song, so the same track always looks the same. */
export function themeForSong(key: string): Theme {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return THEMES[(h >>> 0) % THEMES.length];
}
