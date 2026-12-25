/*
 * The phone's own screens. The home screen is the world itself with the ship in it: swiping the picture
 * changes the ship, and a deck under the thumb holds the song, the difficulty and Start. World and Ship open
 * in the deck, so the scene above shows every choice at once. The settings and the history are pages.
 *
 * The buttons for the values are the desktop menu's own (see overlay.ts), only laid out anew here.
 */
type El = <K extends keyof HTMLElementTagNameMap>(tag: K, props?: Record<string, string | number | boolean | EventListener>, ...kids: (Node | string)[]) => HTMLElementTagNameMap[K];

/** A coarse pointer is a finger. */
export const isPhone = matchMedia('(pointer: coarse)').matches;

export type Deck = 'home' | 'world' | 'ship';

export interface PhoneParts {
  el: El;
  icon: (name: 'back' | 'fwd' | 'history' | 'settings' | 'close' | 'prev' | 'next' | 'check') => Node;
  mark: () => HTMLElement;
  track: HTMLElement;
  modes: HTMLButtonElement[];
  worlds: HTMLButtonElement[];
  hulls: HTMLButtonElement[];
  paints: HTMLButtonElement[];
  glows: HTMLButtonElement[];
  tip: HTMLElement;
  start(): void;
  watch(): void;
  close(): void;
  settings(): void;
  history(): void;
  skip(dir: number): void;
  ship(dir: number): void;
  /** Another part of the deck is shown: the camera goes along. */
  deck(d: Deck): void;
}

export interface PhoneState {
  hasSong: boolean;
  mode: string;
  world: string;
  worldHint: string;
  ship: string;
  shipHint: string;
}

export function phoneTitle(p: PhoneParts) {
  const { el } = p;
  const round = (name: Parameters<PhoneParts['icon']>[0], label: string, fn: () => void) => el('button', { class: 'round', 'aria-label': label, onclick: fn }, p.icon(name));

  const shipName = el('b');
  const stage = el('div', { class: 'stage' }, el('div', { class: 'shipbar' }, round('back', 'Previous ship', () => p.ship(-1)), shipName, round('fwd', 'Next ship', () => p.ship(1))));
  let from: { x: number; y: number } | null = null;
  stage.addEventListener('pointerdown', (e) => (from = { x: e.clientX, y: e.clientY }));
  stage.addEventListener('pointerup', (e) => {
    if (!from) return;
    const dx = e.clientX - from.x;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(e.clientY - from.y) * 1.5) p.ship(dx < 0 ? 1 : -1);
    from = null;
  });
  stage.addEventListener('pointercancel', () => (from = null));

  const go = el('button', { class: 'pgo' });
  const watch = el('button', { class: 'pwatch', text: 'Watch', onclick: () => p.watch() });
  const modeHint = el('p', { class: 'phint' });
  const worldNow = el('span');
  const shipNow = el('span');
  const skips = el('div', { class: 'skips' }, round('prev', 'Previous song', () => p.skip(-1)), round('next', 'Next song', () => p.skip(1)));
  const home = el(
    'div',
    { class: 'part' },
    el('div', { class: 'psong' }, p.track, skips),
    el('div', { class: 'pmodes', role: 'group', 'aria-label': 'Difficulty' }, ...p.modes),
    modeHint,
    el('div', { class: 'pstart' }, go, watch),
    el('div', { class: 'pmore' }, el('button', { onclick: () => show('world') }, el('b', { text: 'World' }), worldNow), el('button', { onclick: () => show('ship') }, el('b', { text: 'Ship' }), shipNow))
  );

  const head = (text: string) => el('div', { class: 'phead' }, el('h2', { text }), round('check', 'Done', () => show('home')));
  const worldHint = el('p', { class: 'phint' });
  const world = el(
    'div',
    { class: 'part', hidden: '' },
    head('World'),
    el('div', { class: 'pworlds' }, ...p.worlds.map((b) => el('label', {}, b, el('span', { text: b.getAttribute('aria-label') || '' })))),
    worldHint
  );
  const shipHint = el('p', { class: 'phint' });
  const ship = el(
    'div',
    { class: 'part', hidden: '' },
    head('Ship'),
    el('div', { class: 'phulls' }, ...p.hulls),
    shipHint,
    el('div', { class: 'pdots' }, el('span', { text: 'Paint' }), ...p.paints),
    el('div', { class: 'pdots' }, el('span', { text: 'Lights' }), ...p.glows)
  );

  const parts: Record<Deck, HTMLElement> = { home, world, ship };
  let now: Deck = 'home';
  function show(d: Deck) {
    if (d === now) return;
    now = d;
    for (const [k, part] of Object.entries(parts)) part.hidden = k !== d;
    root.dataset.deck = d;
    p.deck(d);
  }

  const root = el(
    'div',
    { class: 'phome', hidden: '', 'data-deck': 'home' },
    el('div', { class: 'ptop' }, p.mark(), p.tip, round('history', 'History', p.history), round('settings', 'Settings', p.settings), round('close', 'Back to YouTube Music', p.close)),
    stage,
    el('div', { class: 'deck' }, home, world, ship)
  );

  return {
    root,
    show,
    /** Back: closes an open part. False when the home part is already there. */
    back() {
      if (now === 'home') return false;
      show('home');
      return true;
    },
    sync(s: PhoneState) {
      go.textContent = s.hasSong ? 'Start' : 'Choose a song';
      go.onclick = () => (s.hasSong ? p.start() : p.close());
      watch.hidden = skips.hidden = !s.hasSong;
      modeHint.textContent = s.mode;
      worldNow.textContent = s.world;
      worldHint.textContent = s.worldHint;
      shipName.textContent = shipNow.textContent = s.ship;
      shipHint.textContent = s.shipHint;
    },
  };
}

