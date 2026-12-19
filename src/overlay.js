/*
 * YouSurf: UI on top of YouTube Music (launcher, overlay, input, song tracking, storage).
 * DOM is built with createElement (YouTube enforces Trusted Types, so no innerHTML).
 */
(() => {
  'use strict';

  if (window.__yousurf) return;
  window.__yousurf = true;

  const { AudioEngine, Game, MODES } = window.YS;
  // Reused across re-injections during development (a <video> can be captured only once).
  const engine = window.__ysEngine || new AudioEngine();
  window.__ysEngine = engine;
  const L = engine.lookahead;

  const DEFAULTS = {
    mode: 'chill',
    air: true, // upper level: jump / fly
    gates: 'auto', // auto = only in Flow
    density: 'normal',
    speed: 'normal',
    layouts: true, // shuffle lanes every phrase
    hills: 'normal',
    turns: 'normal', // left / right bends
    colors: 'lane', // orb colors: fixed per lane or by sound
    orbs: 'glass',
    fx: true, // dive effects
    shake: true,
    eq: true,
    art: true,
    hints: true,
    mouse: true,
    rumble: true, // gamepad vibration
    offset: 0, // seconds
  };
  const settings = { ...DEFAULTS };
  let bests = {};
  let game = null;
  let isOpen = false;
  let song = null; // { key, title, artist, art }

  // ---- storage (guarded: the context dies when the extension is reloaded) ----

  function save(data) {
    try {
      chrome.storage.local.set(data);
    } catch {}
  }
  try {
    chrome.storage.local.get(['settings', 'bests']).then((r) => {
      if (r.settings) Object.assign(settings, r.settings);
      bests = r.bests || {};
      applySettings();
    });
  } catch {}

  // ---- DOM ------------------------------------------------------------------

  function el(tag, props = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v);
    }
    n.append(...kids);
    return n;
  }

  const style = el('style', {
    text: `
:host { all: initial; }
[hidden] { display: none !important; }
.launch {
  position: fixed; right: 22px; bottom: 92px; z-index: 2147483000;
  display: flex; align-items: center; gap: 8px; padding: 10px 16px 10px 11px;
  border: 1px solid rgba(255,255,255,.2); border-radius: 999px;
  background: linear-gradient(135deg, #ff5fa2, #7b5cff 55%, #38c7ff);
  color: #fff; font: 600 14px/1 system-ui, sans-serif; cursor: pointer;
  box-shadow: 0 8px 28px rgba(123,92,255,.45); transition: transform .15s, box-shadow .15s;
}
.launch:hover { transform: translateY(-2px); box-shadow: 0 12px 34px rgba(255,95,162,.55); }
.orb { width: 18px; height: 18px; border-radius: 50%;
  background: radial-gradient(circle at 35% 35%, #fff, #ffd166 40%, #ff5fa2 85%); }
.overlay {
  position: fixed; left: 0; right: 0; top: 0; bottom: var(--bar, 72px); z-index: 2147483000;
  background: #07051a; overflow: hidden; animation: fade .35s ease;
}
.art { position: absolute; inset: -12%; background-size: cover; background-position: center;
  filter: blur(60px) saturate(1.6) brightness(.55); opacity: .55; }
canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.bar { position: absolute; top: 16px; right: 16px; display: flex; gap: 8px; }
.btn { font: 600 13px/1 system-ui, sans-serif; color: #fff; background: rgba(255,255,255,.1);
  border: 1px solid rgba(255,255,255,.18); border-radius: 999px; padding: 9px 14px; cursor: pointer;
  backdrop-filter: blur(8px); }
.btn:hover { background: rgba(255,255,255,.2); }
.close { width: 34px; padding: 9px 0; }
.gate { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
  justify-content: center; gap: 16px; padding: 24px; text-align: center;
  background: rgba(7,5,26,.6); color: #fff; font: 500 15px/1.5 system-ui, sans-serif; }
.go { font: 700 17px/1 system-ui, sans-serif; color: #fff; border: 0; border-radius: 999px;
  padding: 14px 28px; cursor: pointer; background: linear-gradient(135deg, #ff5fa2, #7b5cff); }
.toast { position: absolute; left: 50%; bottom: 56px; transform: translateX(-50%); max-width: 80%;
  background: rgba(20,12,48,.88); border: 1px solid rgba(255,255,255,.15); color: #fff;
  font: 600 14px/1.4 system-ui, sans-serif; padding: 10px 18px; border-radius: 12px; text-align: center; }
@keyframes fade { from { opacity: 0; } to { opacity: 1; } }
.gear { width: 34px; padding: 9px 0; font-size: 15px; }
.gear.on { background: rgba(255,255,255,.28); }
.panel { position: absolute; top: 60px; right: 16px; bottom: 16px; width: 330px; overflow-y: auto;
  padding: 6px 18px 16px; border-radius: 16px; color: #fff; font: 500 13px/1.35 system-ui, sans-serif;
  background: rgba(16,10,40,.84); border: 1px solid rgba(255,255,255,.14);
  backdrop-filter: blur(18px); box-shadow: 0 20px 60px rgba(0,0,0,.45);
  animation: slide .2s ease; scrollbar-width: thin; scrollbar-color: rgba(255,255,255,.25) transparent; }
@keyframes slide { from { opacity: 0; transform: translateX(16px); } to { opacity: 1; transform: none; } }
.sec { font: 700 11px/1 system-ui, sans-serif; letter-spacing: .08em; text-transform: uppercase;
  color: rgba(255,255,255,.5); margin: 18px 0 6px; }
.row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 7px 0; }
.row.stack { flex-direction: column; align-items: stretch; gap: 7px; }
.lbl small { display: block; color: rgba(255,255,255,.5); font-size: 11.5px; margin-top: 2px; }
.seg { display: flex; background: rgba(255,255,255,.08); border-radius: 999px; padding: 3px; }
.seg button { flex: 1; border: 0; background: transparent; color: rgba(255,255,255,.75);
  font: 600 12px/1 system-ui, sans-serif; padding: 7px 8px; border-radius: 999px; cursor: pointer; }
.seg button:hover { color: #fff; }
.seg button.on { background: linear-gradient(135deg, #ff5fa2, #7b5cff); color: #fff; }
.switch { flex: none; width: 40px; height: 22px; border-radius: 999px; border: 0; cursor: pointer;
  background: rgba(255,255,255,.18); position: relative; transition: background .15s; }
.switch::after { content: ''; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px;
  border-radius: 50%; background: #fff; transition: transform .15s; }
.switch.on { background: linear-gradient(135deg, #ff5fa2, #7b5cff); }
.switch.on::after { transform: translateX(18px); }
.range { display: flex; align-items: center; gap: 10px; }
.range input { flex: 1; accent-color: #ff5fa2; }
.range output { width: 58px; text-align: right; font-variant-numeric: tabular-nums; color: rgba(255,255,255,.8); }
.keys { color: rgba(255,255,255,.6); font-size: 12px; line-height: 1.7; }
.keys b { color: #fff; font-weight: 600; }
.reset { margin-top: 16px; width: 100%; }
.title { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
  justify-content: center; gap: 18px; padding: 24px; text-align: center; color: #fff;
  font: 500 14px/1.5 system-ui, sans-serif; animation: fade .35s ease;
  background: radial-gradient(ellipse at 50% 40%, rgba(123,92,255,.28), rgba(7,5,26,.82) 70%); }
.logo { display: flex; align-items: center; gap: 14px; font: 800 68px/1 ui-rounded, "Segoe UI", system-ui, sans-serif;
  letter-spacing: -.02em; background: linear-gradient(120deg, #ffd166, #ff5fa2 45%, #7b5cff 70%, #38c7ff);
  -webkit-background-clip: text; background-clip: text; color: transparent; }
.logo .orb { width: 52px; height: 52px; box-shadow: 0 0 40px rgba(255,95,162,.6); }
.tag { color: rgba(255,255,255,.7); font-size: 16px; margin-top: -6px; }
.modes { display: flex; gap: 14px; margin-top: 10px; }
.mode { width: 220px; padding: 16px 18px; border-radius: 16px; cursor: pointer; text-align: left; color: #fff;
  background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.16);
  font: 500 13px/1.45 system-ui, sans-serif; transition: transform .15s, background .15s; }
.mode b { display: block; font: 700 19px/1.2 system-ui, sans-serif; margin-bottom: 4px; }
.mode span { color: rgba(255,255,255,.65); }
.mode:hover { transform: translateY(-2px); }
.mode.on { background: linear-gradient(135deg, rgba(255,95,162,.35), rgba(123,92,255,.35));
  border-color: rgba(255,255,255,.55); box-shadow: 0 10px 34px rgba(123,92,255,.35); }
.now { color: rgba(255,255,255,.6); font-size: 13px; max-width: 70%; }
.now b { color: #fff; font-weight: 600; }
.sub { color: rgba(255,255,255,.45); font-size: 12.5px; }
.result { position: absolute; top: 14%; left: 50%; transform: translateX(-50%); width: min(420px, 88%);
  padding: 20px 24px; border-radius: 20px; color: #fff; text-align: center; pointer-events: none;
  background: rgba(16,10,40,.82); border: 1px solid rgba(255,255,255,.16); backdrop-filter: blur(16px);
  box-shadow: 0 24px 70px rgba(0,0,0,.5); font: 500 13px/1.4 system-ui, sans-serif; animation: pop .45s cubic-bezier(.2,1.4,.4,1); }
@keyframes pop { from { opacity: 0; transform: translateX(-50%) scale(.85); } to { opacity: 1; transform: translateX(-50%) scale(1); } }
.grade { font: 900 84px/1 ui-rounded, "Segoe UI", system-ui, sans-serif; margin: 2px 0 6px; }
.rsong { font-weight: 700; font-size: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rart { color: rgba(255,255,255,.55); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.stats { display: flex; justify-content: center; gap: 22px; margin-top: 14px; }
.stats div { display: flex; flex-direction: column; gap: 2px; }
.stats b { font: 700 20px/1.1 system-ui, sans-serif; font-variant-numeric: tabular-nums; }
.stats span { color: rgba(255,255,255,.55); font-size: 11.5px; text-transform: uppercase; letter-spacing: .06em; }
.newbest { display: inline-block; margin-top: 12px; padding: 5px 12px; border-radius: 999px; font-weight: 700;
  background: linear-gradient(135deg, #ffd166, #ff5fa2); color: #1a0b2e; }
`,
  });

  // Settings panel schema: one entry per row.
  const SCHEMA = [
    { section: 'Gameplay' },
    { key: 'mode', label: 'Mode', type: 'seg', options: [['chill', 'Chill'], ['flow', 'Flow']], help: () => MODES[settings.mode]?.hint },
    { key: 'air', label: 'Upper level', help: 'Floating orbs: jump or fly to catch them', type: 'toggle' },
    { key: 'gates', label: 'Glass gates', help: 'Auto: only in Flow', type: 'seg', options: [['auto', 'Auto'], ['on', 'On'], ['off', 'Off']] },
    { key: 'density', label: 'Notes', type: 'seg', options: [['few', 'Fewer'], ['normal', 'Normal'], ['many', 'More']] },
    { key: 'speed', label: 'Speed', type: 'seg', options: [['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast']] },
    { key: 'layouts', label: 'Shuffle lanes', help: 'New lane layout every 16 notes', type: 'toggle' },
    { section: 'Road & look' },
    { key: 'hills', label: 'Hills', type: 'seg', options: [['off', 'Flat'], ['soft', 'Soft'], ['normal', 'Normal'], ['steep', 'Steep']] },
    { key: 'turns', label: 'Bends', help: 'How much the road swings left and right', type: 'seg', options: [['off', 'Straight'], ['soft', 'Soft'], ['normal', 'Normal'], ['strong', 'Strong']] },
    { key: 'colors', label: 'Orb colors', help: 'Per lane (keys 1 2 3) or by sound: bass, mids, highs', type: 'seg', options: [['lane', 'By lane'], ['band', 'By sound']] },
    { key: 'orbs', label: 'Orbs', type: 'seg', options: [['glass', 'Glass'], ['glow', 'Neon']] },
    { key: 'fx', label: 'Dive effects', help: 'Speed lines, zoom and pink sky on drops', type: 'toggle' },
    { key: 'shake', label: 'Screen shake', type: 'toggle' },
    { key: 'eq', label: 'Equalizer on the horizon', type: 'toggle' },
    { key: 'art', label: 'Album art background', type: 'toggle' },
    { key: 'hints', label: 'Hints', help: 'Level arrows and the controls line', type: 'toggle' },
    { section: 'Controls & sync' },
    { key: 'mouse', label: 'Mouse control', help: 'Left/right = lane, above the ship = fly', type: 'toggle' },
    { key: 'rumble', label: 'Gamepad rumble', help: 'Light buzz on catches, strong on crashes', type: 'toggle' },
    { key: 'offset', label: 'Audio sync', help: 'Plus if orbs arrive after the beat', type: 'range', min: -300, max: 300, step: 5 },
  ];

  const launch = el('button', { class: 'launch', title: 'YouSurf (Alt+Shift+G)', onclick: () => openGame() }, el('span', { class: 'orb' }), 'Surf');
  const art = el('div', { class: 'art' });
  const canvas = el('canvas');
  const gearBtn = el('button', { class: 'btn gear', title: 'Settings (O)', text: '⚙', onclick: () => togglePanel() });
  const closeBtn = el('button', { class: 'btn close', title: 'Close (Esc)', text: '✕', onclick: () => closeGame() });
  const panel = el('div', { class: 'panel', hidden: '' });
  const gateMsg = el('p');
  const gateBtn = el('button', { class: 'go', text: 'Start', onclick: () => begin() });
  const gate = el('div', { class: 'gate', hidden: '' }, gateMsg, gateBtn);
  const toastEl = el('div', { class: 'toast', hidden: '' });
  // Title screen: pick a mode, then start (the click also unlocks audio).
  const modeCards = Object.entries(MODES).map(([key, m]) =>
    el('button', { class: 'mode', 'data-mode': key, onclick: () => setSetting('mode', key) }, el('b', { text: m.label }), el('span', { text: m.hint }))
  );
  const nowEl = el('div', { class: 'now' });
  const title = el(
    'div',
    { class: 'title', hidden: '' },
    el('div', { class: 'logo' }, el('span', { class: 'orb' }), 'YouSurf'),
    el('div', { class: 'tag', text: 'Surf the song you are listening to' }),
    el('div', { class: 'modes' }, ...modeCards),
    el('button', { class: 'go', text: 'Start surfing', onclick: () => begin() }),
    nowEl,
    el('div', { class: 'sub', text: 'Enter or A to start  ·  ← → mode  ·  O settings  ·  Esc close' })
  );
  const result = el('div', { class: 'result', hidden: '' });
  const overlay = el('div', { class: 'overlay', hidden: '' }, art, canvas, title, gate, result, panel, el('div', { class: 'bar' }, gearBtn, closeBtn), toastEl);

  const host = el('div', { id: 'yousurf-root' });
  const root = host.attachShadow({ mode: 'open' });
  root.append(style, launch, overlay);
  document.documentElement.append(host);

  canvas.addEventListener('pointermove', (e) => game && settings.mouse && game.pointer(e.clientX, e.clientY));

  let toastTimer = 0;
  function toast(text, ms = 4000) {
    toastEl.textContent = text;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toastEl.hidden = true), ms);
  }

  function showGate(text, button) {
    gateMsg.textContent = text;
    gateBtn.textContent = button;
    gate.hidden = false;
  }

  function fitToPlayerBar() {
    const bar = document.querySelector('ytmusic-player-bar');
    const h = bar ? bar.getBoundingClientRect().height : 0;
    overlay.style.setProperty('--bar', `${Math.round(h) || 72}px`);
  }

  // ---- settings -------------------------------------------------------------

  function applySettings() {
    const m = MODES[settings.mode] ? settings.mode : 'chill';
    const base = MODES[m];
    // Note density: a higher threshold and longer gaps mean fewer notes.
    const dens = { few: { dk: 0.45, gap: 1.4 }, normal: { dk: 0, gap: 1 }, many: { dk: -0.35, gap: 0.75 } }[settings.density] || { dk: 0, gap: 1 };
    Object.assign(engine.config, {
      k: base.k + dens.dk,
      minGap: base.minGap * dens.gap,
      bandGap: base.bandGap * Math.max(1, dens.gap),
    });
    if (game) {
      game.setOptions(settings, m);
      game.offset = settings.offset;
    }
    art.hidden = !settings.art;
    for (const c of modeCards) c.classList.toggle('on', c.dataset.mode === m);
    if (!panel.hidden) renderPanel();
  }

  function setSetting(key, value) {
    settings[key] = value;
    applySettings();
    save({ settings });
  }

  function nudgeOffset(d) {
    setSetting('offset', Math.round(Math.max(-0.3, Math.min(0.3, settings.offset + d)) * 1000) / 1000);
    if (game && engine.ctx) game.offsetShownUntil = engine.ctx.currentTime + 1.5;
  }

  // ---- settings panel ---------------------------------------------------------

  function renderPanel() {
    const scrollTop = panel.scrollTop;
    const rows = [];
    for (const item of SCHEMA) {
      if (item.section) {
        rows.push(el('div', { class: 'sec', text: item.section }));
        continue;
      }
      const help = typeof item.help === 'function' ? item.help() : item.help;
      const lbl = el('div', { class: 'lbl' }, item.label, ...(help ? [el('small', { text: help })] : []));
      const v = settings[item.key];
      if (item.type === 'toggle') {
        const sw = el('button', { class: `switch${v ? ' on' : ''}`, 'aria-pressed': String(!!v), title: item.label });
        sw.addEventListener('click', () => setSetting(item.key, !settings[item.key]));
        rows.push(el('div', { class: 'row' }, lbl, sw));
      } else if (item.type === 'seg') {
        const seg = el(
          'div',
          { class: 'seg' },
          ...item.options.map(([val, text]) => {
            const b = el('button', { class: v === val ? 'on' : '', text });
            b.addEventListener('click', () => setSetting(item.key, val));
            return b;
          })
        );
        rows.push(el('div', { class: 'row stack' }, lbl, seg));
      } else if (item.type === 'range') {
        const ms = Math.round(v * 1000);
        const out = el('output', { text: `${ms > 0 ? '+' : ''}${ms} ms` });
        const input = el('input', { type: 'range', min: item.min, max: item.max, step: item.step, value: ms });
        input.addEventListener('input', () => {
          const n = Number(input.value);
          out.textContent = `${n > 0 ? '+' : ''}${n} ms`;
          settings.offset = n / 1000;
          if (game) game.offset = settings.offset;
        });
        input.addEventListener('change', () => save({ settings }));
        rows.push(el('div', { class: 'row stack' }, lbl, el('div', { class: 'range' }, input, out)));
      }
    }
    rows.push(el('div', { class: 'sec', text: 'Keys' }));
    rows.push(
      el(
        'div',
        { class: 'keys' },
        el('b', { text: '← →' }), ' or ', el('b', { text: 'A D' }), ': lane · ', el('b', { text: '1 2 3' }), ': jump to lane', el('br'),
        el('b', { text: '↑ W Space' }), ': jump, hold to fly · ', el('b', { text: '↓ S' }), ': land', el('br'),
        el('b', { text: '[ ]' }), ': sync · ', el('b', { text: 'O' }), ': settings · ', el('b', { text: 'Esc' }), ': close'
      )
    );
    rows.push(el('div', { class: 'sec', text: 'Gamepad' }));
    rows.push(
      el(
        'div',
        { class: 'keys' },
        el('b', { text: 'Left stick / D-pad' }), ': lane', el('br'),
        el('b', { text: 'A, RT, D-pad ↑, stick ↑' }), ': jump, hold to fly', el('br'),
        el('b', { text: 'B, D-pad ↓, stick ↓' }), ': land', el('br'),
        el('b', { text: 'LB RB' }), ': sync · ', el('b', { text: 'Start' }), ': settings · ', el('b', { text: 'Back' }), ': close', el('br'),
        el('span', { text: padName() ? `Connected: ${padName()}` : 'Press any button on your gamepad to connect it.' })
      )
    );
    const reset = el('button', { class: 'btn reset', text: 'Reset to defaults' });
    reset.addEventListener('click', () => {
      Object.assign(settings, DEFAULTS);
      applySettings();
      save({ settings });
      toast('Settings reset', 1500);
    });
    rows.push(reset);
    panel.replaceChildren(...rows);
    panel.scrollTop = scrollTop;
  }

  function togglePanel(show = panel.hidden) {
    panel.hidden = !show;
    gearBtn.classList.toggle('on', show);
    if (show) renderPanel();
  }

  // ---- gamepad ------------------------------------------------------------------

  const pad = { prev: {}, stick: false, raf: 0, index: -1 };

  function activePad() {
    const list = navigator.getGamepads ? navigator.getGamepads() : [];
    const byIndex = pad.index >= 0 ? list[pad.index] : null;
    if (byIndex && byIndex.connected) return byIndex;
    for (const gp of list) if (gp && gp.connected) return gp;
    return null;
  }

  function padName() {
    const gp = activePad();
    return gp ? gp.id.replace(/\s*\(.*\)\s*$/, '') || 'Gamepad' : '';
  }

  /** Polls the gamepad every frame while the game is open. Standard mapping. */
  function pollPad() {
    pad.raf = requestAnimationFrame(pollPad);
    if (!isOpen || !game) return;
    const gp = activePad();
    if (!gp) return;
    const pressed = (i) => !!(gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.5));
    // Returns true only on the frame the input goes down.
    const down = (name, isDown) => {
      const was = pad.prev[name];
      pad.prev[name] = isDown;
      return isDown && !was;
    };
    const ax = gp.axes[0] || 0;
    const ay = gp.axes[1] || 0;

    if (!title.hidden) {
      // Title screen: pick a mode and start.
      if (down('left', pressed(14) || ax < -0.6)) cycleMode(-1);
      if (down('right', pressed(15) || ax > 0.6)) cycleMode(1);
      if (down('a', pressed(0))) begin();
      if (down('start', pressed(9))) togglePanel();
      if (down('back', pressed(8) || pressed(1))) closeGame();
      return;
    }
    if (!panel.hidden) {
      // Settings open: the ship stays put.
      if (down('start', pressed(9) || pressed(1))) togglePanel(false);
      if (down('back', pressed(8))) closeGame();
      return;
    }
    if (down('y', pressed(3))) setPaused(!paused);

    if (down('left', pressed(14))) game.move(-1);
    if (down('right', pressed(15))) game.move(1);
    if (Math.abs(ax) > 0.25) {
      game.analog(ax);
      pad.stick = true;
    } else if (pad.stick) {
      pad.stick = false;
      game.analog(null);
    }

    const up = pressed(0) || pressed(7) || pressed(12) || ay < -0.6;
    if (up !== !!pad.prev.up) game.up(up);
    pad.prev.up = up;
    if (down('land', pressed(1) || pressed(13) || ay > 0.6)) game.land();

    if (down('start', pressed(9))) togglePanel();
    if (down('back', pressed(8))) closeGame();
    if (down('lb', pressed(4))) nudgeOffset(-0.01);
    if (down('rb', pressed(5))) nudgeOffset(0.01);
  }

  function rumble(kind) {
    if (!settings.rumble) return;
    const gp = activePad();
    const act = gp && gp.vibrationActuator;
    if (!act || !act.playEffect) return;
    const fx = {
      hit: { duration: 35, weakMagnitude: 0.3, strongMagnitude: 0 },
      milestone: { duration: 120, weakMagnitude: 0.5, strongMagnitude: 0.3 },
      crash: { duration: 200, weakMagnitude: 0.4, strongMagnitude: 0.9 },
    }[kind];
    if (fx) act.playEffect('dual-rumble', { startDelay: 0, ...fx }).catch(() => {});
  }

  function onPadConnected(gp) {
    pad.index = gp.index;
    if (game) {
      game.gamepad = true;
      if (engine.ctx) game.padHintUntil = engine.ctx.currentTime + 8;
    }
    if (isOpen) toast(`🎮 ${padName()} connected`, 2500);
    if (!panel.hidden) renderPanel();
  }

  window.addEventListener('gamepadconnected', (e) => onPadConnected(e.gamepad));
  window.addEventListener('gamepaddisconnected', (e) => {
    if (e.gamepad.index === pad.index) pad.index = -1;
    if (!activePad() && game) game.gamepad = false;
    if (isOpen) toast('🎮 Gamepad disconnected', 2000);
    if (!panel.hidden) renderPanel();
  });

  // Clicking a control must not leave focus on it, or Space would "click" it again.
  panel.addEventListener('click', () => {
    if (root.activeElement && root.activeElement.tagName === 'BUTTON') root.activeElement.blur();
  });

  // ---- open / close -----------------------------------------------------------

  async function openGame() {
    if (isOpen) return;
    isOpen = true;
    fitToPlayerBar();
    overlay.hidden = false;
    launch.hidden = true;
    if (!game) {
      game = new Game(canvas, engine);
      game.onFx = rumble;
    }
    game.gamepad = !!activePad();
    applySettings();
    cancelAnimationFrame(pad.raf);
    pad.prev = {};
    pad.raf = requestAnimationFrame(pollPad);
    game.song = song;
    game.best = song ? bests[song.key] || 0 : 0;
    showTitle();
  }

  function showTitle() {
    game.stop();
    game.g.clearRect(0, 0, canvas.width, canvas.height);
    const best = song ? bests[song.key] || 0 : 0;
    nowEl.replaceChildren(
      ...(song
        ? ['Now playing ', el('b', { text: song.title }), song.artist ? ` · ${song.artist}` : '', best ? ` · best ${best.toLocaleString()}` : '']
        : ['Start any song on YouTube Music, then press Start.'])
    );
    title.hidden = false;
  }

  function cycleMode(d) {
    const keys = Object.keys(MODES);
    const i = keys.indexOf(settings.mode);
    setSetting('mode', keys[(i + d + keys.length) % keys.length]);
  }

  async function begin() {
    if (!isOpen) return;
    title.hidden = true;
    gate.hidden = true;
    let running = false;
    try {
      running = await engine.prepare();
    } catch (e) {
      return showGate(`Audio couldn't start: ${e.message}`, 'Try again');
    }
    if (!isOpen) return;
    if (!running) return showGate('Chrome needs one click before the game can play audio.', 'Start');
    try {
      engine.attach();
    } catch (e) {
      if (e.message === 'NO_MEDIA') return showGate('Start any song on YouTube Music first.', 'Try again');
      return showGate(
        "Can't connect to the player. Another extension (an equalizer or volume booster) may already control this tab's audio. Turn it off and reload the page.",
        'Try again'
      );
    }
    engine.setDelayed(true);
    engine.startAnalysis(
      (n) => game.addNote(n),
      (f) => game.addFrame(f)
    );
    game.start();
  }

  function closeGame() {
    if (!isOpen) return;
    isOpen = false;
    const wasPaused = paused;
    if (paused) {
      paused = false;
      if (game) game.paused = false;
      engine.ctx.resume().catch(() => {});
    }
    if (game && game.running) {
      recordBest(song);
      game.stop();
    }
    engine.stopAnalysis();
    engine.setDelayed(false, wasPaused);
    title.hidden = true;
    hideResult();
    togglePanel(false);
    cancelAnimationFrame(pad.raf);
    overlay.hidden = true;
    gate.hidden = true;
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

  async function setPaused(on) {
    if (!isOpen || !game || !game.running || on === paused) return;
    paused = on;
    game.paused = on;
    const v = engine.video;
    if (on) {
      if (v && !v.paused) v.pause();
      await engine.ctx.suspend().catch(() => {});
    } else {
      await engine.ctx.resume().catch(() => {});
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
      pauseTimer = setTimeout(() => {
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

  function gradeOf(acc) {
    if (acc >= 95) return ['S', '#ffd166'];
    if (acc >= 85) return ['A', '#5ee7ff'];
    if (acc >= 70) return ['B', '#ff5fa2'];
    if (acc >= 50) return ['C', '#c9b8ff'];
    return ['D', 'rgba(255,255,255,.75)'];
  }

  function showResult(s, isBest) {
    const acc = game.total ? Math.round((game.hits / game.total) * 100) : 100;
    const [letter, color] = gradeOf(acc);
    const stat = (v, label) => el('div', {}, el('b', { text: v }), el('span', { text: label }));
    const grade = el('div', { class: 'grade', text: letter });
    grade.style.color = color;
    grade.style.textShadow = `0 0 30px ${color}`;
    result.replaceChildren(
      grade,
      el('div', { class: 'rsong', text: s.title }),
      el('div', { class: 'rart', text: s.artist || '' }),
      el('div', { class: 'stats' }, stat(game.score.toLocaleString(), 'score'), stat(`${acc}%`, 'accuracy'), stat(String(game.maxCombo), 'best combo')),
      ...(isBest ? [el('div', { class: 'newbest', text: 'New best!' })] : [])
    );
    // Restart the pop animation.
    result.hidden = true;
    void result.offsetWidth;
    result.hidden = false;
    clearTimeout(resultTimer);
    resultTimer = setTimeout(hideResult, 7000);
  }

  function hideResult() {
    clearTimeout(resultTimer);
    result.hidden = true;
  }

  // ---- songs and best scores ----------------------------------------------------

  function readSong() {
    let title = '';
    let artist = '';
    let artUrl = '';
    const md = navigator.mediaSession && navigator.mediaSession.metadata;
    if (md && md.title) {
      title = md.title;
      artist = md.artist || '';
      if (md.artwork && md.artwork.length) artUrl = md.artwork[md.artwork.length - 1].src;
    } else {
      const bar = document.querySelector('ytmusic-player-bar');
      title = bar?.querySelector('.title')?.textContent?.trim() || '';
      artist = bar?.querySelector('.byline')?.textContent?.split('•')[0]?.trim() || '';
      artUrl = bar?.querySelector('img')?.src || '';
    }
    return title ? { key: `${title}|${artist}`, title, artist, art: artUrl } : null;
  }

  function paintArt() {
    art.style.backgroundImage = song && song.art ? `url("${song.art.replace(/"/g, '%22')}")` : 'none';
  }

  /** Saves the score if it beats the best for this song. Returns true when it did. */
  function recordBest(s) {
    if (!game || !s || !game.score) return false;
    const isBest = game.score > (bests[s.key] || 0);
    if (isBest) {
      bests[s.key] = game.score;
      save({ bests });
    }
    return isBest;
  }

  function switchSong(prev) {
    if (!game) return;
    if (game.running && prev) {
      const isBest = recordBest(prev);
      if (game.total >= 10) showResult(prev, isBest);
    }
    if (!title.hidden) showTitle();
    game.resetScore();
    game.song = song;
    game.best = song ? bests[song.key] || 0 : 0;
  }

  setInterval(() => {
    const s = readSong();
    const key = s ? s.key : '';
    if (key === (song ? song.key : '')) {
      if (s && s.art !== song.art) {
        song.art = s.art;
        paintArt();
      }
    } else {
      const prev = song;
      song = s;
      paintArt();
      // The game hears music LOOKAHEAD seconds late, so the old song is still playing for a bit.
      if (isOpen && prev) setTimeout(() => switchSong(prev), L * 1000);
      else switchSong(prev);
    }
    if (isOpen && engine.ctx && engine.ctx.state === 'running' && gate.hidden) {
      try {
        engine.attach(); // YouTube Music might swap the <video> element
      } catch {}
    }
  }, 1000);

  // ---- input ----------------------------------------------------------------------

  window.addEventListener(
    'keydown',
    (e) => {
      if (!isOpen || e.ctrlKey || e.metaKey || e.altKey) return;
      // e.code, so it works on any keyboard layout.
      const k = e.code;
      // Let a focused slider in the settings use its own arrow keys.
      const target = e.composedPath()[0];
      if (target && target.tagName === 'INPUT' && k.startsWith('Arrow')) return;
      let handled = true;
      if (!title.hidden) {
        if (k === 'Enter' || k === 'Space' || k === 'NumpadEnter') begin();
        else if (k === 'ArrowLeft' || k === 'KeyA') cycleMode(-1);
        else if (k === 'ArrowRight' || k === 'KeyD') cycleMode(1);
        else if (k === 'Escape') {
          if (!panel.hidden) togglePanel(false);
          else closeGame();
        } else if (k === 'KeyO') togglePanel();
        else handled = false;
      } else if (k === 'KeyP') setPaused(!paused);
      else if (/^(Digit|Numpad)[123]$/.test(k)) game && game.lane(Number(k.slice(-1)) - 1);
      else if (k === 'ArrowLeft' || k === 'KeyA') game && game.move(-1);
      else if (k === 'ArrowRight' || k === 'KeyD') game && game.move(1);
      else if (k === 'ArrowUp' || k === 'KeyW' || k === 'Space') game && !e.repeat && game.up(true);
      else if (k === 'ArrowDown' || k === 'KeyS') game && game.land();
      else if (k === 'Escape') {
        if (!panel.hidden) togglePanel(false);
        else closeGame();
      } else if (k === 'KeyO') togglePanel();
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
      if (!isOpen || !title.hidden) return;
      const k = e.code;
      if (k === 'ArrowUp' || k === 'KeyW' || k === 'Space') {
        if (game) game.up(false);
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    true
  );

  window.addEventListener('resize', () => isOpen && fitToPlayerBar());

  try {
    chrome.runtime.onMessage.addListener((m, _sender, sendResponse) => {
      if (m && m.type === 'ys-toggle') {
        toggle();
        sendResponse({ ok: true });
      }
    });
  } catch {}
})();
