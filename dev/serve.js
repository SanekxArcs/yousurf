// Dev only: builds the game as one script and serves it, so it can be injected into a page for testing.
// Usage: npm run dev:serve, then inject http://127.0.0.1:5917/ (see README).
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
createServer((req, res) => {
  try {
    execSync('npm run dev:bundle', { cwd: root, stdio: 'pipe' });
    const body = readFileSync(join(root, 'dev/bundle.js'));
    res.writeHead(200, { 'Content-Type': 'text/javascript', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
    res.end(body);
  } catch (e) {
    res.writeHead(500, { 'Access-Control-Allow-Origin': '*' });
    res.end(String(e.stderr || e));
  }
}).listen(5917, '127.0.0.1', () => console.log('bundle on http://127.0.0.1:5917/'));
