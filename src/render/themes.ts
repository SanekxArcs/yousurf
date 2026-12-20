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
  /** Lane colors, left to right. Also the colors of the HUD accents. */
  lanes: [string, string, string];
  gate: string;
  /** Deep background, used below the horizon and for the darkest shadows. */
  bg: string;
  sky: {
    top: string;
    mid: string;
    hor: string;
    /** Two accent colors for nebula clouds, aurora curtains and lit windows. */
    a: string;
    b: string;
    nebula: number;
    aurora: number;
    /** Stars brightness; `below` also shows them under the horizon (open space). */
    stars: number;
    below: boolean;
    skyline: 'none' | 'mountains' | 'city';
    silhouette: string;
  };
  body: {
    kind: 'sun' | 'planet' | 'moon';
    a: string;
    b: string;
    /** Radius, height above the horizon and sideways offset, in far-plane units (distance 800). */
    size: number;
    height: number;
    side: number;
  };
  /** The key light comes from the body in the sky; the sky and the ground fill the shadows. */
  light: { sun: string; intensity: number; sky: string; ground: string; fill: number };
  /**
   * What lies under the road. `terrain` is a low-poly landscape with a valley along the road:
   * colors from the valley floor to the peaks, peak height, feature size, and mesa steps (0 = smooth slopes).
   * `water` floods it up to a level (0..1 of the peak height). `plaza` is a flat city floor.
   */
  ground: {
    kind: 'terrain' | 'plaza' | 'none';
    low: string;
    high: string;
    amp: number;
    scale: number;
    terrace: number;
    water: { color: string; level: number } | null;
  };
  road: { style: 'bands' | 'chevrons' | 'cells'; base: string; line: string };
  frame: 'square' | 'circle' | 'hex' | 'triangle';
  /** Scenery standing along the road, and its color. */
  props: 'spires' | 'asteroids' | 'towers' | 'shards';
  rock: string;
}

export const THEMES: Theme[] = [
  {
    id: 'sunset',
    name: 'Sunset',
    blurb: 'Red mesas under a low sun',
    lanes: ['#ff5fa2', '#4fd8ff', '#ffc44d'],
    gate: '#ff3b5c',
    bg: '#0b0612',
    sky: {
      top: '#140a3a', mid: '#5a1b5e', hor: '#ff7a59', a: '#ff5fa2', b: '#7b5cff',
      nebula: 0, aurora: 0, stars: 0.7, below: false, skyline: 'mountains', silhouette: '#1d0b24',
    },
    body: { kind: 'sun', a: '#ffd27a', b: '#ff4f9a', size: 120, height: 34, side: 0 },
    light: { sun: '#ffb27a', intensity: 3.0, sky: '#8a6cff', ground: '#4a1830', fill: 1.0 },
    ground: { kind: 'terrain', low: '#3a1634', high: '#e2713c', amp: 30, scale: 75, terrace: 5, water: null },
    road: { style: 'bands', base: '#17101f', line: '#b9a8ff' },
    frame: 'square',
    props: 'spires',
    rock: '#b85a34',
  },
  {
    id: 'cosmos',
    name: 'Cosmos',
    blurb: 'An asteroid field by a ringed planet',
    lanes: ['#b78cff', '#5cf2e0', '#ffa64d'],
    gate: '#ff4d6d',
    bg: '#02030a',
    sky: {
      top: '#01020a', mid: '#070c26', hor: '#3c5cff', a: '#5b3fd6', b: '#1fa3a8',
      nebula: 1, aurora: 0, stars: 1.7, below: true, skyline: 'none', silhouette: '#000000',
    },
    body: { kind: 'planet', a: '#ffc08a', b: '#7a3b78', size: 190, height: 210, side: 330 },
    light: { sun: '#ffe6c8', intensity: 2.6, sky: '#4a5cff', ground: '#2a1450', fill: 0.8 },
    ground: { kind: 'none', low: '#000000', high: '#000000', amp: 0, scale: 1, terrace: 0, water: null },
    road: { style: 'cells', base: '#0d0f1e', line: '#8fa6ff' },
    frame: 'circle',
    props: 'asteroids',
    rock: '#7c7f9c',
  },
  {
    id: 'city',
    name: 'Night city',
    blurb: 'Towers that light up with the song',
    lanes: ['#ff4fd8', '#4fa3ff', '#c6ff4f'],
    gate: '#ff5a3c',
    bg: '#04050c',
    sky: {
      top: '#03040c', mid: '#10163c', hor: '#c23bd6', a: '#ff4fd8', b: '#4fa3ff',
      nebula: 0, aurora: 0, stars: 0.5, below: false, skyline: 'city', silhouette: '#04040b',
    },
    body: { kind: 'moon', a: '#eef1ff', b: '#9aa6d8', size: 60, height: 230, side: -260 },
    light: { sun: '#cfd8ff', intensity: 1.8, sky: '#6a5cff', ground: '#3a1450', fill: 1.1 },
    ground: { kind: 'plaza', low: '#070914', high: '#3f6dff', amp: 0, scale: 1, terrace: 0, water: null },
    road: { style: 'chevrons', base: '#0e1020', line: '#8fb4ff' },
    frame: 'hex',
    props: 'towers',
    rock: '#0c0f22',
  },
  {
    id: 'aurora',
    name: 'Aurora',
    blurb: 'A fjord of snow peaks under northern lights',
    lanes: ['#5dffb0', '#7fc8ff', '#ff8fb8'],
    gate: '#ff6a5a',
    bg: '#020a0e',
    sky: {
      top: '#010508', mid: '#05202a', hor: '#2affc0', a: '#3dffa8', b: '#9a6bff',
      nebula: 0, aurora: 1, stars: 1.2, below: false, skyline: 'mountains', silhouette: '#020709',
    },
    body: { kind: 'moon', a: '#f2fbff', b: '#a8cfe0', size: 42, height: 260, side: 240 },
    light: { sun: '#d8f2ff', intensity: 2.0, sky: '#35d9b0', ground: '#0a2a3a', fill: 1.0 },
    ground: { kind: 'terrain', low: '#12343f', high: '#eaf7ff', amp: 36, scale: 95, terrace: 0, water: { color: '#0e5560', level: 0.16 } },
    road: { style: 'bands', base: '#0b1a1c', line: '#9ff0e0' },
    frame: 'triangle',
    props: 'shards',
    rock: '#a9e4f0',
  },
];

export const themeById = (id: string): Theme => THEMES.find((t) => t.id === id) || THEMES[0];

/** A stable world for a song, so the same track always looks the same. */
export function themeForSong(key: string): Theme {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return THEMES[(h >>> 0) % THEMES.length];
}
