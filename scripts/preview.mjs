// The built site on this computer, served as GitHub Pages serves it (/books is books.html, unknown addresses get
// 404.html, text is compressed). The live API is only read, through /__api, because it refuses other addresses.
// Usage: node scripts/preview.mjs dist 5600
import http from 'node:http';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.resolve(process.argv[2] || 'dist'), port = Number(process.argv[3] || 5600);
const API = 'https://can-we-talk-backend.onrender.com';
const TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', webmanifest: 'application/manifest+json', xml: 'application/xml', txt: 'text/plain', svg: 'image/svg+xml', webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png', ico: 'image/x-icon', woff2: 'font/woff2', mp4: 'video/mp4', mp3: 'audio/mpeg' };
const TEXT = new Set(['html', 'js', 'css', 'json', 'webmanifest', 'xml', 'txt', 'svg']);
const answers = new Map(), packed = new Map();
const isFile = (f) => existsSync(f) && statSync(f).isFile();

async function api(res, at) {
  if (!answers.has(at)) answers.set(at, fetch(API + at).then(async (r) => ({ status: r.status, type: r.headers.get('content-type') || 'application/json', body: Buffer.from(await r.arrayBuffer()) })));
  const a = await answers.get(at);
  if (a.status >= 429) answers.delete(at);
  res.writeHead(a.status, { 'content-type': a.type }).end(a.body);
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://local'), at = decodeURIComponent(url.pathname);
    if (at.startsWith('/__api/')) return req.method === 'GET' ? await api(res, at.slice(6) + url.search) : res.writeHead(204).end();
    let file = path.join(root, at.endsWith('/') ? at + 'index.html' : at), status = 200;
    if (!file.startsWith(root)) return res.writeHead(400).end();
    if (!isFile(file) && isFile(file + '.html')) file += '.html';
    if (!isFile(file)) { file = path.join(root, '404.html'); status = 404; }
    const kind = path.extname(file).slice(1), size = statSync(file).size;
    const head = { 'content-type': TYPE[kind] || 'application/octet-stream', 'cache-control': 'max-age=600', 'accept-ranges': 'bytes' };
    if (TEXT.has(kind)) {
      if (!packed.has(file)) packed.set(file, zlib.gzipSync(readFileSync(file, 'utf8').replaceAll(`"${API}"`, kind === 'js' ? '"/__api"' : `"${API}"`)));
      const body = packed.get(file);
      return res.writeHead(status, { ...head, 'content-encoding': 'gzip', 'content-length': body.length }).end(body);
    }
    const part = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
    const from = part ? Number(part[1]) : 0, to = part?.[2] ? Math.min(Number(part[2]), size - 1) : size - 1;
    res.writeHead(part ? 206 : status, { ...head, 'content-length': to - from + 1, ...(part ? { 'content-range': `bytes ${from}-${to}/${size}` } : {}) });
    createReadStream(file, { start: from, end: to }).pipe(res).on('error', () => {});
  } catch (error) { if (!res.headersSent) res.writeHead(500); res.end(String(error)); }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
