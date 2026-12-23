// Dev only: makes the Chrome Web Store images in docs/chrome-web-store/assets from the demo page (npm run dev:demo).
// Usage: npm run store:assets                captures the game, then composes the images
//        npm run store:assets -- --only menu captures one scene again (see SCENES)
//        npm run store:assets -- --compose   composes again from the last capture
// Needs a Playwright Chromium: npx playwright-core install chromium
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const raw = join(root, '.artifacts/store-raw');
const out = join(root, 'docs/chrome-web-store/assets');
const URL_ = 'http://127.0.0.1:5918/';
const BAR = 72; // the demo page's player bar, cut off
const launch = { executablePath: process.env.CHROME_PATH || undefined, channel: process.env.CHROME_PATH ? undefined : 'chromium' };

/** `cx`: where the middle of the road ends up in the picture, so that the text gets the left side. */
const SCENES = [
  { name: 'city', w: 1280, h: 800, cx: 860, wait: 21000, shots: 3, settings: { world: 'city', mode: 'hard', hull: 'manta', paint: 'steel' } },
  { name: 'insane', w: 1280, h: 800, cx: 860, wait: 33000, shots: 3, settings: { world: 'cosmos', mode: 'insane', hull: 'halo' } },
  { name: 'portal', w: 1280, h: 800, cx: 850, portal: true, settings: { world: 'auto', mode: 'medium' } },
  { name: 'menu', w: 1000, h: 640, cx: 500, menu: true, settings: { world: 'sunset', mode: 'medium', hull: 'talon' } },
  { name: 'clouds', w: 1280, h: 800, cx: 860, wait: 21000, shots: 3, settings: { world: 'clouds', mode: 'medium', hull: 'biplane' } },
  { name: 'marquee', w: 1400, h: 560, cx: 985, wait: 21000, shots: 3, settings: { world: 'aurora', mode: 'hard', hull: 'needle' } },
];
/** The captured frame each picture uses. */
const PICK = { city: 0, insane: 2, clouds: 0, marquee: 1, portal: 0, menu: 0 };

