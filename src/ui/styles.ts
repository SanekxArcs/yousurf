/*
 * Styles for the shadow root.
 *
 * Direction: an instrument panel over the scene. One condensed technical face (Bahnschrift,
 * DIN-like, ships with Windows) for the wordmark and every number, a quiet system face for
 * reading. Surfaces are flat dark glass with hairlines; the only color comes from the
 * world's three lane colors (--l0, --l1, --l2), set from the current theme.
 */
export const CSS = `
:host { all: initial; }
[hidden] { display: none !important; }
* { box-sizing: border-box; }
button { font: inherit; color: inherit; border: 0; background: none; padding: 0; cursor: pointer; }
button:focus-visible, input:focus-visible { outline: 2px solid var(--text); outline-offset: 2px; }

.root {
  --ink: #07060d;
  --surface: rgba(13, 11, 22, .92);
  --raised: rgba(255, 255, 255, .07);
  --line: rgba(255, 255, 255, .11);
  --text: #f3f0fa;
  --muted: #a49fb8;
  --dim: #6f6a85;
  --l0: #ff5fa2; --l1: #5ee7ff; --l2: #ffd166; --hot: var(--l1);
  --display: Bahnschrift, "DIN Alternate", "Segoe UI Variable Display", "SF Pro Display", system-ui, sans-serif;
  --body: "Segoe UI Variable Text", "Segoe UI", "SF Pro Text", system-ui, sans-serif;
  font: 400 14px/1.45 var(--body);
  color: var(--text);
}
.num { font-family: var(--display); font-stretch: 85%; font-variant-numeric: tabular-nums; }

/* Three slanted bars: the lanes. Used as the mark everywhere. */
.mark { display: inline-flex; gap: .16em; transform: skewX(-18deg); }
.mark i { display: block; width: .2em; height: .78em; border-radius: .04em; }
.mark i:nth-child(1) { background: var(--l0); }
.mark i:nth-child(2) { background: var(--l1); }
.mark i:nth-child(3) { background: var(--l2); }

/* Keycaps */
kbd { display: inline-flex; align-items: center; justify-content: center; min-width: 22px; height: 22px; padding: 0 6px;
  font: 600 11.5px/1 var(--body); color: var(--text); background: var(--raised);
  border: 1px solid var(--line); border-bottom-width: 2px; border-radius: 6px; }
.legend { display: flex; flex-wrap: wrap; gap: 8px 20px; color: var(--muted); font-size: 12.5px; }
.legend div { display: flex; align-items: center; gap: 4px; white-space: nowrap; }
.legend span { margin-left: 4px; }

/* Launcher on the YouTube Music page */
.launch { position: fixed; right: 20px; bottom: 92px; z-index: 2147483000; display: flex; align-items: center; gap: 10px;
  height: 40px; padding: 0 16px 0 14px; border-radius: 20px; background: #16141f; color: var(--text);
  border: 1px solid rgba(255,255,255,.16); box-shadow: 0 6px 24px rgba(0,0,0,.5);
  font: 700 15px/1 var(--display); font-stretch: 85%; letter-spacing: .01em; transition: transform .15s, border-color .15s; }
.launch:hover { transform: translateY(-2px); border-color: rgba(255,255,255,.4); }
.launch .mark { font-size: 17px; }

.overlay { position: fixed; left: 0; right: 0; top: 0; bottom: var(--bar, 72px); z-index: 2147483000;
  background: var(--ink); overflow: hidden; user-select: none; animation: fade .3s ease; }
.overlay:fullscreen { bottom: 0; }
canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
@keyframes fade { from { opacity: 0; } to { opacity: 1; } }

/* On big screens the whole interface grows with the picture (--ui is set from the overlay size). */
.hud, .console, .gate, .panel, .bar, .result, .toast { zoom: var(--ui, 1); }

/* Icon buttons, top right */
.bar { position: absolute; top: 18px; right: 20px; display: flex; gap: 6px; z-index: 6; transition: opacity .5s; }
.bar.idle { opacity: 0; pointer-events: none; }
.icon { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 10px; color: var(--text);
  background: var(--surface); border: 1px solid var(--line); transition: background .12s; }
.icon:hover, .icon.on { background: rgba(255,255,255,.18); }
.icon svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }

/* Menus: one glass console standing in the scene at an angle, like the plates beside the ship. */
.menu { position: absolute; inset: 0; z-index: 3; display: flex; align-items: center; padding: 28px clamp(24px, 4.4vw, 64px);
  perspective: 1500px; perspective-origin: 30% 50%; pointer-events: none; }
.console { pointer-events: auto; display: flex; flex-direction: column; gap: 16px; width: 468px; max-width: 100%; padding: 26px 26px 22px 30px;
  border-radius: 20px; background: linear-gradient(135deg, rgba(20, 20, 34, .9), rgba(8, 8, 16, .82)); border: 1px solid rgba(255,255,255,.14);
  box-shadow: 0 30px 80px rgba(0,0,0,.45); transform: rotateY(11deg); transform-origin: 0 50%; position: relative; }
.console::before { content: ''; position: absolute; left: 10px; top: 30px; bottom: 30px; width: 4px; border-radius: 2px;
  background: linear-gradient(180deg, var(--l0), var(--l1) 50%, var(--l2)); }
.menu.in .console { animation: swing .55s cubic-bezier(.2,.8,.2,1) both; }
@keyframes swing { from { opacity: 0; transform: rotateY(34deg) translateX(-30px); } to { opacity: 1; transform: rotateY(11deg); } }

.brand { display: flex; align-items: center; gap: 14px; font: 700 60px/.9 var(--display); font-stretch: 78%; letter-spacing: -.01em; }
.brand .mark { font-size: .74em; }
.lede { margin-top: 8px; color: var(--muted); font-size: 15px; }
.heading { font: 700 54px/.9 var(--display); font-stretch: 78%; }

.track { display: flex; align-items: center; gap: 14px; }
.track img, .track .noart { width: 56px; height: 56px; border-radius: 8px; object-fit: cover; flex: none; background: var(--raised); }
.track .t { font-weight: 600; font-size: 16px; line-height: 1.25; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.track .a { color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.track .b { color: var(--dim); font-size: 12.5px; margin-top: 2px; }
.track > div { min-width: 0; }

/* Title menu rows: a label and its values. The selected row is the one the arrows act on. */
.opts { display: flex; flex-direction: column; gap: 2px; }
.opt { position: relative; display: flex; align-items: center; gap: 12px; min-height: 44px; padding: 5px 10px 5px 14px; border-radius: 10px; }
.opt::before { content: ''; position: absolute; left: 0; top: 9px; bottom: 9px; width: 3px; border-radius: 2px; background: transparent; }
.opt.sel { background: var(--raised); }
.opt.sel::before { background: var(--hot); }
.opt.start { padding: 6px 10px 8px 14px; }
.optl { flex: none; width: 76px; color: var(--muted); font-size: 13px; }
.opt.sel .optl { color: var(--text); }
.opt .seg { flex: 1; }
.dots { display: flex; gap: 9px; }
.dot { width: 26px; height: 26px; border-radius: 50%; border: 1px solid rgba(255,255,255,.28); opacity: .6; transition: opacity .12s, transform .12s; }
.dot.auto { background: conic-gradient(var(--l0) 0 33%, var(--l1) 0 66%, var(--l2) 0); }
.dot:hover { opacity: 1; }
.dot.on { opacity: 1; transform: scale(1.12); outline: 2px solid var(--text); outline-offset: 2px; }
.actions { gap: 4px; }
.actions button { padding: 7px 12px; border-radius: 8px; color: var(--muted); font-weight: 600; font-size: 13px; }
.actions button:hover, .actions button.sel { color: var(--text); background: rgba(255,255,255,.1); }
.hint { color: var(--muted); font-size: 13px; min-height: 19px; margin-top: -4px; }

/* Pause menu: previous song, restart, next song */
.transport { display: flex; gap: 6px; }
.transport button { flex: 1; display: flex; align-items: center; justify-content: center; gap: 8px; padding: 11px 8px; border-radius: 10px;
  background: rgba(255,255,255,.05); color: var(--muted); font: 700 15px/1 var(--display); font-stretch: 85%; transition: background .12s, color .12s; }
.transport svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.transport button:hover { color: var(--text); background: rgba(255,255,255,.09); }
.transport button.sel { color: var(--text); background: rgba(255,255,255,.14); box-shadow: inset 0 -2px 0 var(--hot); }

/* Option rows: mode on the title screen, actions in the pause menu */
.rows { display: flex; flex-direction: column; gap: 2px; }
.rowbtn { position: relative; display: flex; align-items: baseline; gap: 12px; width: 100%; text-align: left; padding: 10px 14px 10px 17px;
  border-radius: 8px; color: var(--muted); transition: background .12s, color .12s; }
.rowbtn::before { content: ''; position: absolute; left: 0; top: 8px; bottom: 8px; width: 3px; border-radius: 2px; background: transparent; }
.rowbtn b { font: 700 19px/1.15 var(--display); font-stretch: 85%; color: var(--text); min-width: 56px; }
.rowbtn span { font-size: 13px; }
.rowbtn kbd { margin-left: auto; align-self: center; }
.rowbtn:hover { background: rgba(255,255,255,.05); }
.rowbtn.sel { background: var(--raised); color: var(--text); }
.rowbtn.sel::before { background: var(--hot); }

/* World swatches */
.worlds { display: flex; gap: 7px; }
.world { width: 52px; height: 32px; border-radius: 7px; overflow: hidden; display: flex; align-items: flex-end; gap: 3px; padding: 0 8px 5px;
  border: 1px solid var(--line); opacity: .55; transition: opacity .12s; }
.world i { flex: 1; height: 4px; border-radius: 2px; }
.world:hover { opacity: 1; }
.world.on { opacity: 1; outline: 2px solid var(--text); outline-offset: 2px; }

.go { display: inline-flex; align-items: center; gap: 12px; align-self: flex-start; height: 48px; padding: 0 16px 0 22px; border-radius: 10px;
  background: var(--text); color: var(--ink); font: 700 19px/1 var(--display); font-stretch: 85%; transition: transform .12s; }
.go:hover { transform: translateY(-1px); }
.go kbd { color: var(--ink); background: rgba(7,6,13,.1); border-color: rgba(7,6,13,.25); }
/* The second way to start: watch the game play itself */
.go.ghost { padding: 0 14px 0 18px; background: rgba(255,255,255,.09); color: var(--text); box-shadow: inset 0 0 0 1px rgba(255,255,255,.2); }
.go.ghost kbd { color: var(--text); background: var(--raised); border-color: rgba(255,255,255,.2); }
.opt.start { gap: 10px; }
.opt.start .go.sel { outline: 2px solid var(--hot); outline-offset: 3px; }

/* Blocking message (audio needs a click, nothing is playing, ...) */
.gate { position: absolute; inset: 0; z-index: 4; display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 18px;
  padding: 48px clamp(28px, 5vw, 72px); background: rgba(7,6,13,.8); }
.gate p { margin: 0; max-width: 460px; font-size: 17px; line-height: 1.5; }

/* HUD */
.hud { position: absolute; inset: 0; pointer-events: none; z-index: 2; text-shadow: 0 1px 12px rgba(0,0,0,.55); }
.count { position: absolute; left: 50%; top: 46%; transform: translate(-50%, -50%); text-align: center; }
.count b { display: block; font: 700 132px/1 var(--display); font-stretch: 78%; }
.count b.tick { animation: tick .9s cubic-bezier(.2,.8,.2,1); }
.count span { color: var(--muted); font-size: 15px; }
@keyframes tick { from { transform: scale(1.35); opacity: 0; } 35% { opacity: 1; } to { transform: scale(1); } }
.msg { position: absolute; left: 50%; top: 68%; transform: translateX(-50%); padding: 10px 16px; border-radius: 10px; max-width: 80%;
  background: var(--surface); border: 1px solid var(--line); text-align: center; font-size: 14.5px; text-shadow: none; }
.hudlegend { position: absolute; left: 50%; bottom: 16px; transform: translateX(-50%); padding: 8px 14px; border-radius: 10px;
  background: var(--surface); border: 1px solid var(--line); transition: opacity .6s; text-shadow: none; }
.hudlegend .legend { flex-wrap: nowrap; }
.sync { position: absolute; left: 50%; bottom: 68px; transform: translateX(-50%); font: 700 16px/1 var(--display); font-stretch: 85%; color: var(--l2); }
.pop { position: absolute; transform: translate(-50%, -50%); font: 700 22px/1 var(--display); font-stretch: 85%;
  animation: rise .8s ease-out forwards; white-space: nowrap; }
.pop.big { font-size: 44px; animation-duration: 1.4s; }
@keyframes rise { from { opacity: 0; transform: translate(-50%, -30%) scale(.7); } 15% { opacity: 1; transform: translate(-50%, -50%) scale(1.08); }
  to { opacity: 0; transform: translate(-50%, -160%) scale(1); } }
.lvl { position: absolute; width: 20px; height: 20px; margin: -10px 0 0 -10px; border: solid #fff; border-width: 4px 4px 0 0;
  border-radius: 2px; animation: blink .25s ease-in-out infinite alternate; filter: drop-shadow(0 0 6px rgba(255,255,255,.8)); }
.lvl.up { transform: rotate(-45deg); }
.lvl.down { transform: rotate(135deg); }
@keyframes blink { from { opacity: .45; } to { opacity: 1; } }

/* The moment the camera goes through a portal: the old world burns out into the new one. */
.flash { position: absolute; inset: 0; z-index: 2; pointer-events: none; animation: burn .9s ease-out both; }
@keyframes burn { from { opacity: .95; } to { opacity: 0; } }

/* Results */
.result { position: absolute; top: 76px; left: 50%; transform: translateX(-50%); z-index: 4; display: flex; align-items: center; gap: 20px;
  padding: 16px 24px 16px 20px; border-radius: 14px; pointer-events: none; background: var(--surface); border: 1px solid var(--line);
  box-shadow: 0 20px 60px rgba(0,0,0,.5); animation: drop .4s cubic-bezier(.2,.8,.2,1); max-width: 90%; }
@keyframes drop { from { opacity: 0; transform: translate(-50%, -14px); } to { opacity: 1; transform: translate(-50%, 0); } }
.grade { font: 700 84px/.85 var(--display); font-stretch: 78%; min-width: 56px; text-align: center; }
.result .t { font-weight: 600; font-size: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 320px; }
.result .a { color: var(--muted); font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 320px; }
.stats { display: flex; gap: 22px; margin-top: 10px; }
.stats div { display: flex; flex-direction: column; }
.stats b { font: 700 22px/1.1 var(--display); font-stretch: 85%; font-variant-numeric: tabular-nums; }
.stats span { color: var(--muted); font-size: 12px; }
.newbest { display: inline-block; margin-left: 10px; padding: 2px 8px; border-radius: 6px; background: var(--l2); color: var(--ink);
  font-size: 12px; font-weight: 700; vertical-align: 2px; }

.toast { position: absolute; left: 50%; bottom: 72px; transform: translateX(-50%); z-index: 7; max-width: 80%; padding: 10px 16px;
  border-radius: 10px; background: var(--surface); border: 1px solid var(--line); font-size: 14px; text-align: center; }

/* Settings sheet */
.panel { position: absolute; top: 64px; right: 20px; bottom: 20px; width: 372px; z-index: 6; display: flex; flex-direction: column;
  border-radius: 14px; background: var(--surface); border: 1px solid var(--line);
  box-shadow: 0 20px 60px rgba(0,0,0,.5); animation: sheet .22s cubic-bezier(.2,.8,.2,1); font-size: 13.5px; }
@keyframes sheet { from { opacity: 0; transform: translateX(14px); } to { opacity: 1; transform: none; } }
.panel > header { display: flex; align-items: baseline; gap: 16px; padding: 18px 20px 12px; }
.panel h2 { margin: 0 auto 0 0; font: 700 24px/1 var(--display); font-stretch: 82%; }
.panel > header button { color: var(--muted); font-size: 12.5px; }
.panel > header button:hover { color: var(--text); }
.tabs { display: flex; gap: 2px; padding: 0 14px; border-bottom: 1px solid var(--line); }
.tabs button { padding: 9px 10px 10px; color: var(--muted); font-weight: 600; border-bottom: 2px solid transparent; margin-bottom: -1px; }
.tabs button:hover { color: var(--text); }
.tabs button.on { color: var(--text); border-bottom-color: var(--text); }
.pbody { flex: 1; overflow-y: auto; padding: 8px 20px 20px; scrollbar-width: thin; scrollbar-color: rgba(255,255,255,.25) transparent; }
.row { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 11px 0; border-bottom: 1px solid rgba(255,255,255,.06); }
.row.stack { flex-direction: column; align-items: stretch; gap: 8px; }
.row:last-child { border-bottom: 0; }
.pfoot { padding: 10px 20px 14px; border-top: 1px solid var(--line); }
.pfoot .legend { gap: 6px 14px; font-size: 12px; }
/* Driven by a gamepad or the arrow keys: the chosen row is marked. */
.panel.nav .row.sel, .panel.nav .bind.sel { box-shadow: -10px 0 0 -7px var(--hot); background: linear-gradient(90deg, rgba(255,255,255,.06), transparent 85%); }
.panel.nav .bind.sel { border-radius: 6px; }
.panel.nav .reset-keys.sel { color: var(--text); text-decoration: underline; text-underline-offset: 3px; }
.panel.nav .key.slot { border-color: var(--hot); }
.lbl { font-weight: 600; }
.lbl small { display: block; color: var(--muted); font-size: 12.5px; font-weight: 400; margin-top: 2px; }
.seg { display: flex; background: rgba(255,255,255,.06); border-radius: 8px; padding: 3px; gap: 2px; }
.seg button { flex: 1; color: var(--muted); font-weight: 600; font-size: 12.5px; padding: 7px 4px; border-radius: 6px; white-space: nowrap; }
.seg button:hover { color: var(--text); }
.seg button.on { background: var(--text); color: var(--ink); }
.switch { flex: none; width: 38px; height: 22px; border-radius: 11px; background: rgba(255,255,255,.16); position: relative; transition: background .15s; }
.switch::after { content: ''; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: transform .15s; }
.switch.on { background: var(--l1); }
.switch.on::after { transform: translateX(16px); background: var(--ink); }
.range { display: flex; align-items: center; gap: 12px; }
.range input { flex: 1; accent-color: var(--text); }
.range output { width: 62px; text-align: right; font-variant-numeric: tabular-nums; color: var(--muted); }
.help .legend { flex-direction: column; gap: 8px; }
.help .legend div { white-space: normal; }
.binds { display: flex; flex-direction: column; gap: 4px; }
.bind { display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 13px; }
.bind .keys { display: flex; gap: 6px; }
.key { min-width: 68px; height: 28px; padding: 0 10px; border-radius: 7px; background: rgba(255,255,255,.07); border: 1px solid var(--line);
  color: var(--text); font-size: 12.5px; font-weight: 600; }
.key:hover { background: rgba(255,255,255,.13); }
.key.empty { color: var(--muted); font-weight: 400; }
.key.wait { border-color: var(--hot); color: var(--hot); animation: keywait 1s ease-in-out infinite; }
@keyframes keywait { 50% { opacity: .55; } }
.reset-keys { align-self: flex-start; color: var(--muted); font-size: 12.5px; padding: 4px 0; }
.reset-keys:hover { color: var(--text); }

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: .01ms !important; transition-duration: .01ms !important; }
}
`;
