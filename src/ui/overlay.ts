/*
 * YouSurf UI on top of YouTube Music: launcher, overlay, title and pause menus, HUD,
 * settings, input (keys, mouse, gamepad), song tracking and best scores.
 * DOM is built with createElement: YouTube enforces Trusted Types, so no innerHTML.
 */
import { AudioEngine } from '../audio/engine';
import { ACTIONS, type Action, type Binds, CAM_BACK, DEFAULTS, DEFAULT_BINDS, MODES, OLD_MODES, type Options, RATE_COLORS, RATE_T, damp } from '../game/config';
import { Listen } from '../game/listen';
import { type Media, host as app } from './host';
import { PAD_ASK, PAD_REPLY, PAD_RUMBLE, type PadData, type RumbleFx, livePads, playRumble, snapshot } from './padbridge';
import { type Deck, PHONE_CSS, isPhone, markRow, phoneTitle, touchMarks } from './phone';
import { currentVideoId, rateVideo } from './ratebridge';
import { THUMB } from './thumb';
import { GameState, type Note } from '../game/state';
import { GLOWS, HULLS, PAINTS, drawShipIcon } from '../render/ships';
import { THEMES, themeById, themeForSong, type Theme } from '../render/themes';
import { World } from '../render/world';
import type { PadLabel } from '../render/road';
import { loadFont } from './font';
import { CSS } from './styles';

/** `id`: the video id, known once the player has stayed on the song for a moment. */
/** `full`: played through to the end; `logged`: already in the history. */
type Song = { key: string; title: string; artist: string; art: string; id?: string; full?: boolean; logged?: boolean };
/** One song played through to the end. `at`: when, in ms. */
type Finished = { title: string; artist: string; art: string; mode: string; score: number; acc: number; combo: number; at: number };
const HISTORY_MAX = 500;
type Props = Record<string, string | number | boolean | EventListener>;
type Legend = [string[], string][];

declare global {
  interface Window {
    __yousurf?: boolean;
    __ysEngine?: AudioEngine;
  }
}

// chrome.* exists in the extension; the dev build injected into the page falls back to localStorage.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ext = (globalThis as any).chrome;
const hasStorage = !!ext?.storage?.local;
// Phones start with the lighter picture; Settings can turn it up.
if (isPhone) DEFAULTS.quality = 'low';

async function load(): Promise<{ settings?: Partial<Options>; bests?: Record<string, number>; history?: Finished[] }> {
  try {
    if (hasStorage) return await ext!.storage.local.get(['settings', 'bests', 'history']);
    return JSON.parse(localStorage.getItem('yousurf-dev') || '{}');
  } catch {
    return {};
  }
}

function save(data: Record<string, unknown>) {
  try {
    if (hasStorage) ext!.storage.local.set(data);
    else localStorage.setItem('yousurf-dev', JSON.stringify({ ...JSON.parse(localStorage.getItem('yousurf-dev') || '{}'), ...data }));
  } catch {
    // The context dies when the extension is reloaded: nothing to save to.
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = String(v);
    else if (k === 'text') n.textContent = String(v);
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, String(v));
  }
  n.append(...kids);
  return n;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
const ICONS = {
  pause: 'M9 5v14M15 5v14',
  settings: 'M4 7h9M19 7h1M4 17h1M11 17h9M13 7a3 3 0 1 0 6 0a3 3 0 1 0-6 0M5 17a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  close: 'M6 6l12 12M18 6L6 18',
  prev: 'M18 6l-9 6l9 6zM6 6v12',
  next: 'M6 6l9 6l-9 6zM18 6v12',
  back: 'M15 5l-7 7l7 7',
  fwd: 'M9 5l7 7l-7 7',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  history: 'M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0M12 8v4.5l3 2',
  restart: 'M4 5v5h5M4.6 10A8 8 0 1 1 4 13',
  heart: 'M12 20l-7.6-7.6a4.7 4.7 0 0 1 6.6-6.6l1 1l1-1a4.7 4.7 0 0 1 6.6 6.6z',
};

function icon(d: string) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

/** The author's tip page. It opens in a new tab, or in the browser from the apps. */
const TIP_URL = 'https://pay.o-d.dev/?project=yousurf';
const tipLink = (cls: string, ...kids: Node[]) => {
  const a = el('a', { class: `tip ${cls}`, href: TIP_URL, target: '_blank', rel: 'noopener noreferrer' }, icon(ICONS.heart), ...(kids.length ? kids : ['Leave a tip']));
  // After a click with the mouse, Enter belongs to the menu again.
  a.addEventListener('click', (e) => e.detail && a.blur());
  return a;
};

/** The three-lane mark. */
const mark = () => el('span', { class: 'mark', 'aria-hidden': 'true' }, el('i'), el('i'), el('i'));

/** A row of keycaps with what they do: [[['←', '→'], 'Move'], ...]. */
function legend(items: Legend) {
  return el('div', { class: 'legend' }, ...items.map(([keys, what]) => el('div', {}, ...keys.map((k) => el('kbd', { text: k })), el('span', { text: what }))));
}

type Row = {
  key: keyof Options;
  label: string;
  help?: string | (() => string | undefined);
  type: 'toggle' | 'seg' | 'range';
  options?: [string, string][];
  min?: number;
  max?: number;
  step?: number;
  /** Ranges: the slider's value for a setting, the setting for a slider value, and how to show it. */
  toUi?: (v: number) => number;
  fromUi?: (n: number) => number;
  fmt?: (n: number) => string;
};

/** A readable name for a KeyboardEvent.code. */
function keyName(code: string): string {
  const names: Record<string, string> = {
    ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Space: 'Space', Backquote: '`', Minus: '-', Equal: '=',
    Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', IntlBackslash: '\\', ShiftLeft: 'Shift',
    ShiftRight: 'R Shift', CapsLock: 'Caps', Backspace: 'Bksp', Insert: 'Ins', Delete: 'Del', PageUp: 'PgUp', PageDown: 'PgDn',
    NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .',
  };
  if (names[code]) return names[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad\d$/.test(code)) return `Num ${code.slice(6)}`;
  return code;
}

/** Links in Settings → About. */
const ABOUT: { title: string; text: string; links: [string, string][] }[] = [
  {
    title: 'About the author',
    text: 'Made by Oleksandr Dzisiak (SanekxArcs), a front-end developer from Ukraine who builds small tools for the browser.',
    links: [
      ['More projects on GitHub', 'https://github.com/SanekxArcs'],
    ],
  },
  {
    title: 'More extensions by the author',
    text: 'Free, in the Chrome Web Store.',
    links: [
      ['Fix Errors AI', 'https://chromewebstore.google.com/detail/fix-errors-ai/ajciieiekaghgpjemofeemhfmiihgbao'],
      ['Gemini Bookmark Manager', 'https://chromewebstore.google.com/detail/gemini-bookmark-manager/bncacagpbpilhncmlmlfihkpkcnpilff'],
    ],
  },
  {
    title: 'The project',
    text: 'Free and open source under the MIT license. No account, no ads, no tracking.',
    links: [
      ['Source code', 'https://github.com/SanekxArcs/yousurf'],
      ['Report a bug or suggest an idea', 'https://github.com/SanekxArcs/yousurf/issues'],
      ['Privacy policy', 'https://github.com/SanekxArcs/yousurf/blob/main/docs/privacy-policy.md'],
    ],
  },
];

