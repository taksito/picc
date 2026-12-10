import http from 'node:http';
import { readFile } from 'node:fs/promises';
const publicFiles = new Set(['index.html', 'app.js', 'api.js', 'config.js', 'rank.js', 'sw.js', 'manifest.json', 'icon.svg']);
const types = { html: 'text/html', js: 'application/javascript', json: 'application/json', svg: 'image/svg+xml' };
http.createServer(async (req, res) => {
  const name = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html';
  if (!publicFiles.has(name)) { res.writeHead(404).end(); return; }
  try { res.writeHead(200, { 'Content-Type': types[name.split('.').pop()] }); res.end(await readFile(name)); }
  catch { res.writeHead(404).end(); }
}).listen(4173, '127.0.0.1');