/** Tapping: how high the lower row reaches from the bottom of the screen. Both rows are within reach of a thumb. */
export const markRow = (height: number) => Math.round(Math.max(130, Math.min(180, height * 0.36)));

/** Faint marks where the fingers go, in the colors of the lanes. */
export function touchMarks() {
  const node = (tag: string, cls = '', ...kids: (Node | string)[]) => {
    const n = document.createElement(tag);
    n.className = cls;
    n.append(...kids);
    return n;
  };
  const cells = new Map<string, HTMLElement>();
  const cell = (id: string, tip: string) => {
    const c = node('div', id[0] === 'u' ? 'cell up' : 'cell', node('i'), node('span', '', tip));
    c.style.setProperty('--c', `var(--l${id[1]})`);
    cells.set(id, c);
    return c;
  };
  const thumb = node('div', 'thumb');
  const root = node('div', 'marks');
  root.hidden = true;
  const size = () => root.style.setProperty('--row', `${markRow(innerHeight)}px`);
  addEventListener('resize', size);
  size();
  return {
    root,
    set(mode: 'tap' | 'drag', air: boolean) {
      cells.clear();
      root.classList.toggle('drag', mode === 'drag');
      if (mode === 'drag') {
        root.replaceChildren(node('div', 'slide', node('span', '', air ? 'Hold and drag. Higher: fly' : 'Hold and drag'), node('div', '', node('i'), node('i'), node('i'))), thumb);
        thumb.hidden = true;
      } else
        root.replaceChildren(
          ...(air ? [cell('u0', ''), cell('u1', 'Tap: jump. Hold: fly'), cell('u2', '')] : []),
          cell('d0', ''),
          cell('d1', 'Tap: on the road'),
          cell('d2', '')
        );
    },
    /** Lights the field under the finger, or puts the ring under a dragging one. */
    light(id: string, x = 0, y = 0) {
      for (const [k, c] of cells) c.classList.toggle('on', k === id);
      thumb.hidden = id !== 'drag';
      if (id === 'drag') thumb.style.transform = `translate(${x}px, ${y}px)`;
    },
  };
}