export function mountYouSurf(opts: { rootId?: string } = {}) {
  if (window.__yousurf) return;
  window.__yousurf = true;

  // Reused across re-injections during development (a <video> can be captured only once).
  const engine = window.__ysEngine || new AudioEngine();
  window.__ysEngine = engine;
  const L = engine.lookahead;

  const settings: Options = { ...DEFAULTS };
  let bests: Record<string, number> = {};
  /** Newest first. */
  let history: Finished[] = [];
  let isOpen = false;
  let song: Song | null = null;

  const state = new GameState();
  let world: World | null = null;

  // ---- DOM ------------------------------------------------------------------

  const WORLD_IDS = ['auto', ...THEMES.map((t) => t.id)];

  const TABS: { id: string; label: string; rows: Row[] }[] = [
    {
      id: 'game',
      label: 'Game',
      rows: [
        { key: 'mode', label: 'Difficulty', type: 'seg', options: Object.entries(MODES).map(([k, m]): [string, string] => [k, m.label]), help: () => MODES[settings.mode]?.hint },
        { key: 'air', label: 'Upper level', help: 'Floating gems: jump or fly to catch them. Off: no jumping, the ship stays on the road', type: 'toggle' },
        { key: 'gates', label: 'Barriers', help: 'Auto: only in Hard', type: 'seg', options: [['auto', 'Auto'], ['on', 'On'], ['off', 'Off']] },
        { key: 'density', label: 'Notes', help: () => (MODES[settings.mode]?.all ? 'Insane always plays every note' : undefined), type: 'seg', options: [['few', 'Fewer'], ['normal', 'Normal'], ['many', 'More']] },
        { key: 'speed', label: 'Speed', type: 'seg', options: [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']] },
        { key: 'layouts', label: 'Shuffle lanes', help: 'New lane layout every 16 notes', type: 'toggle' },
        { key: 'rate', label: 'Rate songs at portals', help: 'Fly through the left side to like the song that ends, the right side to dislike it, the middle to do nothing', type: 'toggle' },
      ],
    },
    {
      id: 'world',
      label: 'World',
      rows: [
        {
          key: 'world',
          label: 'World',
          help: () => (settings.world === 'auto' ? 'A different world for every song' : themeById(settings.world).blurb),
          type: 'seg',
          options: [['auto', 'Auto'], ...THEMES.map((t): [string, string] => [t.id, ({ sunset: 'Mesas', clouds: 'Clouds', city: 'City' } as Record<string, string>)[t.id] || t.name])],
        },
        { key: 'hills', label: 'Hills', type: 'seg', options: [['off', 'Flat'], ['soft', 'Soft'], ['normal', 'Normal'], ['steep', 'Steep']] },
        { key: 'turns', label: 'Bends', help: 'How much the road swings left and right', type: 'seg', options: [['off', 'Straight'], ['soft', 'Soft'], ['normal', 'Normal'], ['strong', 'Strong']] },
        { key: 'events', label: 'Road events', help: 'Glides over quiet parts, speed rushes on drops, tunnels, rare corkscrews', type: 'toggle' },
        { key: 'rings', label: 'Gates over the road', type: 'toggle' },
        { key: 'lights', label: 'Light show', help: 'Light beams, gates and flashes on the beat', type: 'seg', options: [['off', 'Off'], ['calm', 'Calm'], ['full', 'Full']] },
        { key: 'eq', label: 'Equalizer along the road', type: 'toggle' },
      ],
    },
    {
      id: 'visuals',
      label: 'Visuals',
      rows: [
        { key: 'colors', label: 'Gem colors', help: 'Per lane (keys 1 2 3) or by sound: bass, mids, highs', type: 'seg', options: [['lane', 'By lane'], ['band', 'By sound']] },
        { key: 'fx', label: 'Dive effects', help: 'Wider view on drops', type: 'toggle' },
        { key: 'shake', label: 'Screen shake', type: 'toggle' },
        { key: 'hints', label: 'Hints', help: 'Level arrows, the controls line and the buttons inside the pads', type: 'toggle' },
        { key: 'quality', label: 'Graphics', help: 'Low: softer picture without shadows and glow, for slower computers', type: 'seg', options: [['high', 'High'], ['low', 'Low']] },
      ],
    },
    {
      id: 'controls',
      label: 'Controls',
      rows: [
        {
          key: 'jump',
          label: 'Jump',
          help: () => (settings.jump === 'toggle' ? 'Toggle: press to go up and stay there, press again to land' : 'Hold: tap to hop, hold to keep flying'),
          type: 'seg',
          options: [['hold', 'Hold'], ['toggle', 'Toggle']],
        },
        {
          key: 'stickMode',
          label: 'Stick',
          help: () =>
            settings.stickMode === 'analog'
              ? 'Analog: the ship follows the stick and stays where you leave it'
              : 'Hold left for lane 1, right for lane 3, let go for the middle',
          type: 'seg',
          options: [['lanes', 'Hold for lanes'], ['analog', 'Analog']],
        },
        {
          key: 'stick',
          label: 'Stick sensitivity',
          help: () =>
            settings.stickMode === 'analog'
              ? 'Lower: a bigger dead zone and the ship snaps to the lanes. Higher: fully analog'
              : 'How far to push the stick before the ship changes lane. Higher: a lighter push',
          type: 'range',
          min: 1,
          max: 10,
          step: 1,
        },
        {
          key: 'touch',
          label: 'Touch',
          help: () => TOUCH_HELP[settings.touch](),
          type: 'seg',
          options: [['tap', 'Tap the lanes'], ['drag', 'Hold and drag']],
        },
        { key: 'marks', label: 'Touch marks', help: 'Faint marks on the screen that show where to touch', type: 'toggle' },
        { key: 'mouse', label: 'Mouse control', help: 'Left or right of the ship: lane. Above it: fly. Keys and the gamepad work too', type: 'toggle' },
        { key: 'rumble', label: 'Gamepad rumble', help: 'Light buzz on catches, strong on crashes', type: 'toggle' },
        {
          key: 'offset',
          label: 'Audio sync',
          help: 'Raise it if gems arrive after the beat',
          type: 'range',
          min: -300,
          max: 300,
          step: 5,
          toUi: (v) => Math.round(v * 1000),
          fromUi: (n) => n / 1000,
          fmt: (n) => `${n > 0 ? '+' : ''}${n} ms`,
        },
      ],
    },
    { id: 'history', label: 'History', rows: [] },
    { id: 'about', label: 'About', rows: [] },
  ];
  let tab = 'game';

  const launchText = el('span', { text: 'YouSurf' });
  const launch = el('button', { class: 'launch', title: 'YouSurf (Alt+Shift+G)', onclick: () => openGame() }, mark(), launchText);
  const canvas = el('canvas');

  const iconBtn = (name: keyof typeof ICONS, label: string, fn: () => void) => el('button', { class: 'icon', title: label, 'aria-label': label, onclick: fn }, icon(ICONS[name]));
  const pauseBtn = iconBtn('pause', 'Pause (P)', () => setPaused(!paused));
  const gearBtn = iconBtn('settings', 'Settings (O)', () => togglePanel());
  const fullBtn = iconBtn('full', 'Full screen (F)', () => toggleFull());
  const closeBtn = iconBtn('close', 'Close (Esc)', () => closeGame());
  pauseBtn.hidden = true;
  pauseBtn.classList.add('keep');

  // Settings sheet.
  const tabsEl = el('div', { class: 'tabs', role: 'tablist' });
  const panelBody = el('div', { class: 'pbody' });
  const panelTitle = el('h2', { text: 'Settings' });
  const panelFoot = el('div', { class: 'pfoot' });
  const panelTip = tipLink('pill');
  const panel = el(
    'div',
    { class: 'panel', hidden: '' },
    isPhone
      ? el('header', {}, el('button', { class: 'round', 'aria-label': 'Back', onclick: () => togglePanel(false) }, icon(ICONS.back)), panelTitle)
      : el(
      'header',
      {},
      panelTitle,
      el('button', { text: 'Reset all', onclick: () => resetSettings() }),
      el('button', { text: 'Done', onclick: () => togglePanel(false) })
    ),
    tabsEl,
    panelBody,
    el('div', { class: 'ptip' }, el('span', { text: 'YouSurf is free. If you like it, you can leave a tip.' }), panelTip),
    panelFoot
  );

  const gateMsg = el('p');
  // Without a world the only gate is "no WebGL", and its button closes the game.
  const gateBtn = el('button', { class: 'go', text: 'Start', onclick: () => (world ? begin() : closeGame()) });
  const gate = el('div', { class: 'gate', hidden: '' }, gateMsg, gateBtn);
  const toastEl = el('div', { class: 'toast', hidden: '', role: 'status' });

  // Gamepad families: the face buttons have different names (and on Switch, letters in other places).
  type Family = 'xbox' | 'ps' | 'switch';
  /** Face buttons by position: left, top, right, bottom. */
  const FACES: Record<Family, [string, string, string, string]> = {
    xbox: ['X', 'Y', 'B', 'A'],
    ps: ['□', '△', '○', '✕'],
    switch: ['Y', 'X', 'A', 'B'],
  };
  /** The frets painted on the lanes: the left, top and right face buttons, in their usual colors. */
  const FRET_LABELS: Record<Family, PadLabel[]> = {
    xbox: [
      { text: 'X', color: '#3d8bff' },
      { text: 'Y', color: '#ffc531' },
      { text: 'B', color: '#ff4d4d' },
    ],
    ps: [
      { text: 'square', color: '#ff7ac8' },
      { text: 'triangle', color: '#3ee0b5' },
      { text: 'circle', color: '#ff5c5c' },
    ],
    switch: [
      { text: 'Y', color: '#f2f2f8' },
      { text: 'X', color: '#f2f2f8' },
      { text: 'A', color: '#f2f2f8' },
    ],
  };
  function padFamily(): Family {
    const id = curPad?.id || '';
    if (/xbox|045e/i.test(id)) return 'xbox';
    if (/054c|playstation|dualshock|dualsense/i.test(id)) return 'ps';
    if (/057e|nintendo|pro controller|joy-con/i.test(id)) return 'switch';
    return 'xbox';
  }
  const faces = () => FACES[padFamily()];
  /** What to paint inside the pads: the fret buttons with a gamepad, the lane keys with the keyboard. */
  function fretLabels(): PadLabel[] | null {
    if (watch || !settings.hints || !state.running) return null;
    if (lastDevice === 'pad' && curPad) return FRET_LABELS[padFamily()];
    if (lastDevice === 'touch') return null;
    return (['lane1', 'lane2', 'lane3'] as Action[]).map((a) => ({ text: keyOf(a), color: '#f2f2f8' }));
  }

  // Title menu: a console of rows. Up and down choose a row, left and right change it.
  /** Buttons for the values of one setting. */
  const pick = <K extends keyof Options>(key: K, ids: string[], make: (id: string) => HTMLButtonElement) =>
    ids.map((id) => {
      const b = make(id);
      b.dataset.v = id;
      b.addEventListener('click', () => setSetting(key, id as Options[K]));
      return b;
    });
  const dot = (name: string, color: string | null) => {
    const b = el('button', { class: color ? 'dot' : 'dot auto', title: name, 'aria-label': name });
    if (color) b.style.background = color;
    return b;
  };
  const modeBtns = pick('mode', Object.keys(MODES), (id) => el('button', { 'data-mode': id, text: MODES[id].label }));
  const swatches = pick('world', WORLD_IDS, (id) => {
    const t = id === 'auto' ? null : themeById(id);
    const b = el('button', { class: 'world', 'data-world': id, title: t ? t.name : 'Auto: a different world for every song', 'aria-label': t ? t.name : 'Auto' });
    if (t) {
      // A tiny landscape: the sky, the body in it, the land and the road.
      const x = 50 + t.body.side / 9;
      const y = Math.max(20, 62 - t.body.height / 6);
      const land = t.ground.kind === 'none' ? t.sky.mid : t.ground.kind === 'plaza' ? t.rock : t.ground.kind === 'clouds' ? t.ground.high : t.ground.water ? t.ground.low : t.ground.high;
      b.style.background = `radial-gradient(circle at ${x}% ${y}%, ${t.body.a} 0 ${t.body.size / 24}px, transparent ${t.body.size / 24 + 1}px), linear-gradient(180deg, transparent 64%, ${land} 65%), linear-gradient(180deg, ${t.sky.top}, ${t.sky.mid} 40%, ${t.sky.hor} 66%)`;
      b.append(el('i'));
      (b.firstChild as HTMLElement).style.background = `linear-gradient(90deg, ${t.lanes.map((c, i) => `${c} ${i * 33.4}% ${(i + 1) * 33.4}%`).join(', ')})`;
    } else {
      const n = THEMES.length;
      b.style.background = `linear-gradient(105deg, ${THEMES.map((x, i) => `${x.id === 'cosmos' ? '#3b2f86' : x.id === 'aurora' ? '#1fa87a' : x.id === 'city' ? '#2a5282' : x.sky.hor} ${(i / n) * 100}% ${((i + 1) / n) * 100}%`).join(', ')})`;
    }
    return b;
  });
  const hullBtns = pick('hull', Object.keys(HULLS), (id) => {
    const c = el('canvas', { width: '92', height: '66' });
    return el('button', { class: 'hull', 'data-hull': id, title: HULLS[id].name, 'aria-label': HULLS[id].name }, c);
  });
  /** Pictures of the hulls in the chosen paint. */
  let iconPaint = '';
  const drawHulls = () => {
    if (iconPaint === settings.paint) return;
    iconPaint = settings.paint;
    for (const b of hullBtns) drawShipIcon(b.firstChild as HTMLCanvasElement, b.dataset.hull!, settings.paint);
  };
  const paintBtns = pick('paint', Object.keys(PAINTS), (id) => dot(PAINTS[id].name, PAINTS[id].color));
  const glowBtns = pick('glow', Object.keys(GLOWS), (id) => dot(GLOWS[id].name, GLOWS[id].color));
  const titleTrack = el('div', { class: 'track' });
  const goKey = el('kbd', { text: 'Enter' });
  /** Visualizer: the game plays itself on Hard, at full speed, with every note. Set for one run. */
  let watch = false;
  const WATCH_HINT = 'Visualizer: the ship flies itself on Hard, at full speed, with every note.';
  const startRun = (w: boolean) => {
    if (watch !== w) {
      watch = w;
      applySettings();
    }
    begin();
  };
  const goBtn = el('button', { class: 'go', onclick: () => startRun(false) }, 'Start', goKey);
  const watchKey = el('kbd', { text: 'V' });
  const watchBtn = el('button', { class: 'go ghost', title: WATCH_HINT, onclick: () => startRun(true) }, 'Watch', watchKey);
  let startSel = 0;
  const actionBtns = [
    el('button', {
      text: 'Settings',
      onclick: () => {
        openSettings();
      },
    }),
    el('button', {
      text: 'History',
      onclick: () => {
        openHistory();
      },
    }),
    ...(document.fullscreenEnabled ? [el('button', { text: 'Full screen', onclick: () => toggleFull() })] : []),
    tipLink(''),
    el('button', { text: 'Close', onclick: () => closeGame() }),
  ];
  let actionSel = 0;
  const optRow = (label: string, ...kids: Node[]) => el('div', { class: `opt${label === 'Ship' ? ' group' : ''}` }, el('span', { class: 'optl', text: label }), ...kids);
  const cycle = <K extends keyof Options>(key: K, ids: string[], d: number) => {
    const i = ids.indexOf(String(settings[key]));
    setSetting(key, ids[(i + d + ids.length) % ids.length] as Options[K]);
  };
  /** A row of the title menu: what left / right and Enter do there (Enter starts the run by default), and its one-line hint. */
  type TitleRow = { el: HTMLElement; move?: (d: number) => void; enter?: () => void; hint: () => string };
  const TITLE_ROWS: TitleRow[] = [
    {
      el: el('div', { class: 'opt start' }, goBtn, watchBtn),
      move: (d) => {
        startSel = Math.max(0, Math.min(1, startSel + d));
        selectTitle(titleSel);
      },
      enter: () => (startSel ? watchBtn : goBtn).click(),
      hint: () => (!song ? 'Start any song on YouTube Music first.' : startSel ? WATCH_HINT : 'The road is built from the song as it plays.'),
    },
    { el: optRow('Difficulty', el('div', { class: 'seg' }, ...modeBtns)), move: (d) => cycle('mode', Object.keys(MODES), d), hint: () => MODES[settings.mode]?.hint || '' },
    {
      el: optRow('World', el('div', { class: 'worlds' }, ...swatches)),
      move: (d) => cycle('world', WORLD_IDS, d),
      hint: () => {
        const t = currentTheme();
        if (settings.world !== 'auto') return `${t.name}: ${t.blurb}`;
        return song ? `Auto picks ${t.name} for this song, and a new world after every portal` : 'Auto picks a world for every song';
      },
    },
    { el: optRow('Ship', el('div', { class: 'hulls' }, ...hullBtns)), move: (d) => cycle('hull', Object.keys(HULLS), d), hint: () => `${HULLS[settings.hull]?.name}: ${HULLS[settings.hull]?.blurb}` },
    { el: optRow('Paint', el('div', { class: 'dots' }, ...paintBtns)), move: (d) => cycle('paint', Object.keys(PAINTS), d), hint: () => `${PAINTS[settings.paint]?.name} paint` },
    {
      el: optRow('Lights', el('div', { class: 'dots' }, ...glowBtns)),
      move: (d) => cycle('glow', Object.keys(GLOWS), d),
      hint: () => (settings.glow === 'auto' ? 'Lights take the color of the last gem you caught' : `${GLOWS[settings.glow]?.name} lights`),
    },
    {
      el: el('div', { class: 'opt actions' }, ...actionBtns),
      move: (d) => {
        actionSel = (actionSel + d + actionBtns.length) % actionBtns.length;
        selectTitle(titleSel);
      },
      enter: () => actionBtns[actionSel].click(),
      hint: () => '',
    },
  ];
  let titleSel = 0;
  const titleHint = el('div', { class: 'hint' });
  function selectTitle(i: number) {
    // The phone's screen has no row of actions: Menu opens the settings, B closes.
    const n = TITLE_ROWS.length - (isPhone ? 1 : 0);
    titleSel = (i + n) % n;
    if (phone) phone.root.dataset.row = titleSel ? String(titleSel) : startSel ? 'watch' : 'start';
    TITLE_ROWS.forEach((r, j) => r.el.classList.toggle('sel', j === titleSel));
    actionBtns.forEach((b, j) => b.classList.toggle('sel', titleSel === TITLE_ROWS.length - 1 && j === actionSel));
    watchBtn.classList.toggle('sel', titleSel === 0 && startSel === 1);
    titleHint.textContent = TITLE_ROWS[titleSel].hint();
    // With a gamepad the deck opens at the row the D-pad is on.
    if (lastDevice === 'pad') phone?.show(titleSel === 2 ? 'world' : titleSel > 2 && titleSel < 6 ? 'ship' : 'home');
    syncPhone();
    // The camera shows what the row is about: the world from afar, the ship from close by.
    if (world) world.shot = titleSel === 2 ? 'world' : titleSel > 2 && titleSel < 6 ? 'ship' : 'start';
  }
  TITLE_ROWS.forEach((r, i) => r.el.addEventListener('pointerenter', () => selectTitle(i)));
  actionBtns.forEach((b, j) =>
    b.addEventListener('pointerenter', () => {
      actionSel = j;
      selectTitle(TITLE_ROWS.length - 1);
    })
  );
  const titleEnter = () => (TITLE_ROWS[titleSel].enter || begin)();
  const titleLegend = el('div');
  const desktopTitle = () =>
    el(
    'div',
    { class: 'menu', hidden: '' },
    el(
      'div',
      { class: 'console' },
      el('div', { class: 'brand' }, mark(), 'YouSurf'),
      titleTrack,
      el('div', { class: 'opts' }, ...TITLE_ROWS.map((r) => r.el)),
      titleHint,
      titleLegend
    )
  );

  /** The camera follows what the phone's deck shows, the way it follows the rows of the desktop menu. */
  const DECK_ROW: Record<Deck, number> = { home: 0, world: 2, ship: 3 };
  const phone = isPhone
    ? phoneTitle({
        el,
        icon: (name) => icon(ICONS[name]),
        mark,
        track: titleTrack,
        modes: modeBtns,
        worlds: swatches,
        hulls: hullBtns,
        paints: paintBtns,
        glows: glowBtns,
        start: () => startRun(false),
        watch: () => startRun(true),
        tip: tipLink('pill'),
        close: () => closeGame(),
        settings: () => openSettings(),
        history: () => openHistory(),
        skip: (d) => skipSong(d),
        ship: (d) => cycle('hull', Object.keys(HULLS), d),
        deck: (d) => selectTitle(DECK_ROW[d]),
      })
    : null;
  const syncPhone = () =>
    phone?.sync({
      // A run can start on an ad too: the gems come with the song.
      hasSong: !!song || inAd,
      mode: MODES[settings.mode]?.hint || '',
      world: settings.world === 'auto' ? 'A new one for every song' : themeById(settings.world).name,
      worldHint: TITLE_ROWS[2].hint(),
      ship: HULLS[settings.hull]?.name || '',
      shipHint: HULLS[settings.hull]?.blurb || '',
    });
  const title = phone ? phone.root : desktopTitle();

  // Pause menu.
  const PAUSE: [string, string, () => void][] = [
    ['Resume', 'P', () => setPaused(false)],
    ['Settings', 'O', () => togglePanel(true)],
    // The Android app is full screen already.
    ...(!document.fullscreenEnabled ? [] : ([['Full screen', 'F', () => toggleFull()]] as [string, string, () => void][])),
    ['Back to menu', '', () => toTitle()],
    [isPhone ? 'Back to YouTube Music' : 'Close YouSurf', '', () => closeGame()],
  ];
  let pauseSel = 0;
  const pauseBtns = PAUSE.map(([label, key, fn]) => el('button', { class: 'rowbtn', onclick: fn }, el('b', { text: label }), ...(key ? [el('kbd', { text: key })] : [])));
  // The song buttons share one row: left and right pick between them.
  const SONG_ROW = 1;
  const SONG: [string, keyof typeof ICONS, () => void][] = [
    ['Previous', 'prev', () => skipSong(-1)],
    ['Restart', 'restart', () => restartSong()],
    ['Next', 'next', () => skipSong(1)],
  ];
  let songSel = 1;
  const songBtns = SONG.map(([label, ic, fn], j) => {
    const b = el('button', { title: `${label} song`, onclick: fn }, icon(ICONS[ic]), label);
    b.addEventListener('pointerenter', () => {
      songSel = j;
      selectPause(SONG_ROW);
    });
    return b;
  });
  const pauseRows: HTMLElement[] = [...pauseBtns];
  // Above the two ways out.
  pauseRows.splice(-2, 0, tipLink('rowbtn', el('b', { text: 'Leave a tip' })));
  pauseRows.splice(SONG_ROW, 0, el('div', { class: 'transport' }, ...songBtns));
  pauseRows.forEach((r, i) => i !== SONG_ROW && r.addEventListener('pointerenter', () => selectPause(i)));
  const pauseEnter = () => (pauseSel === SONG_ROW ? songBtns[songSel] : pauseRows[pauseSel]).click();
  const pauseMove = (d: number) => {
    if (pauseSel !== SONG_ROW) return;
    songSel = Math.max(0, Math.min(songBtns.length - 1, songSel + d));
    selectPause(pauseSel);
  };
  const pauseTrack = el('div', { class: 'track' });
  const pauseLegend = el('div');
  const pauseMenu = el(
    'div',
    { class: 'menu', hidden: '' },
    el('div', { class: 'console' }, el('div', { class: 'heading', text: 'Paused' }), pauseTrack, el('div', { class: 'rows' }, ...pauseRows), pauseLegend)
  );

  const result = el('div', { class: 'result', hidden: '' });

  // HUD. Score, multiplier and combo are in the world (render/hud.ts); here are only the messages.
  const hudCountN = el('b');
  const hudCount = el('div', { class: 'count', hidden: '' }, hudCountN, el('span', { text: 'The road is filling up' }));
  const hudMsg = el('div', { class: 'msg', hidden: '' });
  const hudLegend = el('div', { class: 'hudlegend' });
  // In the apps the player bar isn't on the screen: the song and its time are up here.
  const nowTitle = el('b');
  const nowArtist = el('span');
  const nowLeft = el('time');
  const nowFill = el('i');
  const hudNow = el('div', { class: 'now', hidden: '' }, el('div', {}, nowTitle, nowLeft), nowArtist, el('div', { class: 'line' }, nowFill));
  const marks = touchMarks();
  const hudSync = el('div', { class: 'sync', hidden: '' });
  const hudLvl = el('div', { class: 'lvl', hidden: '' });
  const rateThumb = () => {
    const svg = icon(THUMB);
    svg.classList.add('thumb');
    return svg;
  };
  const rateName = el('b');
  const rateSides = [
    el('span', { class: 'like' }, rateThumb(), 'Like'),
    el('span', { class: 'skip', text: 'No rating' }),
    el('span', { class: 'dislike' }, 'Dislike', rateThumb()),
  ];
  const hudRate = el('div', { class: 'rate', hidden: '' }, rateName, el('div', {}, ...rateSides));
  const pops = el('div');
  const hud = el(
    'div',
    { class: 'hud', hidden: '' },
    hudNow,
    marks.root,
    hudCount,
    hudMsg,
    hudLegend,
    hudSync,
    hudLvl,
    hudRate,
    pops
  );

  const bar = el('div', { class: 'bar' }, pauseBtn, gearBtn, fullBtn, closeBtn);
  const flashEl = el('div', { class: 'flash', hidden: '' });
  const overlay = el(
    'div',
    { class: 'overlay', hidden: '' },
    canvas,
    hud,
    title,
    pauseMenu,
    gate,
    result,
    panel,
    bar,
    flashEl,
    toastEl
  );
  const wrap = el('div', { class: isPhone ? 'root phone' : 'root' }, launch, overlay);

  const host = el('div', { id: opts.rootId || 'yousurf-root' });
  const root = host.attachShadow({ mode: 'open' });
  root.append(el('style', { text: isPhone ? CSS + PHONE_CSS : CSS }), wrap);
  document.documentElement.append(host);
  // For 2.5 s after every touch YouTube Music drops clicks that land elsewhere, as ghosts of that touch. Next and Previous
  // click its own buttons right after a tap on ours, so the page must not hear about touches in here.
  for (const type of ['touchstart', 'touchend', 'touchcancel']) host.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
  loadFont();

  // A mouse click must not leave focus on a button, or Space would "click" it again mid-game.
  overlay.addEventListener('click', (e) => {
    const a = root.activeElement as HTMLElement | null;
    if (e.detail > 0 && a && a.tagName === 'BUTTON') a.blur();
  });

  let toastTimer = 0;
  function toast(text: string, ms = 4000) {
    toastEl.textContent = text;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => (toastEl.hidden = true), ms);
  }

  function showGate(text: string, button: string) {
    gateMsg.textContent = text;
    gateBtn.textContent = button;
    gate.hidden = false;
  }

  /** Shows a menu and replays its entrance. */
  function showMenu(menu: HTMLElement) {
    menu.hidden = false;
    menu.classList.remove('in');
    void menu.offsetWidth;
    menu.classList.add('in');
  }

  function fitToPlayerBar() {
    const bar = document.querySelector('ytmusic-player-bar');
    const h = bar ? bar.getBoundingClientRect().height : 0;
    // In the apps the game takes the whole window: the pause menu has the player's buttons.
    overlay.style.setProperty('--bar', app ? '0px' : `${Math.round(h) || 72}px`);
  }

  // The interface is laid out for about 1400 x 800 and grows with bigger windows, up to 2x.
  let ui = 1;
  new ResizeObserver(() => {
    const r = overlay.getBoundingClientRect();
    if (!r.width) return;
    ui = Math.round(Math.max(1, Math.min(2, r.width / 1400, r.height / 800)) * 100) / 100;
    overlay.style.setProperty('--ui', String(ui));
    // The menu is tall: in a low window it shrinks to fit instead of losing its first and last lines.
    // On a phone held upright the width is what runs out.
    overlay.style.setProperty('--menu', String(Math.round(Math.max(0.5, Math.min(ui, r.height / 700, r.width / 520)) * 100) / 100));
    wrap.classList.toggle('narrow', r.width < 620);
  }).observe(overlay);

  function toggleFull() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else overlay.requestFullscreen().catch(() => toast('Full screen is not available on this page', 2500));
  }

  // ---- song display ---------------------------------------------------------------

  function fillTrack(box: HTMLElement, s: Song | null) {
    if (!s) {
      box.replaceChildren(
        el('div', { class: 'noart' }),
        el('div', {}, el('div', { class: 't', text: inAd ? 'An ad is playing' : 'Nothing is playing' }), el('div', { class: 'a', text: inAd ? 'The song comes right after it.' : 'Start any song on YouTube Music first.' }))
      );
      return;
    }
    const best = bests[s.key] || 0;
    box.replaceChildren(
      s.art ? el('img', { src: s.art, alt: '' }) : el('div', { class: 'noart' }),
      el(
        'div',
        {},
        el('div', { class: 't', text: s.title }),
        el('div', { class: 'a', text: s.artist }),
        ...(best ? [el('div', { class: 'b', text: `Your best: ${best.toLocaleString()}` })] : [])
      )
    );
  }

  function renderSong() {
    world?.setCover(song?.art || '');
    if (!title.hidden) fillTrack(titleTrack, song);
    if (!pauseMenu.hidden) fillTrack(pauseTrack, song);
    if (!title.hidden) selectTitle(titleSel);
  }

  // ---- worlds -----------------------------------------------------------------------

  function currentTheme(): Theme {
    return settings.world === 'auto' ? (song ? themeForSong(song.key) : THEMES[0]) : themeById(settings.world);
  }

  let appliedTheme = '';
  function applyWorld() {
    world?.setCover(song?.art || '');
    const t = currentTheme();
    t.lanes.forEach((c, i) => wrap.style.setProperty(`--l${i}`, c));
    if (world && appliedTheme !== t.id) {
      appliedTheme = t.id;
      world.setTheme(t);
    }
  }

  // ---- settings -------------------------------------------------------------

  let appliedQuality = '';
  function applySettings() {
    if (!MODES[settings.mode]) settings.mode = OLD_MODES[settings.mode] || DEFAULTS.mode;
    if (!WORLD_IDS.includes(settings.world)) settings.world = 'auto';
    if (!HULLS[settings.hull]) settings.hull = DEFAULTS.hull;
    if (!PAINTS[settings.paint]) settings.paint = DEFAULTS.paint;
    if (!GLOWS[settings.glow]) settings.glow = DEFAULTS.glow;
    if (typeof settings.mouse !== 'boolean') settings.mouse = DEFAULTS.mouse;
    if (settings.jump !== 'toggle') settings.jump = 'hold';
    if (settings.touch !== 'drag') settings.touch = 'tap';
    settings.stick = Math.max(1, Math.min(10, Math.round(Number(settings.stick)) || 5));
    if (settings.stickMode !== 'analog') settings.stickMode = 'lanes';
    settings.binds = { ...DEFAULT_BINDS, ...(settings.binds || {}) };
    // The visualizer takes the hardest setup whatever is saved, and gives it back afterwards.
    const eff: Options = watch ? { ...settings, mode: 'hard', speed: 'fast', density: 'many', air: true, gates: 'auto', hints: false } : settings;
    const base = MODES[eff.mode];
    // Note density: a higher threshold and longer gaps mean fewer notes. The visualizer lets nearly every onset through.
    const dens = watch
      ? { dk: -0.55, gap: 0.6 }
      : base.all
      ? { dk: 0, gap: 1 }
      : { few: { dk: 0.45, gap: 1.4 }, normal: { dk: 0, gap: 1 }, many: { dk: -0.35, gap: 0.75 } }[eff.density] || { dk: 0, gap: 1 };
    Object.assign(engine.config, {
      k: base.k + dens.dk,
      minGap: base.minGap * dens.gap,
      bandGap: base.bandGap * Math.max(1, dens.gap),
    });
    state.setOptions(eff);
    state.auto = watch;
    if (world && appliedQuality !== settings.quality) {
      appliedQuality = settings.quality;
      world.setQuality(settings.quality);
    }
    world?.setShip(settings.hull, settings.paint, settings.glow);
    drawHulls();
    applyWorld();
    const mark = (btns: HTMLElement[], v: string) => btns.forEach((b) => b.classList.toggle('on', b.dataset.v === v));
    mark(modeBtns, settings.mode);
    mark(swatches, settings.world);
    mark(hullBtns, settings.hull);
    mark(paintBtns, settings.paint);
    mark(glowBtns, settings.glow);
    selectTitle(titleSel);
    if (!panel.hidden) renderPanel();
  }

  function setSetting<K extends keyof Options>(key: K, value: Options[K]) {
    settings[key] = value;
    applySettings();
    save({ settings });
  }

  let syncShownUntil = 0;
  function nudgeOffset(d: number) {
    setSetting('offset', Math.round(Math.max(-0.3, Math.min(0.3, settings.offset + d)) * 1000) / 1000);
    syncShownUntil = performance.now() + 1500;
  }

  load().then((r) => {
    if (r.settings) Object.assign(settings, r.settings);
    bests = r.bests || {};
    history = r.history || [];
    applySettings();
  });

  /** Keys that can't be changed. */
  const KEYS_FIXED: Legend = [
    [['[', ']'], 'Audio sync'],
    [['O'], 'Settings'],
    [['F'], 'Full screen'],
    [['Esc'], 'Close'],
  ];
  const RESERVED: Record<string, string> = {
    Escape: 'Esc closes menus and the game',
    Tab: 'Tab moves between buttons',
    Enter: 'Enter selects in menus',
    NumpadEnter: 'Enter selects in menus',
    KeyO: 'O opens the settings',
    KeyF: 'F switches full screen',
    BracketLeft: '[ and ] are the audio sync',
    BracketRight: '[ and ] are the audio sync',
  };
  /** The binding being changed in the settings: the next key press goes there. */
  let capture: { action: Action; slot: number } | null = null;
  function setBinds(b: Binds) {
    capture = null;
    setSetting('binds', b);
  }
  /** Puts a key on one slot of an action (null clears it); the key leaves any other action that had it. */
  function setBind(action: Action, slot: number, code: string | null) {
    const b = {} as Binds;
    for (const [a] of ACTIONS) b[a] = (settings.binds[a] || []).filter((c) => c !== code);
    const list = [...b[action]];
    if (code) list[slot] = code;
    else list.splice(slot, 1);
    b[action] = list.filter(Boolean).slice(0, 2);
    setBinds(b);
  }
  const actionOf = (code: string) => ACTIONS.find(([a]) => settings.binds[a]?.includes(code))?.[0];
  /** First key of an action, as shown in hints. */
  const keyOf = (a: Action) => (settings.binds[a]?.[0] ? keyName(settings.binds[a][0]) : '');
  const TOUCH_HELP: Record<Options['touch'], () => string> = {
    tap: () =>
      settings.air
        ? 'Lower row: that lane on the road. Upper row: that lane in the air, hold to keep flying. Sliding the finger works too'
        : 'Tap the left, middle or right of the screen to take that lane',
    drag: () =>
      settings.air ? 'The ship follows your finger. Raise the finger to fly, lower it to land. A tap with a second finger jumps' : 'The ship follows your finger from lane to lane',
  };
  const jumpText = () => (settings.jump === 'toggle' ? 'Jump up, again to land' : 'Jump, hold to fly');
  /** The controls line in play, for the keyboard: steps and lanes both work. */
  function keyLegend(): Legend {
    const items: Legend = [
      [[keyOf('left'), keyOf('right')], 'Move'],
      [[keyOf('lane1'), keyOf('lane2'), keyOf('lane3')], 'Lane'],
      [[keyOf('jump')], jumpText()],
      [[keyOf('pause')], 'Pause'],
    ];
    return items.filter(([keys]) => keys.every(Boolean));
  }
  const stickText = () =>
    settings.stickMode === 'analog' ? 'Move between lanes' : 'Hold left or right for lanes 1 and 3, let go for the middle';
  /** What the other buttons are called on the gamepad in use. */
  const padKeys = () =>
    ({
      xbox: { lt: 'LT', rt: 'RT', lb: 'LB', rb: 'RB', menu: 'Menu', view: 'View' },
      ps: { lt: 'L2', rt: 'R2', lb: 'L1', rb: 'R1', menu: 'Options', view: 'Share' },
      switch: { lt: 'ZL', rt: 'ZR', lb: 'L', rb: 'R', menu: '+', view: '-' },
    })[padFamily()];
  /** One gamepad layout: the face buttons are guitar frets, and the stick and D-pad steer as well. */
  const padHelp = (): Legend => {
    const [l, t, r, b] = faces();
    const k = padKeys();
    return [
      [[l, t, r], 'Lanes 1, 2 and 3, like guitar frets'],
      [['Left stick'], stickText()],
      [['Right stick'], 'Look around, let go to look ahead'],
      [['D-pad ← →'], 'One lane left or right'],
      [[b], jumpText()],
      [['D-pad ↓'], 'Land'],
      [[k.lt, k.rt], 'Previous and next song'],
      [[k.menu], 'Pause'],
      [[k.view], 'Pause and settings'],
      [[k.lb, k.rb], 'Audio sync'],
    ];
  };

  /** Phone: one long page, and the tabs jump to its parts. Rows for devices that aren't there are left out. */
  const phoneParts = () => TABS.filter((t) => t.id !== 'history');
  /** The sheet is that long page now. The history is a page of its own on the phone too. */
  const onePage = () => isPhone && tab !== 'history';
  const forPhone = (r: Row) => r.key !== 'mouse' && (!!curPad || !['stickMode', 'stick', 'rumble', 'jump'].includes(r.key));
  const forDesktop = (r: Row) => !['touch', 'marks'].includes(r.key);

  // Not scrollIntoView: that also moves the overlay around the page.
  function jumpTo(id: string) {
    const part = panelBody.querySelector<HTMLElement>(`[data-part=${id}]`);
    if (part) panelBody.scrollTo({ top: panelBody.scrollTop + part.getBoundingClientRect().top - panelBody.getBoundingClientRect().top, behavior: 'smooth' });
  }

  function resetSettings() {
    Object.assign(settings, DEFAULTS);
    applySettings();
    save({ settings });
    toast('Settings are back to defaults', 1800);
  }

  type NavItem = { el: HTMLElement; move?: (d: number) => void; press?: () => void };
  /** One piece of the sheet, and what the arrow keys can choose in it, in the same order as on screen. */
  type PanelRow = { node: HTMLElement; nav?: NavItem[] };

  /** A button that asks for a second press before it does something that can't be undone. */
  function confirmButton(text: string, again: string, fn: () => void): PanelRow {
    let sure = false;
    const b = el('button', {
      class: 'reset-keys',
      text,
      onclick: () => {
        if (!sure) {
          sure = true;
          b.textContent = again;
          return;
        }
        fn();
      },
    });
    return { node: b, nav: [{ el: b, press: () => b.click() }] };
  }

  function toggleRow(item: Row, lbl: HTMLElement): PanelRow {
    const v = settings[item.key];
    const sw = el('button', { class: `switch${v ? ' on' : ''}`, role: 'switch', 'aria-checked': String(!!v), 'aria-label': item.label });
    const flip = () => setSetting(item.key, !settings[item.key] as never);
    sw.addEventListener('click', flip);
    const row = el('div', { class: 'row' }, lbl, sw);
    return { node: row, nav: [{ el: row, move: flip, press: flip }] };
  }

  function segRow(item: Row, lbl: HTMLElement): PanelRow {
    const v = settings[item.key];
    const seg = el(
      'div',
      { class: item.options!.length > 4 ? 'seg many' : 'seg' },
      ...item.options!.map(([val, text]) => {
        const b = el('button', { class: v === val ? 'on' : '', 'aria-pressed': String(v === val), text });
        b.addEventListener('click', () => setSetting(item.key, val as never));
        return b;
      })
    );
    const row = el('div', { class: 'row stack' }, lbl, seg);
    const vals = item.options!.map(([val]) => val);
    const at = () => Math.max(0, vals.indexOf(String(settings[item.key])));
    const nav: NavItem = {
      el: row,
      move: (d) => {
        const j = Math.max(0, Math.min(vals.length - 1, at() + d));
        if (j !== at()) setSetting(item.key, vals[j] as never);
      },
      press: () => setSetting(item.key, vals[(at() + 1) % vals.length] as never),
    };
    return { node: row, nav: [nav] };
  }

  function rangeRow(item: Row, lbl: HTMLElement): PanelRow {
    const toUi = item.toUi || ((x: number) => x);
    const fromUi = item.fromUi || ((x: number) => x);
    const fmt = item.fmt || String;
    const n0 = toUi(settings[item.key] as number);
    const out = el('output', { text: fmt(n0) });
    const input = el('input', { type: 'range', min: item.min!, max: item.max!, step: item.step!, value: n0, 'aria-label': item.label });
    input.addEventListener('input', () => {
      const n = Number(input.value);
      out.textContent = fmt(n);
      (settings[item.key] as number) = fromUi(n);
      state.offset = settings.offset;
    });
    input.addEventListener('change', () => save({ settings }));
    const row = el('div', { class: 'row stack' }, lbl, el('div', { class: 'range' }, input, out));
    const nav: NavItem = {
      el: row,
      move: (d) => {
        const n = Math.max(item.min!, Math.min(item.max!, toUi(settings[item.key] as number) + d * item.step!));
        setSetting(item.key, fromUi(n) as never);
      },
    };
    return { node: row, nav: [nav] };
  }

  function settingRow(item: Row): PanelRow {
    const help = typeof item.help === 'function' ? item.help() : item.help;
    const lbl = el('div', { class: 'lbl' }, item.label, ...(help ? [el('small', { text: help })] : []));
    if (item.type === 'toggle') return toggleRow(item, lbl);
    if (item.type === 'seg') return segRow(item, lbl);
    return rangeRow(item, lbl);
  }

  /** The end of the Controls tab: the keys that can be changed, the ones that can't, and the gamepad. */
  function keyRows(): PanelRow[] {
    const name = padName();
    const binds = ACTIONS.map(([action, label]) => {
      const list = settings.binds[action] || [];
      const slots = [0, 1].map((slot) => {
        const waiting = capture?.action === action && capture.slot === slot;
        const code = list[slot];
        const b = el('button', {
          class: `key${waiting ? ' wait' : code ? '' : ' empty'}`,
          'aria-label': `${label}, key ${slot + 1}: ${code ? keyName(code) : 'none'}`,
          text: waiting ? 'Press a key' : code ? keyName(code) : '+',
        });
        b.addEventListener('click', () => {
          capture = waiting ? null : { action, slot };
          renderPanel();
        });
        return b;
      });
      const node = el('div', { class: 'bind' }, el('span', { text: label }), el('div', { class: 'keys' }, ...slots));
      const nav: NavItem = {
        el: node,
        move: (d) => {
          navSlot = Math.max(0, Math.min(1, navSlot + d));
          markNav();
        },
        press: () => slots[navSlot].click(),
      };
      return { node, nav };
    });
    const resetKeys = el('button', { class: 'reset-keys', text: 'Reset keys', onclick: () => setBinds({ ...DEFAULT_BINDS }) });
    return [
      {
        node: el(
          'div',
          { class: 'row stack' },
          el(
            'div',
            { class: 'lbl' },
            'Keys',
            el('small', { text: 'Click a key, then press the new one. Esc cancels, Backspace clears. Each action takes up to two keys.' })
          ),
          el('div', { class: 'binds' }, ...binds.map((b) => b.node)),
          resetKeys
        ),
        nav: [...binds.map((b) => b.nav), { el: resetKeys, press: () => resetKeys.click() }],
      },
      { node: el('div', { class: 'row stack help' }, el('div', { class: 'lbl', text: 'Other keys' }), legend(KEYS_FIXED)) },
      {
        node: el(
          'div',
          { class: 'row stack help' },
          el('div', { class: 'lbl' }, 'Gamepad', el('small', { text: name ? `Connected: ${name}` : 'Press any button on your gamepad to connect it.' })),
          legend(flying(padHelp()))
        ),
      },
    ];
  }

  function historyRows(): PanelRow[] {
    const n = history.length;
    const count = el(
      'div',
      { class: 'row' },
      el('div', { class: 'lbl' }, n ? `${n} ${n === 1 ? 'song' : 'songs'} finished` : 'No finished songs yet', el('small', { text: 'Songs you played from start to end. Skipped or partly played ones and Watch are not here.' }))
    );
    const songs = history.map((h): PanelRow => {
      const [letter, color] = gradeOf(h.acc);
      const grade = el('b', { class: 'hg', text: letter });
      grade.style.color = color;
      const when = new Date(h.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      const row = el(
        'div',
        { class: 'row hist' },
        h.art ? el('img', { src: h.art, alt: '', loading: 'lazy' }) : el('span', { class: 'noart' }),
        el('div', { class: 'lbl' }, el('div', { class: 'ht', text: h.title }), el('small', { text: h.artist }), el('small', { text: `${MODES[h.mode]?.label || h.mode} · ${when}` })),
        el('div', { class: 'hs' }, el('b', { text: h.score.toLocaleString() }), el('small', { text: `${h.acc}% · combo ${h.combo}` })),
        grade
      );
      return { node: row, nav: [{ el: row }] };
    });
    const clear = () => {
      history = [];
      save({ history });
      renderPanel();
    };
    return [{ node: count }, ...songs, ...(n ? [confirmButton('Clear history', 'Press again to clear it for good', clear)] : [])];
  }

  function aboutRows(): PanelRow[] {
    const version = app?.version() || ext?.runtime?.getManifest?.().version;
    return [
      { node: el('div', { class: 'row' }, el('div', { class: 'about' }, mark(), 'YouSurf'), el('small', { text: version ? `Version ${version}` : 'Development build' })) },
      ...ABOUT.map(({ title: head, text, links }): PanelRow => {
        const as = links.map(([label, href]) => el('a', { class: 'bind', href, target: '_blank', rel: 'noopener noreferrer' }, label));
        return {
          node: el('div', { class: 'row stack' }, el('div', { class: 'lbl' }, head, el('small', { text })), el('div', { class: 'links' }, ...as)),
          nav: as.map((a) => ({ el: a, press: () => a.click() })),
        };
      }),
    ];
  }

  /** Everything in the sheet for the open tab, or for the whole long page on the phone. */
  function panelRows(): PanelRow[] {
    if (onePage()) {
      return phoneParts().flatMap((t) => [
        // Before the About part, which is the last heading.
        ...(t.id === 'about' ? [confirmButton('Reset all settings', 'Tap again to reset them', resetSettings)] : []),
        { node: el('h3', { class: 'sect', 'data-part': t.id, text: t.label }) },
        ...t.rows.filter(forPhone).map(settingRow),
        ...(t.id === 'about' ? aboutRows() : []),
      ]);
    }
    if (tab === 'history') return historyRows();
    if (tab === 'about') return aboutRows();
    const rows = TABS.find((t) => t.id === tab)!.rows.filter(forDesktop).map(settingRow);
    return tab === 'controls' ? [...rows, ...keyRows()] : rows;
  }

  function showTab(id: string) {
    tab = id;
    capture = null; // a key slot waiting on another tab would eat the next key press
    navSel = 0;
    panelBody.scrollTop = 0;
    renderPanel();
  }

  function renderTabs() {
    panelTitle.textContent = isPhone && tab === 'history' ? 'History' : 'Settings';
    tabsEl.hidden = isPhone && tab === 'history';
    if (onePage()) {
      tabsEl.replaceChildren(...phoneParts().map((t) => el('button', { text: t.label, onclick: () => jumpTo(t.id) })));
      return;
    }
    tabsEl.replaceChildren(
      ...TABS.map((t) =>
        el('button', {
          class: t.id === tab ? 'on' : '',
          role: 'tab',
          'aria-selected': String(t.id === tab),
          text: t.label,
          onclick: () => showTab(t.id),
        })
      )
    );
  }

  function renderPanel() {
    renderTabs();
    const scrollTop = panelBody.scrollTop;
    const rows = panelRows();
    navItems = [...rows.flatMap((r) => r.nav ?? []), { el: panelTip, press: () => panelTip.click() }];
    panelBody.replaceChildren(...rows.map((r) => r.node));
    panelBody.scrollTop = scrollTop;
    navSel = Math.max(0, Math.min(navItems.length - 1, navSel));
    markNav();
  }

  // The sheet from a gamepad or the arrow keys: up and down choose a row, left and right change it,
  // A / Enter toggles or picks the next value, LB / RB switch tabs.
  let navItems: NavItem[] = [];
  let navSel = 0;
  /** Which of the two key slots is chosen on a key binding row. */
  let navSlot = 0;
  /** The highlight shows once the sheet is driven by a gamepad or keys, and hides when the mouse moves over it. */
  let navOn = false;
  function markNav() {
    panel.classList.toggle('nav', navOn);
    navItems.forEach((it, i) => {
      it.el.classList.toggle('sel', i === navSel);
      it.el.querySelectorAll('.key').forEach((k, j) => k.classList.toggle('slot', i === navSel && j === navSlot));
    });
    if (navOn) navItems[navSel]?.el.scrollIntoView({ block: 'nearest' });
  }
  function panelNav(d: number) {
    navOn = true;
    if (navItems.length) navSel = Math.max(0, Math.min(navItems.length - 1, navSel + d));
    markNav();
  }
  function panelMove(d: number) {
    navOn = true;
    navItems[navSel]?.move?.(d);
    markNav();
  }
  function panelPress() {
    navOn = true;
    navItems[navSel]?.press?.();
    markNav();
  }
  function switchTab(d: number) {
    const i = TABS.findIndex((t) => t.id === tab);
    navOn = true;
    showTab(TABS[(i + d + TABS.length) % TABS.length].id);
  }
  panel.addEventListener('pointermove', () => {
    if (!navOn) return;
    navOn = false;
    markNav();
  });

  /** The settings proper, not the lists that share the sheet with them. */
  function openSettings() {
    if (tab === 'history' || tab === 'about') tab = 'game';
    togglePanel(true);
  }

  function openHistory() {
    tab = 'history';
    navSel = 0;
    togglePanel(true);
  }

  function togglePanel(show: boolean = !!panel.hidden) {
    panel.hidden = !show;
    capture = null;
    gearBtn.classList.toggle('on', show);
    if (show) renderPanel();
    if (show && isPhone) panelBody.scrollTop = 0;
  }

  // ---- HUD ------------------------------------------------------------------------

  const shown: Record<string, string> = {};
  /** Sets text only when it changed (the HUD updates every frame). */
  function setText(node: HTMLElement, key: string, text: string) {
    if (shown[key] !== text) {
      shown[key] = text;
      node.textContent = text;
    }
  }
  /** Runs `fn` only when the value for `key` changed. */
  function onChange(key: string, value: string, fn: () => void) {
    if (shown[key] !== value) {
      shown[key] = value;
      fn();
    }
  }

  /** Without the upper level there is no jumping, so its keys are not listed. */
  const flying = (items: Legend): Legend => (state.opts.air ? items : items.filter(([, text]) => !/^(Jump|Land)/.test(text)));

  /** Key hints everywhere follow the device used last, so an idle gamepad doesn't hide the keyboard hints. */
  let lastDevice: 'keys' | 'pad' | 'touch' = isPhone ? 'touch' : 'keys';
  overlay.addEventListener('pointerdown', (e) => e.pointerType === 'touch' && (lastDevice = 'touch'), true);
  function updateLegends() {
    onChange('touch', String(isPhone || lastDevice === 'touch'), () => wrap.classList.toggle('touch', isPhone || lastDevice === 'touch'));
    onChange('padded', String(lastDevice === 'pad'), () => wrap.classList.toggle('padded', lastDevice === 'pad'));
    const tapping = lastDevice === 'touch' && !watch;
    onChange('marks', `${tapping} ${settings.touch} ${state.opts.air}`, () => {
      marks.root.hidden = !tapping;
      marks.set(settings.touch, state.opts.air);
    });
    const usesPad = lastDevice === 'pad' && !!activePad();
    onChange('frets', (world ? 'w' : '') + JSON.stringify(fretLabels()), () => world?.setPadLabels(fretLabels()));
    const ctl = JSON.stringify([settings.binds, settings.jump, settings.stickMode, padFamily()]);
    onChange('device', `${usesPad ? 'pad' : lastDevice}${state.opts.air ? '' : ' road'}${watch ? ' watch' : ''} ${ctl}`, () => {
      const k = padKeys();
      const pauseKey = usesPad ? k.menu : keyOf('pause') || 'Esc';
      const [l, t, r, b] = faces();
      const padLegend: Legend = [
        [[l, t, r], 'Lane'],
        [['Stick'], 'Move'],
        [[b], jumpText()],
        [[k.lt, k.rt], 'Song'],
        [[k.menu], 'Pause'],
      ];
      hudLegend.hidden = tapping;
      hudLegend.replaceChildren(
        legend(watch ? [[[], 'Visualizer: the ship flies itself'], ...(lastDevice === 'touch' ? [] : ([[[pauseKey], 'Pause and menu']] as Legend))] : flying(usesPad ? padLegend : keyLegend()))
      );
      panelFoot.replaceChildren(
        legend(
          usesPad
            ? [[[k.lb, k.rb], 'Tabs'], [['D-pad'], 'Choose, change'], [['A'], 'Select'], [['B'], 'Done']]
            : [[['↑', '↓'], 'Choose'], [['←', '→'], 'Change'], [['Enter'], 'Select'], [['Esc'], 'Done']]
        )
      );
      goKey.textContent = usesPad ? 'A' : 'Enter';
      watchKey.textContent = usesPad ? 'X' : 'V';
      titleLegend.replaceChildren(
        legend(
          usesPad
            ? [[['D-pad'], 'Choose and change'], [['A'], 'Start'], [['B'], 'Close']]
            : [[['↑', '↓'], 'Choose'], [['←', '→'], 'Change'], [['Enter'], 'Start']]
        )
      );
      pauseLegend.replaceChildren(
        legend(
          usesPad
            ? [[['D-pad'], 'Choose'], [['A'], 'Select'], [[k.lt, k.rt], 'Song'], [[k.menu], 'Resume']]
            : [[['↑', '↓', '←', '→'], 'Choose'], [['Enter'], 'Select'], [['Esc'], 'Resume']]
        )
      );
    });
  }

  const clockText = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  let nowDur = 0;
  /** The song being heard and how much of it is left. The player is 3 s ahead of what is heard. */
  function showNow() {
    const s = heard || song;
    hudNow.hidden = !app || state.paused || !s;
    const v = engine.video;
    if (hudNow.hidden || !s || !v) return;
    setText(nowTitle, 'nowTitle', s.title);
    setText(nowArtist, 'nowArtist', s.artist);
    let pos = 0;
    if (inAd) nowDur = 0;
    else if (s.key !== song?.key) pos = nowDur; // the last seconds, while the player already has the next song
    else {
      if (Number.isFinite(v.duration)) nowDur = v.duration; // not known while the next song loads
      pos = Math.max(0, Math.min(nowDur, v.currentTime - L));
    }
    setText(nowLeft, 'nowLeft', inAd ? 'Ad' : nowDur ? `-${clockText(nowDur - pos)}` : '');
    onChange('nowPos', (nowDur ? pos / nowDur : 0).toFixed(3), () => (nowFill.style.transform = `scaleX(${nowDur ? pos / nowDur : 0})`));
  }

  let lastCount = -1;
  let padHintUntil = 0;
  let barUntil = 0;
  overlay.addEventListener('pointermove', () => (barUntil = performance.now() + 2500));
  function updateHud() {
    updateLegends();
    onChange('running', String(state.running), () => {
      hud.hidden = !state.running;
      pauseBtn.hidden = !state.running;
    });
    // The corner buttons belong to the run: the menus have their own, and in play they fade out until the mouse moves.
    const barMode = !title.hidden || paused ? 'off' : !state.running || !panel.hidden || lastDevice === 'touch' || performance.now() < barUntil ? 'on' : 'idle';
    onChange('bar', barMode, () => {
      bar.hidden = barMode === 'off';
      bar.classList.toggle('idle', barMode === 'idle');
    });
    if (!state.running) return;
    const ctx = engine.ctx!;
    if (world) {
      const mult = state.mult();
      // The meter on the wings fills as the combo climbs to the next multiplier.
      world.setHud(
        {
          visible: !paused,
          score: state.score,
          best: heard ? bests[heard.key] || 0 : 0,
          mult,
          combo: state.combo,
          acc: state.total ? Math.round((state.hits / state.total) * 100) : 100,
        },
        mult >= 8 ? 10 : state.combo % 10
      );
      const hot = world.theme.lanes[state.glowC] || world.theme.lanes[1];
      onChange('hot', hot, () => wrap.style.setProperty('--hot', hot));
    }

    const since = ctx.currentTime - state.startAt;
    const count = since < L ? Math.ceil(L - since) : 0;
    if (count !== lastCount) {
      lastCount = count;
      hudCount.hidden = !count;
      if (count) {
        hudCountN.textContent = String(count);
        hudCountN.classList.remove('tick');
        void hudCountN.offsetWidth;
        hudCountN.classList.add('tick');
      }
    }
    let msg = '';
    if (count) msg = '';
    else if (engine.blocked) msg = "Can't read the audio of this tab. Another audio extension may be in the way.";
    else if (!state.paused && performance.now() / 1000 - state.lastNoteAt > 5) msg = inAd ? 'An ad is playing. The gems come with the song.' : 'Play a song to start surfing';
    onChange('msg', msg, () => {
      hudMsg.hidden = !msg;
      hudMsg.textContent = msg;
    });

    // Controls line: for the first 20 s, and again for a while after a gamepad connects.
    const left = Math.max((lastDevice === 'touch' ? 11 : 20) - since, (padHintUntil - performance.now()) / 1000);
    const op = (state.opts.hints || watch) && left > 0 && !state.paused && !rating ? Math.min(1, left / 3) : 0;
    onChange('legendOp', op.toFixed(2), () => (hudLegend.style.opacity = op.toFixed(2)));
    // Touch marks stay for the whole run, their words go with the controls line.
    onChange('markOp', `${op.toFixed(2)} ${settings.marks} ${state.paused}`, () => {
      marks.root.style.opacity = state.paused ? '0' : settings.marks ? '1' : op.toFixed(2);
      marks.root.style.setProperty('--tips', op.toFixed(2));
    });
    showNow();

    hudRate.hidden = !rating || state.paused;
    if (rating) {
      setText(rateName, 'rateName', rating.title);
      const side = state.side();
      onChange('rateSide', String(side), () => rateSides.forEach((s, i) => s.classList.toggle('on', i - 1 === side)));
    }

    hudSync.hidden = performance.now() > syncShownUntil;
    if (!hudSync.hidden) {
      const ms = Math.round(settings.offset * 1000);
      setText(hudSync, 'sync', `Sync ${ms > 0 ? '+' : ''}${ms} ms`);
    }

    // Level hint: the next orb is on the other level.
    const next = state.nextOrb();
    const showLvl = state.opts.hints && !!next && next.air !== state.py > 0.5 && next.t - state.now < 0.9 && !state.paused;
    hudLvl.hidden = !showLvl;
    if (showLvl && world) {
      const sh = world.shipScreen();
      const up = next!.air;
      hudLvl.className = `lvl ${up ? 'up' : 'down'}`;
      hudLvl.style.left = `${sh.x / ui}px`;
      hudLvl.style.top = `${(sh.y + (up ? -1 : 1) * sh.ppl * 0.45) / ui}px`;
    }
  }

  function popup(text: string, x: number, y: number, color: string, big = false) {
    const p = el('div', { class: big ? 'pop big' : 'pop', text });
    p.style.left = `${x / ui}px`;
    p.style.top = `${y / ui}px`;
    p.style.color = color;
    pops.append(p);
    setTimeout(() => p.remove(), big ? 1400 : 800);
  }

  state.onEvent = (type, n) => {
    if (!world) return;
    const sh = () => world!.shipScreen();
    switch (type) {
      case 'beat':
        world.onBeat(n!);
        break;
      case 'hit': {
        world.onHit(n!);
        const s = sh();
        // The score is beside the ship already: only a new multiplier is worth a word.
        if (state.combo % 10 === 0 && state.combo <= 70) popup(`×${state.mult()}`, s.x, s.y - s.ppl * 0.75, '#ffffff');
        rumble('hit');
        break;
      }
      case 'milestone': {
        const r = canvas.getBoundingClientRect();
        popup(`${state.combo} combo`, r.width / 2, r.height * (r.height > r.width ? 0.22 : 0.3), '#ffffff', true);
        rumble('milestone');
        break;
      }
      case 'crash': {
        world.onCrash(n!);
        const s = sh();
        popup('Crash', s.x, s.y - s.ppl * 0.6, world.theme.gate);
        rumble('crash');
        break;
      }
      case 'miss':
        world.onMiss(state.broke);
        break;
      case 'hop': {
        world.onHop(n!);
        const s = sh();
        popup('Hop', s.x, s.y - s.ppl * 0.6, '#ffffff');
        break;
      }
      case 'land':
        world.onLand();
        rumble('land');
        break;
      case 'glide':
      case 'rush':
      case 'cork':
      case 'tunnel': {
        const r = canvas.getBoundingClientRect();
        const text = { glide: 'Glide', rush: 'Rush', cork: 'Corkscrew', tunnel: 'Tunnel' }[type];
        popup(text, r.width / 2, r.height * 0.22, '#ffffff', true);
        if (type === 'rush') rumble('milestone');
        break;
      }
    }
  };

  // ---- main loop --------------------------------------------------------------------

  let raf = 0;
  let lastTs = 0;
  let idleT = 0;

  /**
   * The game clock follows the audio clock. That one moves in steps of an audio block and its latency
   * estimate wobbles, which made everything pinned to "now" (the ship, the pads under it) shiver against
   * the smoothed camera. So the clock runs on frame time and is only steered gently towards the audio.
   */
  let clock = NaN;
  function gameNow(dt: number) {
    const c = engine.ctx!;
    const raw = c.currentTime - L - (c.outputLatency || c.baseLatency || 0) + state.offset;
    // Start, pause or a long hitch: take the audio time as it is. Android's audio moves in steps of up to 0.1 s,
    // so a smaller difference is no reason to jump: that showed as a jerk of the whole road.
    if (state.paused || !(Math.abs(raw - clock - dt) < 0.25)) clock = raw;
    else clock += dt + (raw - clock - dt) * damp(2, dt);
    return clock;
  }

  let pausedDrawn = 0;

  function frame(ts: number) {
    raf = requestAnimationFrame(frame);
    const dt = lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    pollPad();
    if (!world) return;
    world.showroom = !title.hidden;
    if (state.running) {
      const now = gameNow(dt);
      if (!state.paused) {
        state.update(now, dt);
        passPortal(now);
      }
      // Nothing moves while paused: a few frames a second show a changed setting and leave the rest of the time to the menu.
      if (!state.paused || ts - pausedDrawn > 120) {
        world.render(now, state.paused ? 0 : dt);
        pausedDrawn = ts;
      }
    } else {
      // Title screen: glide along an empty road while the lights play.
      idleT += dt;
      state.now = idleT;
      world.render(idleT, dt, true);
    }
    updateHud();
  }

  // ---- gamepad ------------------------------------------------------------------

  const pad = { prev: {} as Record<string, boolean>, held: {} as Record<string, number>, stick: false, zone: 0, index: -1, quietUntil: 0, letGo: false };
  /** The gamepad in use this frame. */
  let curPad: PadData | null = null;
  /** Whether it was read through the page's world (see padbridge.ts). */
  let padViaPage = false;
  let pageReply = '';
  document.addEventListener(PAD_REPLY, (e) => (pageReply = String((e as CustomEvent).detail || '')));

  function readPads(): PadData[] {
    const own = livePads();
    padViaPage = false;
    if (own.length) return own.map(snapshot);
    pageReply = '';
    document.dispatchEvent(new CustomEvent(PAD_ASK));
    if (!pageReply) return [];
    try {
      const list = JSON.parse(pageReply) as PadData[];
      padViaPage = list.length > 0;
      return list;
    } catch {
      return [];
    }
  }

  function activePad(): PadData | null {
    return curPad;
  }

  function padName() {
    const gp = activePad();
    return gp ? gp.id.replace(/\s*\(.*\)\s*$/, '') || 'Gamepad' : '';
  }

  /** Picks the gamepad in use and notices when one appears or goes away. */
  function trackPad() {
    const pads = readPads();
    const busy = (p: PadData | null | undefined) => !!p && p.pressed.some(Boolean);
    // Racing wheels, flight sticks and the like report as gamepads too, often with a button or an axis
    // held at rest. Real controllers have the standard mapping, and the buttons here assume it: only those count.
    // Android only calls the pads it knows by name standard, and lays the others out the same way.
    const pool = pads.filter((p) => p.standard || (isPhone && p.axes.length >= 4 && p.pressed.length >= 16));
    let gp = pool.find((p) => p.index === pad.index) || null;
    // With several controllers, the one whose buttons are pressed is the one in use.
    if (!busy(gp)) gp = pool.find(busy) || gp || pool[0] || null;
    const had = !!curPad;
    curPad = gp;
    if (gp && gp.index !== pad.index) {
      pad.index = gp.index;
      pad.prev = {};
      pad.zone = 0;
    }
    if (!!gp === had) return;
    if (!gp) pad.index = -1;
    else if (performance.now() > pad.quietUntil) {
      lastDevice = 'pad';
      padHintUntil = performance.now() + 8000;
    }
    if (performance.now() > pad.quietUntil) toast(gp ? `${padName()} connected` : 'Gamepad disconnected', 2500);
    if (!panel.hidden) renderPanel();
  }

  /** True only on the frame the input goes down. */
  function padDown(name: string, isDown: boolean) {
    const was = pad.prev[name];
    pad.prev[name] = isDown;
    return isDown && !was;
  }

  /** Held: fires once, then repeats after a short wait (for long lists and sliders). */
  function padRepeat(name: string, isDown: boolean) {
    const now = performance.now();
    if (!isDown) {
      delete pad.held[name];
      return false;
    }
    const t = pad.held[name];
    if (t === undefined || now >= t) {
      pad.held[name] = now + (t === undefined ? 380 : 70);
      return true;
    }
    return false;
  }

  /** The same press must not also jump. */
  function noJump() {
    pad.prev.up = true;
  }

  type PadInput = ReturnType<typeof readInput>;
  /**
   * This frame's sticks, held directions and new presses. Reading the presses uses them up, so call it once per frame.
   * Left, right, X, Y, LB and RB are not used up here: a screen does that itself, only on the frames it is showing.
   */
  function readInput(gp: PadData) {
    const on = (i: number) => !!gp.pressed[i] || gp.buttons[i] > 0.5;
    const ax = gp.axes[0] || 0;
    const ay = gp.axes[1] || 0;
    const up = on(12) || ay < -0.6;
    const down = on(13) || ay > 0.6;
    return {
      on,
      ax,
      ay,
      lx: gp.axes[2] || 0,
      ly: gp.axes[3] || 0,
      // Held: the D-pad or the stick.
      up,
      down,
      left: on(14) || ax < -0.6,
      right: on(15) || ax > 0.6,
      // Pressed on this frame.
      navUp: padDown('navUp', up),
      navDown: padDown('navDown', down),
      a: padDown('a', on(0)),
      b: padDown('b', on(1)),
      start: padDown('start', on(9)),
      view: padDown('view', on(8)),
      prevSong: padDown('lt', on(6)),
      nextSong: padDown('rt', on(7)),
    };
  }

  /** Polls the gamepad every frame while the game is open. Standard mapping. */
  function pollPad() {
    if (!isOpen) return;
    trackPad();
    const gp = curPad;
    if (world) world.look.x = world.look.y = 0;
    if (!gp) return;
    const p = readInput(gp);
    if (Math.max(Math.abs(p.ax), Math.abs(p.ay), Math.abs(p.lx), Math.abs(p.ly)) > 0.5 || gp.pressed.some(Boolean)) lastDevice = 'pad';
    if (!panel.hidden) return padPanel(p);
    if (!title.hidden) return padTitle(p);
    if (!state.running) {
      if (p.a && !gate.hidden) gateBtn.click();
      if (p.b) closeGame();
      return;
    }
    if (p.prevSong || p.nextSong) {
      skipSong(p.nextSong ? 1 : -1);
      return;
    }
    if (paused) return padPause(p);
    padFly(p);
  }

  function padPanel(p: PadInput) {
    // Waiting for a key to bind: that needs the keyboard, B cancels.
    if (capture) {
      if (p.b || p.view) {
        capture = null;
        renderPanel();
      }
      return;
    }
    if (padRepeat('pUp', p.up)) panelNav(-1);
    if (padRepeat('pDown', p.down)) panelNav(1);
    if (padRepeat('pLeft', p.left)) panelMove(-1);
    if (padRepeat('pRight', p.right)) panelMove(1);
    if (p.a) {
      noJump();
      panelPress();
    }
    if (padDown('lb', p.on(4))) switchTab(-1);
    if (padDown('rb', p.on(5))) switchTab(1);
    if (p.start || p.b) togglePanel(false);
    // The same button that paused the game for the settings leads all the way back.
    if (p.view) {
      togglePanel(false);
      setPaused(false);
    }
  }

  function padTitle(p: PadInput) {
    if (p.navUp) selectTitle(titleSel - 1);
    if (p.navDown) selectTitle(titleSel + 1);
    if (padDown('left', p.left)) TITLE_ROWS[titleSel].move?.(-1);
    if (padDown('right', p.right)) TITLE_ROWS[titleSel].move?.(1);
    if (p.a) {
      noJump();
      titleEnter();
    }
    if (padDown('x', p.on(2))) startRun(true);
    if (p.start || p.view) openSettings();
    if (p.b) closeGame();
  }

  function padPause(p: PadInput) {
    if (p.navUp) selectPause(pauseSel - 1);
    if (p.navDown) selectPause(pauseSel + 1);
    if (padDown('left', p.left)) pauseMove(-1);
    if (padDown('right', p.right)) pauseMove(1);
    if (p.a) {
      noJump();
      pauseEnter();
    }
    if (padDown('y', p.on(3)) || p.b) setPaused(false);
    if (p.start) setPaused(false);
    if (p.view) openSettings();
  }

  function padFly(p: PadInput) {
    // Stick sensitivity 0..1: low means a big dead zone, a soft curve and the ship snapping to lanes.
    const sens = (Math.max(1, Math.min(10, settings.stick)) - 1) / 9;
    // Guitar Hero style: the left, top and right face buttons are the frets for lanes 1, 2 and 3.
    // The stick and D-pad steer at the same time, so either style works mid-song.
    if (padDown('x', p.on(2))) state.lane(0);
    if (padDown('y', p.on(3))) state.lane(1);
    if (p.b) state.lane(2);
    if (p.start || p.view) setPaused(true);
    if (p.view) openSettings();
    // Past a small dead zone the camera follows the stick, and comes back when it is let go.
    const far = Math.hypot(p.lx, p.ly);
    if (world && far > 0.15) {
      const k = (Math.min(1, far) - 0.15) / 0.85 / far;
      world.look.x = p.lx * k;
      world.look.y = p.ly * k;
    }
    if (padDown('left', p.on(14))) state.move(-1);
    if (padDown('right', p.on(15))) state.move(1);
    steerStick(p.ax, sens);
    const jump = p.on(0) || p.on(12) || p.ay < -(0.85 - sens * 0.35);
    if (jump !== !!pad.prev.up) state.up(jump);
    pad.prev.up = jump;
    if (p.navDown) state.land();
    if (padDown('lb', p.on(4))) nudgeOffset(-0.01);
    if (padDown('rb', p.on(5))) nudgeOffset(0.01);
  }

  /** The left stick steers by lanes or freely, as set in the settings. */
  function steerStick(ax: number, sens: number) {
    const dz = 0.42 - sens * 0.3;
    const past = Math.abs(ax) > dz;
    if (!past) pad.letGo = false;
    if (settings.stickMode !== 'analog') {
      // Held left: lane 1, held right: lane 3, at rest: the middle. Only a change of zone moves the ship,
      // so the D-pad and the fret buttons still work while the stick rests. A small gap keeps the edge from flickering.
      const enter = 0.62 - sens * 0.4;
      const leave = enter - 0.12;
      let z = pad.zone;
      if (ax < -enter) z = -1;
      else if (ax > enter) z = 1;
      else if (Math.abs(ax) < leave) z = 0;
      if (z !== pad.zone) {
        pad.zone = z;
        state.lane(z + 1);
      }
    } else if (past) {
      // Held since before the rating began: that was for a gem, not for a like.
      if (pad.letGo) return;
      const x = Math.sign(ax) * Math.min(1, Math.pow((Math.abs(ax) - dz) / (1 - dz), 2.2 - sens * 1.3) * (1 + sens * 0.5));
      const snapped = Math.round(x);
      state.analog((snapped + (x - snapped) * (0.25 + sens * 0.75)) / 1.2);
      pad.stick = true;
    } else if (pad.stick) {
      pad.stick = false;
      state.analog(null);
    }
  }

  function rumble(kind: 'hit' | 'milestone' | 'crash' | 'land') {
    if (watch || !settings.rumble || !curPad) return;
    const fx: RumbleFx = {
      hit: { duration: 35, weakMagnitude: 0.3, strongMagnitude: 0 },
      milestone: { duration: 120, weakMagnitude: 0.5, strongMagnitude: 0.3 },
      crash: { duration: 200, weakMagnitude: 0.4, strongMagnitude: 0.9 },
      land: { duration: 160, weakMagnitude: 0.6, strongMagnitude: 0.6 },
    }[kind];
    if (padViaPage) document.dispatchEvent(new CustomEvent(PAD_RUMBLE, { detail: JSON.stringify({ index: curPad.index, fx }) }));
    else playRumble(curPad.index, fx);
  }

  // ---- open / close -----------------------------------------------------------------

  function openGame() {
    if (isOpen) return;
    isOpen = true;
    app?.game(true);
    fitToPlayerBar();
    overlay.hidden = false;
    launch.hidden = true;
    if (!world) {
      try {
        world = new World(canvas, state);
        world.phone = isPhone;
        appliedQuality = '';
        appliedTheme = world.theme.id;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        if (opts.rootId === 'yousurf-dev') Object.assign(window as any, { __ysWorld: world, __ysState: state });
      } catch (e) {
        console.error('[YouSurf] WebGL failed', e);
        showGate('3D graphics are not available in this browser (WebGL is off).', 'Close');
        return;
      }
    }
    applySettings();
    pad.prev = {};
    pad.zone = 0;
    // A pad that is already there when the game opens is not news.
    pad.quietUntil = performance.now() + 1200;
    lastTs = 0;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(frame);
    showTitle();
  }

  function showTitle() {
    state.stop();
    startSel = 0;
    if (watch) {
      watch = false;
      applySettings();
    }
    state.track.reset(idleT);
    world?.reset();
    pauseMenu.hidden = true;
    portalAt = flashAt = NaN;
    rating = null;
    world?.setHud({ visible: false, score: 0, best: 0, mult: 1, combo: 0, acc: 100 }, 0);
    actionSel = 0;
    phone?.show('home');
    selectTitle(0);
    showMenu(title);
    fillTrack(titleTrack, song);
    applyWorld();
  }

  /** A run plays the whole song: back to its first second, and on if it was paused. Long mixes and podcasts keep their place. */
  async function fromTheTop() {
    const v = engine.video;
    if (!v || adPlaying()) return;
    if (v.currentTime > 0.5 && v.duration < 20 * 60) await rewind(v);
    if (v.paused) v.play().catch(() => {});
  }

  /** Goes to the start of the song and waits until the player is really there. */
  function rewind(v: HTMLMediaElement) {
    return new Promise<void>((done) => {
      const end = () => {
        clearTimeout(timer);
        v.removeEventListener('seeked', end);
        done();
      };
      const timer = window.setTimeout(end, 1500);
      v.addEventListener('seeked', end);
      v.currentTime = 0;
    });
  }

  async function begin() {
    if (!isOpen || !world) return;
    title.hidden = true;
    gate.hidden = true;
    let running = false;
    try {
      running = await engine.prepare();
    } catch (e) {
      return showGate(`Audio couldn't start: ${(e as Error).message}`, 'Try again');
    }
    if (!isOpen) return;
    if (!running) return showGate('Chrome needs one click before the game can play audio.', 'Start');
    try {
      engine.attach();
    } catch (e) {
      if ((e as Error).message === 'NO_MEDIA') return showGate('Start any song on YouTube Music first.', 'Try again');
      return showGate(
        "Can't connect to the player. Another extension (an equalizer or volume booster) may already control this tab's audio. Turn it off and reload the page.",
        'Try again'
      );
    }
    await fromTheTop();
    if (!isOpen) return;
    engine.setDelayed(true);
    const ctx = engine.ctx!;
    state.start(ctx.currentTime, ctx.currentTime);
    world.reset();
    lastCount = -1;
    listen.reset();
    renderSong();
    // The run starts through a portal with the song's name, right where its first sound is heard.
    heard = song;
    openPortal(ctx.currentTime, undefined);
    engine.startAnalysis(
      // An ad has no gems: its sound says nothing about the song it interrupts.
      (n) => adPlaying() || state.addNote(n),
      (f) => state.addFrame(f)
    );
  }

  /** Ends the run and puts the audio back to live. Returns whether it was paused. */
  function endRun() {
    const wasPaused = paused;
    if (paused) {
      paused = false;
      state.paused = false;
      engine.ctx?.resume().catch(() => {});
    }
    if (state.running) {
      // Before the ship reaches a portal the score still belongs to the song that ends there.
      recordBest(heard);
      state.stop();
    }
    engine.stopAnalysis();
    engine.setDelayed(false, wasPaused);
    pauseMenu.hidden = true;
    hideResult();
    return wasPaused;
  }

  function toTitle() {
    if (!isOpen) return;
    const wasPaused = endRun();
    gate.hidden = true;
    showTitle();
    // The menu plays the song live again.
    const v = engine.video;
    if (wasPaused && v && v.paused && !v.ended) v.play().catch(() => {});
  }

  function closeGame() {
    if (!isOpen) return;
    isOpen = false;
    app?.game(false);
    endRun();
    togglePanel(false);
    cancelAnimationFrame(raf);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    overlay.hidden = true;
    gate.hidden = true;
    title.hidden = true;
    launch.hidden = false;
  }

  function toggle() {
    if (isOpen) closeGame();
    else openGame();
  }

  // ---- pause ------------------------------------------------------------------------
  // Pausing freezes the AudioContext too: the 3 s in the delay line wait for us
  // instead of playing out, and the road stops exactly where the music stopped.

  let paused = false;
  let pauseTimer = 0;

  function selectPause(i: number) {
    pauseSel = (i + pauseRows.length) % pauseRows.length;
    pauseRows.forEach((r, j) => r.classList.toggle('sel', j === pauseSel));
    songBtns.forEach((b, j) => b.classList.toggle('sel', pauseSel === SONG_ROW && j === songSel));
  }

  /** The player's own previous / next button. */
  function playerButton(dir: number) {
    return document.querySelector<HTMLElement>(`ytmusic-player-bar ${dir < 0 ? '.previous-button' : '.next-button'}`);
  }

  /** From the pause menu or a gamepad: go to the next or the previous song. The portal for it opens by itself when the player switches. */
  async function skipSong(dir: number) {
    const btn = playerButton(dir);
    // Before the first run the engine has no video yet.
    const v = engine.video || document.querySelector('video');
    if (!btn || !v) return toast("Can't reach the player's buttons. Use the player bar below.");
    const from = song?.key;
    // Late in a song the player's "previous" only rewinds it: start from zero so it really steps back.
    if (dir < 0 && !adPlaying()) await rewind(v);
    await setPaused(false);
    const t = engine.ctx ? engine.ctx.currentTime : NaN;
    btn.click();
    // The player can be slow to notice that the song is at its start, and then only rewinds: ask once more.
    if (dir < 0) window.setTimeout(() => song?.key === from && !adPlaying() && v.currentTime < 3 && btn.click(), 900);
    // Nothing to step to (the first song of the queue): the player starts this one again, so treat it as a restart.
    window.setTimeout(() => {
      if (isOpen && state.running && !paused && song?.key === from && Number.isNaN(portalAt) && !Number.isNaN(t)) openPortal(t, song);
    }, dir < 0 ? 2200 : 1200);
  }

  /** From the pause menu: play this song from the start. A portal marks the spot where it begins again. */
  async function restartSong() {
    const v = engine.video;
    if (!v) return;
    v.currentTime = 0;
    listen.reset();
    await setPaused(false);
    if (engine.ctx && state.running && !paused) openPortal(engine.ctx.currentTime, song);
  }

  async function setPaused(on: boolean) {
    if (!isOpen || !state.running || on === paused) return;
    paused = on;
    state.paused = on;
    if (on) {
      hideResult();
      songSel = 1;
      selectPause(0);
      showMenu(pauseMenu);
      fillTrack(pauseTrack, song);
    } else {
      pauseMenu.hidden = true;
    }
    const v = engine.video;
    if (on) {
      if (v && !v.paused) v.pause();
      await engine.ctx!.suspend().catch(() => {});
    } else {
      await engine.ctx!.resume().catch(() => {});
      if (v && v.paused && !v.ended) v.play().catch(() => {});
    }
  }

  // The player itself (its button, media keys) pauses and plays too. 'pause' doesn't bubble: listen in capture.
  document.addEventListener(
    'pause',
    (e) => {
      if (!isOpen || e.target !== engine.video) return;
      clearTimeout(pauseTimer);
      // Short pauses happen while YouTube Music switches songs: ignore those, and a finished song.
      pauseTimer = window.setTimeout(() => {
        const v = engine.video;
        if (v && v.paused && !v.ended) setPaused(true);
      }, 300);
    },
    true
  );
  document.addEventListener(
    'play',
    (e) => {
      if (e.target !== engine.video) return;
      clearTimeout(pauseTimer);
      if (paused) setPaused(false);
    },
    true
  );

  // ---- results ------------------------------------------------------------------------

  let resultTimer = 0;

  function gradeOf(acc: number): [string, string] {
    if (acc >= 95) return ['S', 'var(--l2)'];
    if (acc >= 85) return ['A', 'var(--l1)'];
    if (acc >= 70) return ['B', 'var(--l0)'];
    if (acc >= 50) return ['C', 'var(--text)'];
    return ['D', 'var(--muted)'];
  }

  function showResult(s: Song, isBest: boolean) {
    const acc = state.total ? Math.round((state.hits / state.total) * 100) : 100;
    const [letter, color] = gradeOf(acc);
    const stat = (v: string, label: string) => el('div', {}, el('b', { text: v }), el('span', { text: label }));
    const grade = el('div', { class: 'grade', text: letter });
    grade.style.color = color;
    result.replaceChildren(
      grade,
      el(
        'div',
        {},
        el('div', { class: 't' }, s.title, ...(isBest ? [el('span', { class: 'newbest', text: 'New best' })] : [])),
        el('div', { class: 'a', text: s.artist || '' }),
        el('div', { class: 'stats' }, stat(state.score.toLocaleString(), 'Score'), stat(`${acc}%`, 'Accuracy'), stat(String(state.maxCombo), 'Longest combo'))
      )
    );
    result.hidden = true;
    void result.offsetWidth; // restart the entrance
    result.hidden = false;
    clearTimeout(resultTimer);
    resultTimer = window.setTimeout(hideResult, 7000);
  }

  function hideResult() {
    clearTimeout(resultTimer);
    result.hidden = true;
  }

  // ---- songs and best scores ----------------------------------------------------

  function readSong(): Song | null {
    let name = '';
    let artist = '';
    let artUrl = '';
    const md = navigator.mediaSession?.metadata;
    if (md && md.title) {
      name = md.title;
      artist = md.artist || '';
      if (md.artwork && md.artwork.length) artUrl = md.artwork[md.artwork.length - 1].src;
    } else {
      const bar = document.querySelector('ytmusic-player-bar');
      name = bar?.querySelector('.title')?.textContent?.trim() || '';
      artist = bar?.querySelector('.byline')?.textContent?.split('•')[0]?.trim() || '';
      artUrl = (bar?.querySelector('img') as HTMLImageElement | null)?.src || '';
    }
    return name ? { key: `${name}|${artist}`, title: name, artist, art: artUrl } : null;
  }

  /** YouTube Music shows an ad as if it were a song, with its own name and cover; only the player says it is one. */
  const adPlaying = () => !!document.querySelector('#movie_player.ad-showing');

  /** Saves the score if it beats the best for this song. Returns true when it did. */
  function recordBest(s: Song | null) {
    // A score the game made by itself is nobody's best.
    if (watch || !s || !state.score) return false;
    const isBest = state.score > (bests[s.key] || 0);
    if (isBest) {
      bests[s.key] = state.score;
      save({ bests });
    }
    return isBest;
  }

  /** Counts how much of the current song was played in this run. */
  const listen = new Listen();

  /** A song played through to the end goes to the history, with the score it ended on. */
  async function logFinished(s: Song | null | undefined) {
    if (watch || !s?.full || s.logged) return;
    s.logged = true;
    const acc = state.total ? Math.round((state.hits / state.total) * 100) : 100;
    const entry: Finished = { title: s.title, artist: s.artist, art: s.art, mode: settings.mode, score: state.score, acc, combo: state.maxCombo, at: Date.now() };
    // Another tab may have added songs meanwhile.
    history = [entry, ...((await load()).history || [])].slice(0, HISTORY_MAX);
    save({ history });
    if (!panel.hidden && tab === 'history') renderPanel();
  }

  // ---- portals between songs ---------------------------------------------------------
  // Sound detected now is heard LOOKAHEAD seconds later, so a new song is known that long before
  // it is heard: time enough to put a portal on the road exactly where it starts.

  /** The song being heard (the player may already be on the next one). */
  let heard: Song | null = null;
  /** Road time when the ship reaches the portal, and when the camera does; NaN = no portal ahead. */
  let portalAt = NaN;
  let flashAt = NaN;
  /** The song that ends at the portal; undefined at the start of a run. */
  let portalPrev: Song | null | undefined;

  function openPortal(t: number, prev: Song | null | undefined) {
    if (!world) return;
    // Skipping through songs: keep the first one that was really played for the results.
    if (Number.isNaN(portalAt) || prev === undefined) portalPrev = prev;
    portalAt = t;
    flashAt = NaN;
    rating = settings.rate && !watch && portalPrev?.id ? portalPrev : null;
    world.openPortal(t, song ? { title: song.title, artist: song.artist, art: song.art } : null, currentTheme(), !!rating);
    if (!rating) return;
    // The end of the song is for the rating: no gems to chase, and the ship starts from the middle lane,
    // so being in an outer lane at the portal is always a choice.
    state.clearRoad(Math.max(state.now + 0.35, t - RATE_T), t);
    state.center();
    pad.letGo = true;
  }

  /** The song the player can rate at the portal ahead; null = nothing to rate. */
  let rating: Song | null = null;

  /** The ship is at the portal: the lane it is in is the rating. */
  function giveRating() {
    const s = rating;
    rating = null;
    const side = state.side();
    if (!s?.id || !side || !world) return;
    const like = side < 0;
    world.onRate(side);
    rumble('milestone');
    const at = world.shipScreen();
    popup(like ? 'Liked' : 'Disliked', at.x, at.y - at.ppl * 0.8, RATE_COLORS[like ? 0 : 1]);
    rateVideo(s.id, like ? 'like' : 'dislike').then((r) => {
      if (r === 'ok') toast(`${like ? 'Liked' : 'Disliked'}: ${s.title}`, 3000);
      else if (r === 'signin') toast('Sign in to YouTube Music to rate songs', 4000);
      else toast(`Couldn't save the ${like ? 'like' : 'dislike'} for ${s.title}`, 4000);
    });
  }

  /** The ship flies through the portal: the old song's score is settled. A moment later the camera follows and the world changes. */
  function passPortal(now: number) {
    if (now >= portalAt) {
      giveRating();
      flashAt = portalAt + CAM_BACK / state.cfg.speed + 0.08;
      portalAt = NaN;
      if (portalPrev !== undefined) {
        logFinished(portalPrev);
        const isBest = recordBest(portalPrev);
        if (portalPrev && state.total >= 10 && !watch) showResult(portalPrev, isBest);
        state.resetScore();
      }
      heard = song;
    }
    if (now >= flashAt) {
      flashAt = NaN;
      applyWorld();
      const t = currentTheme();
      flashEl.style.background = `radial-gradient(circle at 50% 46%, #fff 0, ${t.sky.glow} 40%, ${t.sky.hor} 70%, ${t.sky.mid} 100%)`;
      flashEl.hidden = true;
      void flashEl.offsetWidth; // restart the fade
      flashEl.hidden = false;
      clearTimeout(flashTimer);
      flashTimer = window.setTimeout(() => (flashEl.hidden = true), 900);
    }
  }
  let flashTimer = 0;

  function switchSong(prev: Song | null, ago: number) {
    const ctx = engine.ctx;
    if (isOpen && state.running && ctx && !paused) {
      openPortal(ctx.currentTime - ago, prev);
      renderSong();
      return;
    }
    if (state.running) {
      // Not `prev`: with a portal still ahead, the player is already a song further than the score.
      recordBest(heard);
      state.resetScore();
    }
    heard = song;
    applyWorld();
    renderSong();
  }

  /**
   * Learns the video id of the current song. The name and the player don't switch at the same instant, so an
   * id counts only after it has stood beside the same name for a while; it must never land on the wrong song.
   */
  let seenId = '';
  let seenFor = 0;
  function learnId(s: Song) {
    if (s.id) return;
    const id = currentVideoId();
    seenFor = id && id === seenId ? seenFor + 1 : 0;
    seenId = id;
    if (seenFor >= 6) s.id = id;
  }

  let sameFor = 0;
  let endedFor = 0;
  /** How far the song got, and what a new name can't tell: that the song plays again, or that it was the last one. */
  function followSong(ad: boolean) {
    const v = engine.video;
    if (!v || !song || !isOpen || !state.running) return;
    if (ad || paused) return listen.hold();
    listen.step(v.currentTime, v.duration, v.playbackRate, performance.now() / 1000);
    // Back at the start under the same name. The next song may still be loading, so the player has to agree for a while.
    sameFor = listen.again ? sameFor + 1 : 0;
    if (sameFor >= (song.id && currentVideoId() === song.id ? 3 : 8)) {
      const prev = song;
      prev.full = true;
      song = { ...prev, full: false, logged: false };
      listen.reset();
      switchSong(prev, sameFor * 0.25);
      sameFor = 0;
    }
    // The end of the queue: no portal comes. The last seconds are still to be heard.
    endedFor = v.ended && listen.done ? endedFor + 1 : 0;
    if (endedFor === 14) {
      song.full = true;
      logFinished(song);
    }
  }

  let tick = 0;
  let inAd = false;
  /** A new name counts when it is seen twice in a row, so that the moment an ad begins or ends can't slip through. */
  let newKey: string | null = null;
  /** The ad's name stays for a moment after an ad that was skipped with Next: it is not a song then either. */
  let adKey = '';
  let adUntil = 0;
  setInterval(() => {
    const ad = adPlaying();
    if (ad && !inAd && isOpen && state.running) toast('Ad break: the gems come back with the music', 4000);
    const adTurn = ad !== inAd;
    inAd = ad;
    if (adTurn && isOpen && !song) renderSong();
    const shown = readSong();
    if (ad) {
      adKey = shown?.key || '';
      adUntil = performance.now() + 5000;
    }
    const s = ad || (shown?.key === adKey && performance.now() < adUntil) ? song : shown;
    const key = s ? s.key : '';
    if (key === (song ? song.key : '')) {
      newKey = null;
      if (s && song && s.art !== song.art) {
        song.art = s.art;
        renderSong();
      }
      if (song && isOpen) learnId(song);
    } else if (key !== newKey) {
      newKey = key;
    } else {
      const prev = song;
      if (prev) prev.full = listen.done;
      listen.reset();
      song = s;
      newKey = null;
      seenFor = 0;
      seenId = '';
      // Seen one check ago (they run four times a second), and it happened a little before that.
      switchSong(prev, 0.37);
    }
    followSong(ad);
    tellApp();
    const text = isPhone && song ? 'Play in YouSurf' : 'YouSurf';
    if (launchText.textContent !== text) launchText.textContent = text;
    launch.classList.toggle('ready', isPhone && !!song);
    // On the phone's player page the buttons are where the launcher would be: it goes above the cover.
    if (isPhone && !isOpen) {
      // The controls keep their place under the other pages too, so ask what is really on top there.
      const controls = document.querySelector('ytmusic-player-controls');
      const r = controls?.getBoundingClientRect();
      const top = r?.height ? document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2).find((n) => n !== host) : null;
      launch.classList.toggle('up', !!top && !!controls?.contains(top));
    }
    if (++tick % 4 === 0 && isOpen && state.running && engine.ctx?.state === 'running' && gate.hidden) {
      try {
        engine.attach(); // YouTube Music might swap the <video> element
      } catch {
        // No video right now: try again next second.
      }
    }
  }, 250);

  /** Android: the song for the system's player. Sent on a change, or when the time is not where it should be by now. */
  let told = '';
  let toldPos = 0;
  let toldAt = 0;
  function tellApp() {
    const v = engine.video || document.querySelector('video');
    if (!app?.media || !v || !song) return;
    const m: Media = { title: song.title, artist: song.artist, art: song.art, playing: !v.paused, position: 0, duration: Math.round(v.duration) || 0 };
    const key = JSON.stringify(m);
    const now = performance.now() / 1000;
    const expected = toldPos + (m.playing ? (now - toldAt) * v.playbackRate : 0);
    if (key === told && Math.abs(v.currentTime - expected) < 2) return;
    told = key;
    toldPos = m.position = v.currentTime;
    toldAt = now;
    app.media(JSON.stringify(m));
  }

  // ---- input ----------------------------------------------------------------------

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || !world || watch || !settings.mouse || !state.running || state.paused) return;
    const r = canvas.getBoundingClientRect();
    const sh = world.shipScreen();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    state.pointer(e.clientX, e.clientY, (x - sh.lane0) / sh.ppl, y < sh.y - sh.ppl * 0.6);
  });

  // Touch, tapping: the screen is a grid. The third under the finger is the lane, the upper row is the same lane
  // in the air, so a jump and a turn are one touch. Sliding the finger goes to the next field as well.
  // Touch, dragging: the ship moves with the finger, and flies while the finger is held higher than it landed.
  const SLIDE = 30;
  /** `y`: the turning point, the lowest place on the road and the highest one in the air. */
  let finger: { id: number; x: number; y: number; flying: boolean; cell: string; at: number } | null = null;
  /** Dragging: a second finger holds the ship up. */
  let second = -1;
  const place = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    return { lane: Math.max(0, Math.min(2, Math.floor(((e.clientX - r.left) / r.width) * 3))), up: state.opts.air && r.bottom - e.clientY > markRow(r.height), w: r.width };
  };
  const light = () => marks.light(finger ? (settings.touch === 'drag' ? 'drag' : finger.cell) : '', finger?.x, finger?.y);
  const letGo = () => {
    if (finger?.flying) state.fly(false);
    finger = null;
    light();
  };
  const air = (on: boolean) => {
    if (!finger || finger.flying === on) return;
    finger.flying = on;
    state.fly(on);
    if (!on) state.land();
  };
  /** A lane is this many pixels of dragging: within the reach of a thumb on any screen. */
  const lanePx = (w: number) => Math.max(56, Math.min(96, w * 0.19));
  /** The lanes pull a little, so that the ship doesn't hang between two of them. */
  const settle = (x: number) => x - Math.sin(x * Math.PI * 2) * 0.09;

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || watch || !state.running || state.paused) return;
    const drag = settings.touch === 'drag';
    if (drag && finger) {
      second = e.pointerId;
      state.fly(false);
      state.fly(true);
      return;
    }
    const { lane, up } = place(e);
    // Tapping: the newest finger steers, so two thumbs can take turns.
    if (!up || drag) letGo();
    finger = { id: e.pointerId, x: e.clientX, y: e.clientY, flying: false, cell: `${up ? 'u' : 'd'}${lane}`, at: state.targetX };
    if (!drag) {
      state.lane(lane);
      state.fly(false);
      if (up) air(true);
      else state.land();
    }
    light();
    // Last: a finger that is already gone can't be captured, and that must not cost the tap.
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!finger || e.pointerId !== finger.id || !state.running || state.paused) return;
    const { lane, w } = place(e);
    if (settings.touch === 'drag') {
      // Past the outer lanes the finger pulls nothing, so the way back starts at once.
      finger.at = Math.max(-1, Math.min(1, finger.at + (e.clientX - finger.x) / lanePx(w)));
      state.drag(settle(finger.at));
    } else if (lane !== Number(finger.cell[1])) state.lane(lane);
    finger.x = e.clientX;
    finger.y = finger.flying ? Math.min(finger.y, e.clientY) : Math.max(finger.y, e.clientY);
    if (state.opts.air && Math.abs(finger.y - e.clientY) > SLIDE) {
      finger.y = e.clientY;
      air(!finger.flying);
    }
    finger.cell = `${finger.flying ? 'u' : 'd'}${lane}`;
    light();
  });
  for (const type of ['pointerup', 'pointercancel'] as const)
    canvas.addEventListener(type, (e) => {
      if (e.pointerId === second) {
        second = -1;
        if (!finger?.flying) state.fly(false);
      } else if (e.pointerId === finger?.id) {
        letGo();
        if (settings.touch === 'drag' && state.running) state.analog(null);
      }
    });

  /** A button or a link of ours has keyboard focus: Enter and Space belong to it, not to the game. */
  function onOwnButton(e: KeyboardEvent) {
    const target = e.composedPath()[0] as HTMLElement | undefined;
    return !!target && (target.tagName === 'BUTTON' || target.tagName === 'A') && root.contains(target) && (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space');
  }

  window.addEventListener(
    'keydown',
    (e) => {
      if (!isOpen) return;
      // e.code, so it works on any keyboard layout.
      const k = e.code;
      // Changing a key in the settings: this press is the new key.
      if (capture && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const c = capture;
        if (k === 'Escape') {
          capture = null;
          renderPanel();
        } else if (k === 'Backspace' || k === 'Delete') setBind(c.action, c.slot, null);
        else if (RESERVED[k]) toast(RESERVED[k], 2000);
        else setBind(c.action, c.slot, k);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!isPhone) lastDevice = 'keys';
      // Let a focused slider in the settings use its own arrow keys.
      const target = e.composedPath()[0] as HTMLElement | undefined;
      if (target && target.tagName === 'INPUT' && k.startsWith('Arrow')) return;
      if (onOwnButton(e)) {
        e.stopImmediatePropagation(); // keep it away from the player's own shortcuts
        return;
      }
      const enter = k === 'Enter' || k === 'NumpadEnter' || k === 'Space';
      const upKey = k === 'ArrowUp' || k === 'KeyW';
      const downKey = k === 'ArrowDown' || k === 'KeyS';
      const leftKey = k === 'ArrowLeft' || k === 'KeyA';
      const rightKey = k === 'ArrowRight' || k === 'KeyD';
      const act = actionOf(k);
      let handled = true;
      if (k === 'Escape') {
        if (!panel.hidden) togglePanel(false);
        else if (paused) setPaused(false);
        else closeGame();
      } else if (k === 'KeyO') togglePanel();
      else if (k === 'KeyF') toggleFull();
      else if (!panel.hidden) {
        if (upKey) panelNav(-1);
        else if (downKey) panelNav(1);
        else if (leftKey) panelMove(-1);
        else if (rightKey) panelMove(1);
        else if (enter) panelPress();
        else handled = false;
      } else if (!title.hidden) {
        if (enter) titleEnter();
        else if (k === 'KeyV') startRun(true);
        else if (upKey) selectTitle(titleSel - 1);
        else if (downKey) selectTitle(titleSel + 1);
        else if (leftKey) TITLE_ROWS[titleSel].move?.(-1);
        else if (rightKey) TITLE_ROWS[titleSel].move?.(1);
        else handled = false;
      } else if (!state.running) {
        if (enter && !gate.hidden) gateBtn.click();
        else handled = false;
      } else if (paused) {
        if (act === 'pause') setPaused(false);
        else if (upKey) selectPause(pauseSel - 1);
        else if (downKey) selectPause(pauseSel + 1);
        else if (leftKey) pauseMove(-1);
        else if (rightKey) pauseMove(1);
        else if (enter) pauseEnter();
        else handled = false;
      } else if (act === 'pause') setPaused(true);
      else if (act === 'left' || act === 'right') state.move(act === 'left' ? -1 : 1);
      else if (act === 'lane1' || act === 'lane2' || act === 'lane3') state.lane(Number(act.slice(-1)) - 1);
      else if (act === 'jump') !e.repeat && state.up(true);
      else if (act === 'land') state.land();
      else if (k === 'BracketLeft') nudgeOffset(-0.01);
      else if (k === 'BracketRight') nudgeOffset(0.01);
      else handled = false;
      if (handled) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true
  );

  window.addEventListener(
    'keyup',
    (e) => {
      if (!isOpen) return;
      if (onOwnButton(e)) {
        e.stopImmediatePropagation();
        return;
      }
      const k = e.code;
      if (state.running && actionOf(k) === 'jump') {
        state.up(false);
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true
  );

  // A key held while the window loses focus never gets its keyup: let go of the jump so the ship doesn't stay up.
  window.addEventListener('blur', () => {
    if (isOpen && state.running) state.up(false);
  });

  window.addEventListener('resize', () => isOpen && fitToPlayerBar());

  try {
    ext?.runtime?.onMessage?.addListener((m: { type?: string }, _sender: unknown, sendResponse: (r: unknown) => void) => {
      if (m && m.type === 'ys-toggle') {
        toggle();
        sendResponse({ ok: true });
      }
    });
  } catch {
    // Not running as an extension (dev build).
  }

  // The apps: the phone's Back button leads out step by step, and leaving the app pauses the game.
  window.__ysBack = () => {
    if (!isOpen) return false;
    if (!panel.hidden) togglePanel(false);
    else if (!state.running) phone?.back() || closeGame();
    else if (paused) toTitle();
    else setPaused(true);
    return true;
  };
  let away = false;
  window.__ysShow = () => (away = false);
  // The system's player buttons, also from the lock screen and headphones.
  window.__ysMedia = (what, at) => {
    const v = engine.video || document.querySelector('video');
    if (!v) return;
    // Nobody sees the game now: it ends, and the song goes on as plain music.
    if (away && isOpen && state.running && what !== 'pause') toTitle();
    if (what === 'next' || what === 'prev') {
      skipSong(what === 'next' ? 1 : -1).then(() => {
        if (v.paused) v.play().catch(() => {});
      });
    } else if (what === 'seek') {
      if (!adPlaying()) v.currentTime = at;
    } else if (isOpen && state.running) setPaused(what === 'pause');
    else if (what === 'pause') v.pause();
    else v.play().catch(() => {});
  };
  window.__ysHide = () => {
    away = true;
    if (isOpen && state.running && !paused) setPaused(true);
  };

  return { open: openGame, close: closeGame };
}

export type { Note };
