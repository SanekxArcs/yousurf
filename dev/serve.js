// Dev only: serves the content scripts as one bundle so they can be injected into a page for testing.
const http = require('http');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
http
  .createServer((req, res) => {
    const files = ['src/audio.js', 'src/game.js', 'src/overlay.js'];
    const body = files.map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n;\n');
    res.writeHead(200, { 'Content-Type': 'text/javascript', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
    res.end(body.replace("id: 'yousurf-root'", "id: 'yousurf-dev'"));
  })
  .listen(5917, '127.0.0.1', () => console.log('bundle on http://127.0.0.1:5917/'));