export const PHONE_CSS = `
/* ---- Phone ---- */
.phone { --pad: 20px; --top: max(26px, env(safe-area-inset-top)); --deck: #0a1024; font-size: 16px; }
.phone button { touch-action: manipulation; }
.round { display: grid; place-items: center; width: 48px; height: 48px; flex: none; border-radius: 50%; color: var(--text); }
.round:active { background: rgba(255,255,255,.2); }
.round svg { width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }

.ptop .tip { margin-right: 6px; background: rgba(10,16,36,.5); }
.phone .tip.pill { min-height: 44px; padding: 0 16px 0 13px; border-radius: 22px; font-size: 14.5px; }
.phone .ptip { padding: 10px var(--pad) max(12px, env(safe-area-inset-bottom)); font-size: 14px; }

/* On YouTube Music's page: with a song on, it says what it does. */
.phone .launch { left: 50%; right: auto; bottom: 88px; height: 52px; padding: 0 22px 0 18px; border-radius: 26px; transform: translateX(-50%); font-size: 16px; letter-spacing: -.02em; white-space: nowrap; }
.phone .launch:hover { transform: translateX(-50%); }
.phone .launch.ready { height: 60px; padding: 0 28px 0 24px; border: 0; border-radius: 30px; background: var(--text); color: var(--ink); font-size: 19px; font-weight: 800; }
.phone .launch .mark { font-size: 24px; }
.phone .launch.up { top: 62px; bottom: auto; height: 54px; }

.phome { position: absolute; inset: 0; z-index: 3; display: flex; flex-direction: column; }
.phome.in { animation: fade .4s ease both; }
.ptop { display: flex; align-items: center; padding: var(--top) 10px 0 var(--pad); filter: drop-shadow(0 1px 6px rgba(6,10,28,.6)); }
.ptop .mark { margin-right: auto; font-size: 30px; }
.stage { flex: 1; min-height: 0; display: flex; align-items: flex-end; touch-action: none; }
.shipbar { display: flex; align-items: center; justify-content: space-between; width: 100%; padding: 0 6px 26px; text-shadow: 0 1px 10px rgba(6,10,28,.8); }
.shipbar b { font: 700 17px/1 var(--display); letter-spacing: -.02em; }
.phome:not([data-deck=home]) .shipbar { visibility: hidden; }

/* The deck: its upper edge runs at the angle of the mark, with the three lanes along it. */
.deck { position: relative; padding: 14px var(--pad) max(22px, env(safe-area-inset-bottom)); }
.deck::before { content: ''; position: absolute; z-index: -1; left: 0; right: 0; top: 0; bottom: -40px; transform: skewY(-3deg); transform-origin: 100% 0;
  background: linear-gradient(180deg, var(--l0) 0 4px, var(--l1) 4px 8px, var(--l2) 8px 12px, var(--deck) 12px); }
.deck { z-index: 0; }
.part { display: flex; flex-direction: column; gap: 14px; padding-top: 24px; }
.psong { display: flex; align-items: center; gap: 4px; }
.psong .track { flex: 1; min-width: 0; gap: 14px; }
.phone .track img, .phone .track .noart { width: 64px; height: 64px; border-radius: 8px; box-shadow: none; }
.phone .track .t { font-size: 18px; line-height: 1.2; }
.phone .track .a { font-size: 15px; margin-top: 3px; }
.skips { display: flex; margin-right: -12px; }
.pmodes { display: grid; grid-template-columns: repeat(4, 1fr); margin: 0 -6px; }
.pmodes button { position: relative; height: 48px; font: 600 15px/1 var(--display); letter-spacing: -.02em; color: var(--dim); }
.pmodes button.on { color: var(--text); }
.pmodes button.on::after { content: ''; position: absolute; left: 14%; right: 14%; bottom: 5px; height: 4px; background: var(--l1); transform: skewX(-18deg); }
.phint { margin: -8px 0 0; min-height: 40px; color: var(--muted); font-size: 14px; line-height: 1.4; }
.pstart { display: flex; gap: 10px; }
.pgo { flex: 1; height: 64px; border-radius: 14px; background: var(--text); color: var(--ink); font: 800 22px/1 var(--display); letter-spacing: -.03em; }
.pgo:active { background: var(--l1); }
.pwatch { padding: 0 20px; border-radius: 14px; background: rgba(255,255,255,.13); font: 600 16px/1 var(--display); letter-spacing: -.02em; }
.pmore { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.pmore button { min-width: 0; min-height: 48px; text-align: left; line-height: 1.3; }
.pmore b { display: block; font-size: 15px; }
.pmore span { display: block; color: var(--muted); font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.phead { display: flex; align-items: center; justify-content: space-between; margin-right: -10px; }
.phead h2 { margin: 0; font: 800 26px/1 var(--display); letter-spacing: -.03em; }
.phead .round { background: var(--text); color: var(--ink); }
.pworlds { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px 12px; padding: 4px; }
.pworlds label { display: block; min-width: 0; font-size: 13px; line-height: 1.25; color: var(--muted); }
.phone .world { display: block; width: 100%; height: 68px; margin-bottom: 7px; border-radius: 10px; }
.phone .world i { width: 44px; height: 24px; }
.part > .phint { margin-top: 0; }
.phulls { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.phone .hull { display: grid; place-items: center; width: auto; height: 64px; }
.phone .hull canvas { width: 74px; height: 53px; }
.pdots { display: flex; align-items: center; justify-content: space-between; }
.pdots span { width: 58px; color: var(--muted); font-size: 15px; }
.phone .dot { width: 32px; height: 32px; margin: 4px; }

/* Pause: everything within reach of the thumb. */
.phone .menu { align-items: flex-end; padding: 0; perspective: none; background: linear-gradient(0deg, var(--deck) 0, rgba(10,16,36,.94) 50%, rgba(10,16,36,.35)); }
.phone .console { zoom: 1; width: 100%; gap: 22px; padding: 0 var(--pad) max(24px, env(safe-area-inset-bottom)); transform: none; animation: none !important; }
.phone .heading { font-size: 40px; }
.phone .rows { margin: 0; gap: 0; }
.phone .rowbtn { min-height: 54px; padding: 0; color: var(--text); background: none !important; }
.phone .rowbtn b { font-size: 17px; }
.phone .rowbtn:first-child { justify-content: center; height: 64px; margin-bottom: 12px; border-radius: 14px; background: var(--text) !important; color: var(--ink); }
.phone .rowbtn:first-child b { font-size: 22px; font-weight: 800; }
.phone .transport { gap: 10px; padding: 0 0 14px; }
.phone .transport button { height: 64px; flex-direction: column; gap: 6px; padding: 0; background: rgba(255,255,255,.12); color: var(--text); }
.phone .transport button:active { background: rgba(255,255,255,.26); }
.phone .transport svg { width: 20px; height: 20px; }

/* Settings and history are pages. */
.phone .panel { inset: 0; width: auto; border-radius: 0; background: var(--deck); box-shadow: none; font-size: 16px; }
.phone .panel > header { align-items: center; gap: 4px; padding: var(--top) var(--pad) 6px 8px; }
.phone .panel h2 { font-size: 24px; }
.phone .tabs { gap: 0; padding: 0 10px; overflow-x: auto; scrollbar-width: none; flex: none; }
.phone .tabs button { flex: none; min-height: 48px; padding: 0 12px; font-size: 15px; }
.phone .pbody { padding: 0 var(--pad) 40px; overscroll-behavior: contain; }
.phone .sect { margin: 0; padding: 30px 0 6px; font: 800 20px/1 var(--display); letter-spacing: -.03em; }
.phone .row { padding: 15px 0; min-height: 60px; }
.phone .row.stack { gap: 12px; }
.phone .lbl small { font-size: 14px; line-height: 1.4; margin-top: 3px; }
.phone .seg { padding: 4px; border-radius: 12px; }
.phone .row .seg button { min-height: 44px; font-size: 14.5px; border-radius: 9px; }
.phone .row .seg.many { display: grid; grid-template-columns: repeat(3, 1fr); }
.phone .switch { width: 56px; height: 34px; border-radius: 17px; }
.phone .switch::after { width: 26px; height: 26px; top: 4px; left: 4px; }
.phone .switch.on::after { transform: translateX(22px); }
.phone .range input { height: 44px; }
.phone .links a { padding: 14px; font-size: 15px; }
.phone .reset-keys { min-height: 48px; font-size: 15px; }
.phone .hist img, .phone .hist .noart { width: 52px; height: 52px; }
.phone .hs small { font-size: 13px; }

.phone .now { top: calc(var(--top) + 2px); left: max(var(--pad), env(safe-area-inset-left)); }
/* With a gamepad: a frame around what its buttons act on. */
.padded .phome[data-row=start] .pgo, .padded .phome[data-row=watch] .pwatch, .padded .phome[data-row='1'] .pmodes, .padded .phome[data-row='2'] .pworlds,
.padded .phome[data-row='3'] .phulls, .padded .phome[data-row='4'] .pdots:nth-last-child(2), .padded .phome[data-row='5'] .pdots:last-child,
.phone.padded .rowbtn.sel, .phone.padded .transport button.sel { outline: 3px solid var(--l1); outline-offset: 4px; border-radius: 14px; }
.phone.padded .rowbtn.sel:not(:first-child) { outline-offset: 0; padding: 0 12px; }

/* In play: where to put the thumbs. The marks stay, their words are for the first seconds. */
.phone .hudlegend { bottom: 20px; width: max-content; max-width: 94%; }
.phone .hudlegend .legend { flex-wrap: wrap; justify-content: center; }
.marks { position: absolute; left: 0; right: 0; bottom: 0; display: grid; grid-template-columns: repeat(3, 1fr); grid-auto-rows: var(--row); transition: opacity .3s; }
.marks[hidden] { display: none; }
.cell { position: relative; display: grid; place-items: center; }
/* On the road: a bar of the lane. In the air: an arrow up. */
.cell i { width: 56px; height: 14px; background: var(--c); opacity: .34; transform: skewX(-18deg); transition: opacity .18s, transform .18s; }
.cell.up i { width: 46px; height: 30px; transform: none; clip-path: polygon(50% 0, 100% 62%, 100% 100%, 50% 38%, 0 100%, 0 62%); }
.cell.on i { opacity: .95; transform: skewX(-18deg) scale(1.15); transition-duration: 0s; }
.cell.up.on i { transform: translateY(-6px) scale(1.15); }
.marks span { position: absolute; left: 50%; bottom: calc(50% - 46px); width: max-content; transform: translateX(-50%); opacity: var(--tips, 0); font-size: 14px; font-weight: 600; text-shadow: 0 1px 8px rgba(6,10,28,.95), 0 0 2px rgba(6,10,28,.8); }
.marks.drag { display: block; height: var(--row); }
.slide { position: absolute; left: 0; right: 0; bottom: 56px; }
.slide div { display: flex; justify-content: center; gap: 22px; }
.slide i { width: 52px; height: 12px; background: var(--l1); opacity: .34; transform: skewX(-18deg); }
.slide i:first-child { background: var(--l0); }
.slide i:last-child { background: var(--l2); }
.slide span { bottom: 26px; }
.thumb { position: fixed; left: -36px; top: -36px; width: 72px; height: 72px; border-radius: 50%; border: 3px solid var(--text); opacity: .4; }
.thumb[hidden] { display: none; }
.phone .rate { top: calc(var(--top) + 60px); bottom: auto; width: calc(100% - 24px); max-width: 460px; }
/* Below the notch, like the rest of the top edge. */
.phone .result { top: calc(var(--top) + 50px); }
.phone .toast { bottom: auto; top: calc(var(--top) + 64px); width: max-content; font-size: 15px; }
/* The result card is at the top too: the message goes below it, to the bottom edge, and lets the thumbs through. */
.phone .result:not([hidden]) ~ .toast { top: auto; bottom: max(8px, env(safe-area-inset-bottom)); pointer-events: none; }
.phone .gate { justify-content: flex-end; padding: 0 var(--pad) 40px; background: linear-gradient(0deg, var(--deck), rgba(10,16,36,.5)); }
.phone .gate .go { align-self: stretch; justify-content: center; }

/* Lying down: the deck stands on the left and its edge leans the same way. */
@media (orientation: landscape) {
  .phone { --top: 12px; --pad: 24px; }
  .phome { display: block; }
  .ptop { position: absolute; z-index: 1; right: 0; top: 0; padding-right: max(10px, env(safe-area-inset-right)); }
  .ptop .mark { display: none; }
  .stage { position: absolute; left: 50%; right: 0; top: 0; bottom: 0; }
  .shipbar { padding-bottom: 12px; }
  .deck { position: absolute; left: 0; top: 0; bottom: 0; width: 48%; padding: 8px 34px 8px max(24px, env(safe-area-inset-left)); overflow-y: auto; display: flex; flex-direction: column; justify-content: safe center; }
  .deck::before { position: fixed; left: -80px; right: auto; width: calc(48% + 80px); bottom: 0; transform: skewX(-6deg); transform-origin: 0 100%;
    background: linear-gradient(270deg, var(--l2) 0 4px, var(--l1) 4px 8px, var(--l0) 8px 12px, var(--deck) 12px); }
  .part { gap: 8px; padding-top: 0; }
  .phint { min-height: 20px; }
  .phone .track img, .phone .track .noart { width: 52px; height: 52px; }
  .pgo, .pwatch { height: 54px; }
  .phone .world { height: 48px; }
  .phone .hull { height: 50px; }
  .phone .hull canvas { width: 60px; height: 43px; }
  .phone .menu { align-items: stretch; background: linear-gradient(90deg, var(--deck) 40%, rgba(10,16,36,.3) 70%); }
  .phone .console { width: 52%; padding: 14px 20px 14px max(24px, env(safe-area-inset-left)); gap: 10px; justify-content: safe center; overflow-y: auto; }
  .phone .heading { display: none; }
  .phone .rowbtn { min-height: 44px; }
  .phone .rowbtn:first-child { height: 52px; margin-bottom: 8px; }
  .phone .transport { padding-bottom: 6px; }
  .phone .transport button { height: 50px; }
  /* Low screen: the short rows stand in pairs, so the way out is in sight without scrolling. */
  .phone .rows { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 14px; }
  .phone .rows > :is(.rowbtn:first-child, .transport, .rowbtn:last-child) { grid-column: 1 / -1; }
  .phone .rowbtn:not(:first-child) b { font-size: 15px; white-space: nowrap; }
  /* The ring is drawn around the row, in the gap, so the focused label keeps its place and its width. */
  .phone.padded .rowbtn.sel:not(:first-child) { outline: 0; padding: 0; }
  .phone.padded .rowbtn.sel:not(:first-child)::after { content: ''; position: absolute; inset: 0 -7px; border-radius: 14px; outline: 3px solid var(--l1); }
  .phone .result { top: calc(var(--top) + 64px); }
  /* The thumbs are at the sides here, and the middle is where the road is. */
  .marks:not(.drag) span { left: -50%; }
  .cell.up:nth-child(2):not(.on) i { opacity: .16; }
  .phone .panel > header, .phone .tabs, .phone .pbody, .phone .ptip { padding-left: max(24px, env(safe-area-inset-left)); padding-right: max(24px, env(safe-area-inset-right)); }
}
`;