async function capture() {
  mkdirSync(raw, { recursive: true });
  const server = spawn(process.execPath, [join(root, 'dev/demo.js')], { stdio: 'ignore' });
  const browser = await chromium.launch({ ...launch, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const scene = async ({ name, w, h, cx, wait, shots = 1, settings, menu, portal }) => {
    const vw = Math.max(w, cx * 2);
    const page = await (await browser.newContext({ viewport: { width: vw, height: h + BAR } })).newPage();
    await page.goto(URL_);
    await page.evaluate((s) => localStorage.setItem('yousurf-dev', JSON.stringify({ settings: { hints: false, ...s } })), settings);
    await page.reload();
    await page.addStyleTag({ content: 'ytmusic-player-bar{height:0!important;overflow:hidden;padding:0!important}' });
    await page.evaluate(() => {
      document.querySelector('video').play();
      document.querySelector('#yousurf-dev').shadowRoot.querySelector('.launch').click();
    });
    await page.waitForTimeout(3000);
    const shot = (i) => page.screenshot({ path: join(raw, `${name}-${i}.png`), clip: { x: vw / 2 - cx, y: 0, width: w, height: h } });
    if (menu) await shot(0);
    else {
      await page.keyboard.press('Enter');
      if (portal) {
        await page.waitForTimeout(12000);
        await page.evaluate(() => document.querySelector('.next-button').click());
        await page.waitForTimeout(1200);
        await page.keyboard.press('ArrowLeft');
        await page.waitForTimeout(1000);
        await shot(0);
      } else {
        await page.waitForTimeout(300);
        await page.evaluate(() => (window.__ysState.auto = true));
        await page.waitForTimeout(wait);
        for (let i = 0; i < shots; i++) {
          await shot(i);
          await page.waitForTimeout(2200);
        }
      }
    }
    await page.close();
    console.log('captured', name);
  };
  try {
    for (let i = 0; ; i++) {
      if (await fetch(URL_).then((r) => r.ok, () => false)) break;
      if (i > 50) throw new Error('the demo page did not start');
      await new Promise((r) => setTimeout(r, 200));
    }
    // Two groups: more games at once make the frame rate drop.
    const at = process.argv.indexOf('--only');
    const list = at < 0 ? SCENES : SCENES.filter((s) => s.name === process.argv[at + 1]);
    await Promise.all(list.slice(0, 3).map(scene));
    await Promise.all(list.slice(3).map(scene));
  } finally {
    await browser.close();
    server.kill();
  }
}

const font = readFileSync(join(root, 'src/ui/font.ts'), 'utf8').match(/LATIN = '([^']+)'/)[1];
const img = (n, frame = PICK[n]) => pathToFileURL(join(raw, `${n}-${frame}.png`)).href;
const icon = pathToFileURL(join(root, 'public/icon/128.png')).href;
const mark = '<span class="mark"><i style="background:#ff5fa2"></i><i style="background:#5ee7ff"></i><i style="background:#ffd166"></i></span>';

const css = `
@font-face{font-family:U;src:url(data:font/woff2;base64,${font}) format('woff2');font-weight:200 900}
*{box-sizing:border-box;margin:0}
body{width:100vw;height:100vh;overflow:hidden;position:relative;background:#070b1a;color:#fff;font-family:"Segoe UI Variable Display","Segoe UI",system-ui,sans-serif}
.bg{position:absolute;inset:0;width:100%;height:100%}
.shade{position:absolute;inset:0;background:linear-gradient(90deg,var(--d) 24%,color-mix(in srgb,var(--d) 82%,transparent) 38%,transparent 60%)}
.copy{position:absolute;left:64px;top:0;bottom:0;width:470px;display:flex;flex-direction:column;justify-content:center}
.brand{display:flex;align-items:center;gap:.3em;font:800 30px/1 U;letter-spacing:-.04em;margin-bottom:38px}
.mark{display:inline-flex;gap:.14em;transform:skewX(-18deg)}.mark i{width:.17em;height:.7em;border-radius:.03em}
.eyebrow{font-size:15px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--a);margin-bottom:18px}
h1{font:800 46px/1.1 U;letter-spacing:-.045em;margin-bottom:22px}h1 em{font-style:normal;color:var(--a)}
.lead{font-size:20px;line-height:1.5;color:#d3d9ea;margin-bottom:26px;max-width:365px}
ul{list-style:none;padding:0;display:grid;gap:12px}
li{font-size:18px;line-height:1.4;font-weight:600;display:flex;gap:12px}
li::before{content:"";flex:none;width:22px;height:22px;margin-top:2px;border-radius:7px;background:var(--a) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%230b1022' stroke-width='3.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12.5l4.5 4.5L19 7.5'/%3E%3C/svg%3E") center/15px no-repeat}
.win{position:absolute;border-radius:18px;box-shadow:0 0 0 1px #ffffff26,0 30px 80px #000a}
`;
const page = (body, dark, accent) => `<!doctype html><meta charset="utf-8"><style>${css}body{--d:${dark};--a:${accent}}</style>${body}`;
const copy = ({ eyebrow, h1, lead, items }) =>
  `<div class="copy">${eyebrow ? `<div class="eyebrow">${eyebrow}</div>` : `<div class="brand">${mark}YouSurf</div>`}<h1>${h1}</h1><p class="lead">${lead}</p><ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul></div>`;
const full = (name, dark, accent, text) => page(`<img class="bg" src="${img(name)}"><div class="shade"></div>${copy(text)}`, dark, accent);

const pictures = () => ({
  'en/screenshot-01-surf-the-song': [1280, 800, full('city', '#0a0d24', '#ffb36b', {
    h1: 'Surf the song<br>you are <em>playing.</em>',
    lead: 'YouSurf turns the music in your YouTube Music tab into a 3D road, live.',
    items: ['Gems land on the beat', 'The road climbs and dives with the music', 'Every song is a new track'],
  })],
  'en/screenshot-02-calm-to-insane': [1280, 800, full('insane', '#12061f', '#5fe3c4', {
    eyebrow: 'Four levels',
    h1: 'From calm<br>to <em>Insane.</em>',
    lead: 'Cruise on Easy, or catch every single sound of the song on Insane.',
    items: ['Combos up to ×8', 'Speed rushes, tunnels and glides', 'A best score for every song'],
  })],
  'en/screenshot-03-rate-at-the-portal': [1280, 800, full('portal', '#2a1010', '#7ff0a8', {
    eyebrow: 'Song portals',
    h1: 'Like it?<br><em>Fly left.</em>',
    lead: 'Each new song opens a portal. Pick a side to rate the one that just ended.',
    items: ['Left to like, right to dislike', 'Straight on to do nothing', 'Can be turned off'],
  })],
  'en/screenshot-04-worlds-and-ships': [1280, 800, page(
    `<img class="bg" src="${img('menu')}" style="filter:blur(40px) brightness(.35);transform:scale(1.2)">
    <img class="win" src="${img('insane')}" style="width:760px;left:610px;top:36px;transform:rotate(4deg);filter:brightness(.8)">
    <img class="win" src="${img('menu')}" style="width:720px;left:520px;top:290px">
    ${copy({ eyebrow: 'Worlds and ships', h1: 'Make it<br><em>yours.</em>', lead: 'Pick a world, a ship, its paint and its lights.', items: ['5 worlds', '8 ships and 4 cars that<br>move with the music', 'Or press Watch<br>and just enjoy it'] })}`, '#1c1018', '#ffc46b')],
  'en/screenshot-05-your-controls': [1280, 800, full('clouds', '#0d2347', '#ffd166', {
    eyebrow: 'Your controls, your data',
    h1: 'Keys, mouse<br>or <em>gamepad.</em>',
    lead: 'Play the way you like. Scores and settings stay on your device.',
    items: ['Change any lane or jump key', 'No account, no ads', 'No tracking'],
  })],
  'en/promo-marquee-1400x560': [1400, 560, page(
    `<img class="bg" src="${img('marquee')}"><div class="shade"></div><div class="copy" style="left:76px;width:600px"><div class="brand" style="font-size:78px;margin-bottom:30px">${mark}YouSurf</div><h1 style="font-size:34px;line-height:1.3;font-weight:600;margin:0">Surf the song<br>you are <em>playing.</em></h1></div>`, '#061a30', '#4ff0a8')],
  'en/promo-small-440x280': [440, 280, page(
    `<img class="bg" src="${img('insane', 1)}" style="width:680px;height:425px;left:-237px;top:-75px"><div style="position:absolute;inset:0;background:linear-gradient(180deg,#12061f 14%,#12061f00 58%)"></div><div class="brand" style="position:absolute;left:26px;top:26px;font-size:50px">${mark}YouSurf</div>`, '#12061f', '#5fe3c4')],
  'store-icon-128': [128, 128, `<!doctype html><style>*{margin:0}</style><img src="${icon}" style="position:absolute;left:16px;top:16px;width:96px;height:96px">`, true],
});

async function compose() {
  mkdirSync(join(out, 'en'), { recursive: true });
  const browser = await chromium.launch(launch);
  try {
    await Promise.all(Object.entries(pictures()).map(async ([name, [width, height, html, transparent]]) => {
      // Local images only load in a page that is a local file itself.
      const tmp = join(raw, `${name.replace('/', '-')}.html`);
      writeFileSync(tmp, html);
      const p = await browser.newPage({ viewport: { width, height } });
      await p.goto(pathToFileURL(tmp).href);
      await p.evaluate(() => document.fonts.ready);
      await p.screenshot({ path: join(out, `${name}.png`), omitBackground: !!transparent });
      rmSync(tmp);
    }));
  } finally {
    await browser.close();
  }
}

if (!process.argv.includes('--compose')) await capture();
await compose();
