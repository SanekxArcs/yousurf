/*
 * Styles for the shadow root.
 *
 * Direction: words projected into the scene, not a form on a card. The picture stays whole; a soft shade on
 * the left carries the menu. Unbounded (wide, round, Latin and Cyrillic) is for the name, the song, the
 * choices and every number; a quiet system face is for reading. The interface itself is white on ink:
 * the only color comes from the world's three lane colors (--l0, --l1, --l2), set from the current theme.
 */
export const CSS = `
:host { all: initial; }
[hidden] { display: none !important; }
* { box-sizing: border-box; }
button { font: inherit; color: inherit; border: 0; background: none; padding: 0; cursor: pointer; }
button:focus-visible, input:focus-visible, a:focus-visible { outline: 2px solid var(--text); outline-offset: 2px; }

.root {
  --ink: #0b1226;
  --surface: rgba(12, 18, 38, .94);
  --raised: rgba(255, 255, 255, .07);
  --line: rgba(255, 255, 255, .11);
  --text: #ffffff;
  --muted: #c3cbe0;
  --dim: #98a3c0;
  --l0: #ff5fa2; --l1: #5ee7ff; --l2: #ffd166; --hot: var(--l1);
  --display: YouSurf, "Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif;
  --body: "Segoe UI Variable Text", "Segoe UI", "SF Pro Text", system-ui, sans-serif;
  font: 400 14px/1.45 var(--body);
  color: var(--text);
}
.num { font-family: var(--display); font-variant-numeric: tabular-nums; }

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
  font: 700 13px/1 var(--display); transition: transform .15s, border-color .15s; }
.launch:hover { transform: translateY(-2px); border-color: rgba(255,255,255,.4); }
.launch .mark { font-size: 17px; }

.overlay { position: fixed; left: 0; right: 0; top: 0; bottom: var(--bar, 72px); z-index: 2147483000;
  background: var(--ink); overflow: hidden; user-select: none; animation: fade .3s ease; }
.overlay:fullscreen { bottom: 0; }
canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
@keyframes fade { from { opacity: 0; } to { opacity: 1; } }

/* On big screens the whole interface grows with the picture (--ui is set from the overlay size). */
.console { zoom: var(--menu, 1); }
.hud, .gate, .panel, .bar, .result, .toast { zoom: var(--ui, 1); }

/* Icon buttons, top right */
.bar { position: absolute; top: 18px; right: 20px; display: flex; gap: 6px; z-index: 6; transition: opacity .5s; }
.bar.idle { opacity: 0; pointer-events: none; }
.icon { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 10px; color: var(--text);
  background: var(--surface); border: 1px solid var(--line); transition: background .12s; }
.icon:hover, .icon.on { background: rgba(255,255,255,.18); }
.icon svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }

/* Menus: a tilted column of light on the left. The shade behind it belongs to the picture, not to a card.
   The console keeps its width in a smaller window, so the shade has a smallest size in px too. */
.menu { position: absolute; inset: 0; z-index: 3; display: flex; align-items: center; padding: 24px clamp(28px, 4.6vw, 76px);
  perspective: 1500px; perspective-origin: 40% 50%; pointer-events: none;
  background: linear-gradient(90deg, rgba(8, 14, 34, .86) 0, rgba(8, 14, 34, .7) max(24%, 346px), rgba(8, 14, 34, .28) max(44%, 634px), transparent max(60%, 864px)); }
.console { pointer-events: auto; display: flex; flex-direction: column; gap: 20px; width: 480px; max-width: 100%;
  transform: rotateY(9deg); transform-origin: 0 50%; position: relative; }
.menu.in { animation: fade .5s ease both; }
.menu.in .console { animation: swing .6s cubic-bezier(.2,.8,.2,1) both; }
@keyframes swing { from { opacity: 0; transform: rotateY(30deg) translateX(-40px); } to { opacity: 1; transform: rotateY(9deg); } }

.brand { display: flex; align-items: center; gap: 12px; font: 800 26px/1 var(--display); letter-spacing: -.02em; }
.brand .mark { font-size: .95em; }
.heading { font: 800 46px/1 var(--display); letter-spacing: -.03em; }

/* The song is what you are about to play: it gets the biggest type on the screen. */
.track { display: flex; align-items: center; gap: 18px; }
.track img, .track .noart { width: 96px; height: 96px; border-radius: 12px; object-fit: cover; flex: none; background: rgba(255,255,255,.1);
  box-shadow: 0 12px 34px rgba(3, 8, 24, .5); }
.track .t { font: 700 25px/1.16 var(--display); letter-spacing: -.02em; overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; text-wrap: balance; }
.track .a { color: var(--muted); font-size: 15.5px; margin-top: 5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.track .b { color: var(--dim); font-size: 13px; margin-top: 2px; }
.track > div { min-width: 0; }

/* Title menu rows: a label and its values. The selected row is the one the arrows act on. */
.opts { display: flex; flex-direction: column; margin-left: -14px; }
.opt { position: relative; display: flex; align-items: center; gap: 10px; min-height: 42px; padding: 3px 12px 3px 14px; border-radius: 10px; }
.opt.group { margin-top: 12px; }
.opt.sel { background: linear-gradient(90deg, rgba(255,255,255,.15), rgba(255,255,255,.03)); }
.opt.start.sel { background: none; }
.opt.start { padding: 0 0 14px 14px; gap: 12px; }
.optl { flex: none; width: 84px; color: var(--muted); font-size: 14px; }
.opt.sel .optl { color: var(--text); }
/* Choices are plain words: the picked one is bright and stands on a bar of the lane color. */
.opt .seg { flex: 1; background: none; padding: 0; gap: 20px; }
.opt .seg button { flex: none; position: relative; padding: 9px 0; font: 600 14.5px/1 var(--display); letter-spacing: -.01em; color: rgba(255,255,255,.7); border-radius: 4px; }
.opt .seg button:hover { color: var(--text); }
.opt .seg button.on { background: none; color: var(--text); }
.opt .seg button.on::after { content: ''; position: absolute; left: 0; right: 0; bottom: 1px; height: 3px; border-radius: 2px; background: var(--l1); }
.dots { display: flex; gap: 11px; }
.dot { width: 25px; height: 25px; border-radius: 50%; box-shadow: inset 0 0 0 1px rgba(255,255,255,.3), inset 0 7px 9px rgba(255,255,255,.22); transition: transform .12s; }
.dot.auto { background: conic-gradient(var(--l0) 0 33%, var(--l1) 0 66%, var(--l2) 0); }
.dot:hover { transform: scale(1.1); }
.dot.on { outline: 2px solid var(--text); outline-offset: 3px; }
.actions { gap: 4px; margin-top: 10px; padding-left: 4px; }
.actions button, .actions a { padding: 8px 10px; border-radius: 8px; color: var(--muted); font-weight: 600; font-size: 14px; }
.actions button:hover, .actions .sel, .actions a:hover { color: var(--text); background: rgba(255,255,255,.14); }
.opt.actions.sel { background: none; }
.hint { color: var(--text); font-size: 14.5px; min-height: 21px; margin-top: -8px; }

/* The tip link: the heart is the only thing that stands out. */
.tip { display: inline-flex; align-items: center; gap: 7px; color: var(--text); text-decoration: none; white-space: nowrap; }
.tip svg { flex: none; width: 1.15em; height: 1.15em; fill: var(--l0); }
.tip.pill { padding: 8px 14px 8px 11px; border-radius: 17px; background: rgba(255,255,255,.12); font-weight: 600; }
.tip.pill:hover, .panel.nav .tip.sel { background: rgba(255,255,255,.22); }
.panel.nav .tip.sel { outline: 2px solid var(--hot); outline-offset: 2px; }
.actions .tip { color: var(--text); }
.rowbtn.tip svg { width: 20px; height: 20px; }

/* Pause menu: previous song, restart, next song */
.transport { display: flex; gap: 6px; padding: 4px 0 6px 14px; }
.transport button { flex: 1; display: flex; align-items: center; justify-content: center; gap: 8px; padding: 13px 8px; border-radius: 10px;
  background: rgba(255,255,255,.1); color: var(--text); font: 600 13px/1 var(--display); transition: background .12s, color .12s; }
.transport svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
.transport button:hover { background: rgba(255,255,255,.18); }
.transport button.sel { color: var(--ink); background: var(--text); }

/* Option rows: mode on the title screen, actions in the pause menu */
.rows { display: flex; flex-direction: column; gap: 2px; }
.rows { margin-left: -14px; }
.rowbtn { position: relative; display: flex; align-items: center; gap: 12px; width: 100%; text-align: left; padding: 11px 14px;
  border-radius: 10px; color: rgba(255,255,255,.72); transition: background .12s, color .12s, padding .16s; }
.rowbtn b { font: 600 19px/1.15 var(--display); letter-spacing: -.02em; }
.rowbtn kbd { margin-left: auto; }
.rowbtn:hover { color: var(--text); }
.rowbtn.sel { background: linear-gradient(90deg, rgba(255,255,255,.17), rgba(255,255,255,.03)); color: var(--text); padding-left: 22px; }

/* World swatches */
.worlds { display: flex; gap: 9px; }
.world { width: 49px; height: 34px; border-radius: 8px; overflow: hidden; position: relative; transition: transform .12s; box-shadow: inset 0 0 0 1px rgba(255,255,255,.18); }
.world i { position: absolute; left: 50%; bottom: 0; width: 22px; height: 12px; transform: translateX(-50%); clip-path: polygon(42% 0, 58% 0, 100% 100%, 0 100%); }
.world:hover { transform: scale(1.06); }
.world.on { outline: 2px solid var(--text); outline-offset: 3px; }

.hulls { display: grid; grid-template-columns: repeat(6, auto); gap: 2px; margin-left: -5px; }
.hull { width: 46px; height: 37px; padding: 0; border-radius: 9px; opacity: .72; transition: transform .12s, opacity .12s; }
.hull canvas { position: static; display: block; width: 46px; height: 33px; }
.hull:hover { opacity: 1; transform: scale(1.08); }
.hull.on { opacity: 1; background: rgba(255,255,255,.14); box-shadow: inset 0 -3px 0 var(--l1); }

.go { display: inline-flex; align-items: center; gap: 14px; align-self: flex-start; height: 58px; padding: 0 20px 0 28px; border-radius: 14px;
  background: var(--text); color: var(--ink); font: 700 19px/1 var(--display); letter-spacing: -.02em; transition: transform .12s; }
.go:hover { transform: translateY(-2px); }
.go:active { transform: scale(.98); }
.go kbd { color: var(--ink); background: rgba(11,18,38,.1); border-color: rgba(11,18,38,.22); }
/* The second way to start: watch the game play itself */
.go.ghost { padding: 0 16px 0 22px; background: rgba(255,255,255,.16); color: var(--text); font-size: 16px; }
.go.ghost kbd { color: var(--text); background: rgba(255,255,255,.14); border-color: rgba(255,255,255,.22); }
.opt.start .go.sel { outline: 3px solid var(--l1); outline-offset: 3px; }

/* Blocking message (audio needs a click, nothing is playing, ...) */
.gate { position: absolute; inset: 0; z-index: 4; display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 18px;
  padding: 48px clamp(28px, 5vw, 72px); background: linear-gradient(90deg, rgba(8,14,34,.92), rgba(8,14,34,.55)); }
.gate p { margin: 0; max-width: 560px; font: 600 24px/1.35 var(--display); letter-spacing: -.02em; text-wrap: balance; }

/* HUD */
.hud { position: absolute; inset: 0; pointer-events: none; z-index: 2; text-shadow: 0 2px 18px rgba(6,10,28,.65), 0 1px 3px rgba(6,10,28,.4); }
.count { position: absolute; left: 50%; top: 46%; transform: translate(-50%, -50%); text-align: center; }
.count b { display: block; font: 800 150px/1 var(--display); letter-spacing: -.05em; }
.count b.tick { animation: tick .9s cubic-bezier(.2,.8,.2,1); }
.count span { display: block; margin-top: 10px; font-size: 17px; font-weight: 600; }
@keyframes tick { from { transform: scale(1.35); opacity: 0; } 35% { opacity: 1; } to { transform: scale(1); } }
.msg { position: absolute; left: 50%; top: 68%; transform: translateX(-50%); padding: 10px 16px; border-radius: 10px; max-width: 80%;
  background: var(--surface); border: 1px solid var(--line); text-align: center; font-size: 14.5px; text-shadow: none; }
.hudlegend { position: absolute; left: 50%; bottom: 16px; transform: translateX(-50%); padding: 8px 14px; border-radius: 10px;
  background: var(--surface); border: 1px solid var(--line); transition: opacity .6s; text-shadow: none; }
.hudlegend .legend { flex-wrap: nowrap; }
.sync { position: absolute; left: 50%; bottom: 68px; transform: translateX(-50%); font: 700 16px/1 var(--display); color: var(--l2); }
.pop { position: absolute; transform: translate(-50%, -50%); font: 800 26px/1 var(--display); letter-spacing: -.03em;
  animation: rise .8s ease-out forwards; white-space: nowrap; }
.pop.big { font-size: 58px; animation: sweep 1.4s cubic-bezier(.16,.84,.3,1) forwards; }
@keyframes sweep { from { opacity: 0; transform: translate(-50%, -50%) skewX(-14deg) scale(1.5); } 22% { opacity: 1; transform: translate(-50%, -50%) skewX(-14deg) scale(1); }
  72% { opacity: 1; transform: translate(-50%, -50%) skewX(-14deg) scale(1.03); } to { opacity: 0; transform: translate(-50%, -50%) skewX(-14deg) scale(1.12); } }
@keyframes rise { from { opacity: 0; transform: translate(-50%, -30%) scale(.7); } 15% { opacity: 1; transform: translate(-50%, -50%) scale(1.08); }
  to { opacity: 0; transform: translate(-50%, -160%) scale(1); } }
.lvl { position: absolute; width: 20px; height: 20px; margin: -10px 0 0 -10px; border: solid #fff; border-width: 4px 4px 0 0;
  border-radius: 2px; animation: blink .25s ease-in-out infinite alternate; filter: drop-shadow(0 0 6px rgba(255,255,255,.8)); }
.lvl.up { transform: rotate(-45deg); }
.lvl.down { transform: rotate(135deg); }
@keyframes blink { from { opacity: .45; } to { opacity: 1; } }

/* Rating the song that ends, just before the portal */
.rate { position: absolute; left: 50%; bottom: 20px; transform: translateX(-50%); padding: 12px 16px; border-radius: 14px; max-width: 80%;
  background: var(--surface); border: 1px solid var(--line); text-align: center; text-shadow: none; animation: fade .25s ease-out; }
.rate b { display: block; font: 700 15px/1.3 var(--display); letter-spacing: -.02em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rate div { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; margin-top: 10px; }
.rate span { display: flex; align-items: center; justify-content: center; gap: 7px; min-width: 104px; padding: 7px 12px; border-radius: 9px;
  background: var(--raised); font-size: 14px; font-weight: 600; white-space: nowrap; transition: background .12s, color .12s; }
.rate .thumb { width: 18px; height: 18px; fill: currentColor; stroke: none; }
.rate .like { color: #35e07f; }
.rate .dislike { color: #ff8390; }
.rate .dislike .thumb { transform: rotate(180deg); }
.rate .skip { color: var(--muted); }
.rate .like.on { background: #35e07f; color: var(--ink); }
.rate .dislike.on { background: #ff4659; color: #2a0308; }
.rate .skip.on { background: rgba(255,255,255,.2); color: var(--text); }

/* The moment the camera goes through a portal: the old world burns out into the new one. */
.flash { position: absolute; inset: 0; z-index: 2; pointer-events: none; animation: burn .9s ease-out both; }
@keyframes burn { from { opacity: .95; } to { opacity: 0; } }

/* Results */
/* At the top edge: the score plates fly right below it. */
.result { position: absolute; top: 16px; left: 50%; transform: translateX(-50%); z-index: 4; display: flex; align-items: center; gap: 20px;
  padding: 18px 30px 18px 22px; border-radius: 20px; pointer-events: none; background: var(--surface);
  box-shadow: 0 20px 60px rgba(4,8,24,.45); animation: drop .4s cubic-bezier(.2,.8,.2,1); max-width: 90%; }
@keyframes drop { from { opacity: 0; transform: translate(-50%, -14px); } to { opacity: 1; transform: translate(-50%, 0); } }
.grade { font: 800 84px/.9 var(--display); min-width: 80px; text-align: center; }
.result .t { font: 700 17px/1.3 var(--display); letter-spacing: -.02em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 320px; }
.result .a { color: var(--muted); font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 320px; }
.stats { display: flex; gap: 26px; margin-top: 10px; }
.stats div { display: flex; flex-direction: column; }
.stats b { font: 700 19px/1.2 var(--display); font-variant-numeric: tabular-nums; }
.stats span { color: var(--muted); font-size: 12px; }
.newbest { display: inline-block; margin-left: 10px; padding: 2px 8px; border-radius: 6px; background: var(--l2); color: var(--ink);
  font-size: 12px; font-weight: 700; vertical-align: 2px; }

.toast { position: absolute; left: 50%; bottom: 72px; transform: translateX(-50%); z-index: 7; max-width: 80%; padding: 10px 16px;
  border-radius: 10px; background: var(--surface); border: 1px solid var(--line); font-size: 14px; text-align: center; }

/* Settings sheet */
.panel { position: absolute; top: 20px; right: 20px; bottom: 20px; width: 404px; z-index: 6; display: flex; flex-direction: column;
  border-radius: 14px; background: var(--surface);
  box-shadow: 0 20px 60px rgba(4,8,24,.45); animation: sheet .22s cubic-bezier(.2,.8,.2,1); font-size: 13.5px; }
@keyframes sheet { from { opacity: 0; transform: translateX(14px); } to { opacity: 1; transform: none; } }
.panel > header { display: flex; align-items: baseline; gap: 16px; padding: 18px 20px 12px; }
.panel h2 { margin: 0 auto 0 0; font: 800 24px/1 var(--display); letter-spacing: -.03em; }
.panel > header button { color: var(--muted); font-size: 12.5px; }
.panel > header button:hover { color: var(--text); }
.tabs { display: flex; gap: 2px; padding: 0 14px; border-bottom: 1px solid var(--line); }
.tabs button { padding: 9px 10px 10px; color: var(--muted); font-weight: 600; border-bottom: 2px solid transparent; margin-bottom: -1px; }
.tabs button:hover { color: var(--text); }
.tabs button.on { color: var(--text); border-bottom-color: var(--l1); }
.pbody { flex: 1; overflow-y: auto; padding: 8px 20px 20px; scrollbar-width: thin; scrollbar-color: rgba(255,255,255,.25) transparent; }
.row { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 11px 0; border-bottom: 1px solid rgba(255,255,255,.06); }
.row.stack { flex-direction: column; align-items: stretch; gap: 8px; }
.row:last-child { border-bottom: 0; }
/* Under every tab */
.ptip { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 10px 20px; border-top: 1px solid var(--line); color: var(--muted); line-height: 1.35; }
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
.seg button { flex: 1; color: var(--muted); font-weight: 600; font-size: 13px; padding: 8px 2px; border-radius: 6px; white-space: nowrap; }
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
.hist { gap: 12px; }
.hist img, .hist .noart { width: 40px; height: 40px; border-radius: 6px; object-fit: cover; flex: none; background: rgba(255,255,255,.1); }
.hist .lbl { flex: 1; min-width: 0; }
.hist .ht, .hist .lbl small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hs { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.hs small { display: block; color: var(--muted); font-size: 12px; margin-top: 2px; }
.hg { width: 20px; text-align: center; font: 800 20px/1 var(--display); }
.about { display: flex; align-items: center; gap: 9px; font: 800 18px/1 var(--display); letter-spacing: -.03em; }
.about + small { color: var(--muted); font-size: 12.5px; }
.links { display: flex; flex-direction: column; gap: 4px; }
.links a { padding: 9px 12px; border-radius: 7px; background: rgba(255,255,255,.07); color: var(--text); font-weight: 600; text-decoration: none; }
.links a::after { content: '↗'; color: var(--muted); }
.links a:hover, .panel.nav .links a.sel { background: rgba(255,255,255,.13); }

/* Touch: no key names, no tilt that moves targets, and buttons a thumb can hit. */
canvas { touch-action: none; }
/* The apps have no player bar in play: the song and the time left. */
.now { position: absolute; left: max(20px, env(safe-area-inset-left)); top: 20px; width: min(340px, calc(100% - 100px)); text-shadow: 0 1px 8px rgba(6, 10, 28, .75); }
.now > div:first-child { display: flex; align-items: baseline; gap: 12px; }
.now b { flex: 1; min-width: 0; font: 700 16px/1.25 var(--display); letter-spacing: -.02em; }
.now time { font: 600 14px/1 var(--display); font-variant-numeric: tabular-nums; }
.now span { display: block; font-size: 13.5px; line-height: 1.35; opacity: .8; }
/* The padding keeps the shadow from being cut off. */
.now b, .now span { padding: 8px; margin: -8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.now .line { height: 3px; margin-top: 7px; border-radius: 2px; background: rgba(255, 255, 255, .28); overflow: hidden; }
.now .line i { display: block; height: 100%; background: var(--text); transform: scaleX(0); transform-origin: 0 0; }
.now[hidden] { display: none; }
.touch { -webkit-tap-highlight-color: transparent; }
.touch .menu kbd, .touch .menu .legend, .touch .pfoot, .touch .bar .icon:not(.keep) { display: none; }
.touch .bar .icon { width: 48px; height: 48px; border-radius: 14px; }
.touch .bar { top: max(14px, env(safe-area-inset-top)); right: max(14px, env(safe-area-inset-right)); }
.touch .panel > header button { padding: 10px 4px; font-size: 14px; }
.narrow .menu { align-items: flex-end; padding: 0 22px 34px; background: linear-gradient(0deg, rgba(8, 14, 34, .92) 0, rgba(8, 14, 34, .8) 48%, transparent 68%); }
.narrow .console { width: 100%; transform: none; animation: none !important; }
.narrow .hint { margin-top: 0; }
.narrow .panel { left: 10px; right: 10px; width: auto; }
.narrow .tabs { overflow-x: auto; scrollbar-width: none; }
/* All six tabs fit at 360px. The phone app has its own, bigger tabs and legend. */
.narrow:not(.phone) .tabs { gap: 0; justify-content: space-between; }
.narrow:not(.phone) .tabs button { padding: 9px 5px 10px; }
/* The keys take a second line instead of running off both sides. */
.narrow:not(.phone) .hudlegend { width: max-content; max-width: 94%; }
.narrow:not(.phone) .hudlegend .legend { flex-wrap: wrap; justify-content: center; gap: 6px 14px; }
/* Above the two lines of keys */
.narrow:not(.phone) .sync, .narrow:not(.phone) .toast { bottom: 96px; }
/* Nearly full width here, so it goes below the icon buttons. */
.narrow .result { top: 76px; width: 92%; padding: 14px; gap: 12px; }
.narrow .result > div:last-child { min-width: 0; }
.narrow .grade { font-size: 60px; min-width: 56px; }
.narrow .stats { gap: 14px; }
.narrow .pop.big { font-size: 34px; }
.narrow .rate { max-width: 96%; width: 96%; }
.narrow .rate span { min-width: 0; }

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: .01ms !important; transition-duration: .01ms !important; }
}
`;
