// Dev only: the game on a page of its own, with a made-up song, so it can be worked on without YouTube Music.
// Usage: npm run dev:demo, then open http://127.0.0.1:5918/ (the bundle is rebuilt on every reload).
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SR = 44100;
const BEAT = 60 / 112;

/** 96 beats: intro, groove, a quiet break, the drop, groove. Enough for the game to meet every kind of moment. */
function song() {
  const beats = 96;
  const n = Math.floor(beats * BEAT * SR);
  const out = new Float32Array(n);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const hz = (m) => 440 * 2 ** ((m - 69) / 12);
  const add = (beat, len, fn) => {
    const a = Math.floor(beat * BEAT * SR);
    for (let i = 0; i < len * SR && a + i < n; i++) out[a + i] += fn(i / SR);
  };
  const roots = [45, 41, 48, 43];
  for (let b = 0; b < beats; b++) {
    const quiet = b >= 44 && b < 52;
    const full = b >= 52 && b < 76;
    const r = roots[Math.floor(b / 4) % 4];
    if (b % 4 === 0) {
      for (const k of [12, 15 + (r === 45 ? 0 : 1), 19]) {
        add(b, BEAT * 4, (t) => 0.035 * (quiet ? 0.6 : 1) * Math.min(1, t * 6) * Math.sin(2 * Math.PI * hz(r + k) * t + 0.4 * Math.sin(2 * Math.PI * 5 * t)));
      }
    }
    if (quiet) continue;
    if (b >= 4) add(b, 0.3, (t) => 0.6 * Math.exp(-t * 11) * Math.sin(2 * Math.PI * (46 * t + 9 * (1 - Math.exp(-t * 28)))));
    if (b >= 8 && b % 2 === 1) add(b, 0.2, (t) => 0.22 * Math.exp(-t * 20) * rnd());
    for (const o of [0, 0.5, 0.75]) add(b + o, BEAT * 0.4, (t) => 0.16 * Math.exp(-t * 6) * Math.tanh(3 * Math.sin(2 * Math.PI * hz(r - 12) * t)));
    if (b >= 8) for (const o of full ? [0, 0.25, 0.5, 0.75] : [0.5]) add(b + o, 0.06, (t) => 0.09 * Math.exp(-t * 60) * rnd());
    if (b >= 16) {
      const arp = [24, 31, 27, 36][b % 4];
      for (const o of full ? [0, 0.5] : [0]) add(b + o, 0.3, (t) => 0.1 * Math.exp(-t * 9) * Math.sin(2 * Math.PI * hz(r + arp + o * 24) * t));
    }
  }
  const wav = Buffer.alloc(44 + n * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + n * 2, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(SR, 24);
  wav.writeUInt32LE(SR * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) wav.writeInt16LE(Math.round(Math.tanh(out[i]) * 32000), 44 + i * 2);
  return wav;
}

const COVER = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="300" height="300"><rect width="100" height="100" fill="#1f3b57"/><circle cx="50" cy="58" r="26" fill="#f2b45c"/><path d="M0 70l28-22 20 16 22-28 30 30v34H0z" fill="#0f2235"/></svg>`;
const PAGE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>YouSurf demo</title>
<style>body{margin:0;background:#0c0c0f;color:#ddd;font:14px system-ui}ytmusic-player-bar{position:fixed;left:0;right:0;bottom:0;height:72px;background:#1c1c20;display:flex;align-items:center;gap:14px;padding:0 20px;box-sizing:border-box}img{width:44px;height:44px;border-radius:4px}</style>
<video src="/song.wav" loop></video>
<div id="movie_player"></div><ytmusic-app></ytmusic-app>
<ytmusic-player-bar><button class="previous-button">Prev</button><button id="play">Play</button><button class="next-button">Next</button><img src="/cover.svg" alt=""><div><div class="title">Demo Sunrise</div><div class="byline">YouSurf Studio</div></div></ytmusic-player-bar>
<script>
const v=document.querySelector('video'),names=['Demo Sunrise','Second Wind','Night Drive','Cold Water'];let i=0;
// Stand-ins for the parts of YouTube Music that ratings go through; what was sent is kept in window.ratings.
window.ratings=[];
document.getElementById('movie_player').getVideoData=()=>({video_id:'demo-'+i});
document.querySelector('ytmusic-app').networkManager={fetch:async(path,body)=>{ratings.push([path,body.target.videoId]);console.log('rated',path,body.target.videoId)}};
const go=d=>{i=(i+d+names.length)%names.length;document.querySelector('.title').textContent=names[i];v.currentTime=0;v.play()};
// What YouTube Music does without Premium: the ad comes between two songs, under its own name.
window.playAd=(ms,linger=0)=>{const p=document.getElementById('movie_player');p.classList.add('ad-showing');go(1);document.querySelector('.title').textContent='Buy This Thing';setTimeout(()=>{p.classList.remove('ad-showing');setTimeout(()=>go(0),linger)},ms)};
document.getElementById('play').onclick=()=>v.paused?v.play():v.pause();
document.querySelector('.previous-button').onclick=()=>go(-1);document.querySelector('.next-button').onclick=()=>go(1);
</script><script src="/bundle.js"></script>`;

const wav = song();
createServer((req, res) => {
  const send = (type, body, code = 200) => {
    res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    res.end(body);
  };
  const path = (req.url || '/').split('?')[0];
  if (path === '/') return send('text/html', PAGE);
  if (path === '/cover.svg') return send('image/svg+xml', COVER);
  if (path === '/song.wav') {
    // Seeking needs range requests.
    const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
    const a = m ? Number(m[1]) : 0;
    const b = m && m[2] ? Number(m[2]) : wav.length - 1;
    res.writeHead(m ? 206 : 200, {
      'Content-Type': 'audio/wav', 'Accept-Ranges': 'bytes', 'Content-Length': b - a + 1,
      ...(m ? { 'Content-Range': `bytes ${a}-${b}/${wav.length}` } : {}),
    });
    return res.end(wav.subarray(a, b + 1));
  }
  if (path !== '/bundle.js') return send('text/plain', 'Not found', 404);
  try {
    execSync('npm run dev:bundle', { cwd: root, stdio: 'pipe' });
    send('text/javascript', readFileSync(join(root, 'dev/bundle.js')));
  } catch (e) {
    send('text/plain', String(e.stderr || e), 500);
  }
}).listen(5918, '127.0.0.1', () => console.log('demo on http://127.0.0.1:5918/'));
