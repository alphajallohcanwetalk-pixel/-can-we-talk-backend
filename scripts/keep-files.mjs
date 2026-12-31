/* First publishing step: the website carries its own copy of the public pictures, films and audio.
 *
 * They are uploaded to Supabase Storage, whose free plan allows 5 GB of downloads a month. One film is
 * 20 to 40 MB, so a good week of visitors would use that up and Supabase could close the whole project.
 * GitHub Pages has room for this (100 GB a month, a site of up to 1 GB), so each published file is
 * fetched from Supabase once, kept in a cache between publishings, and served from /files/.
 *
 * Writes <dist>/files/... and the list <dist>/files/list.json that build-pages.mjs puts into the page.
 * A file that is not on the list (uploaded since the last publishing) is still read from Supabase, so a
 * failure here never breaks a picture.
 *
 * Usage: node scripts/keep-files.mjs dist
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API = process.env.API_URL || 'https://can-we-talk-backend.onrender.com';
const STORE = process.env.STORE_URL || 'https://ppojnjgzrolzjmtblgwf.supabase.co/storage/v1';
export const WIDTHS = [320, 640, 1100, 1800];
const MB = 1024 * 1024, MOST_EACH = 95 * MB, MOST_ALL = 800 * MB;   // GitHub refuses files over 100 MB and sites over 1 GB

// The public files named anywhere in an answer of the API. The text comes from staff, so only plain paths.
export function filesIn(text) {
  const found = String(text).matchAll(/\/storage\/v1\/object\/public\/((?:covers|media)\/[^\s"'\\?#<>()]+)/g);
  return [...new Set([...found].map((m) => m[1]))].filter((p) => !p.split('/').includes('..') && /^[\w./%()+,@~-]+$/.test(p));
}
export const isPicture = (p) => /\.(jpe?g|png|webp|gif|avif)$/i.test(p);
export const isSound = (p) => /\.(mp4|webm|mov|m4v|mp3|m4a|aac|ogg|wav)$/i.test(p);
export const safe = (p) => p.replace(/[^\w./-]/g, '_');   // the page makes the same name (keptFile in app.html)

async function get(url, options = {}, tries = 3) {
  for (let n = 1; ; n += 1) {
    try {
      const res = await fetch(url, { ...options, signal: AbortSignal.timeout(180000) });
      if (!res.ok) throw new Error(`answered ${res.status}`);
      return res;
    } catch (error) {
      if (n >= tries) throw error;
      await new Promise((r) => setTimeout(r, Number(process.env.RETRY_MS ?? 20000)));
    }
  }
}

async function main(dist) {
  const cache = process.env.FILES_CACHE || '.media-cache', out = path.join(dist, 'files');
  await fs.mkdir(cache, { recursive: true });
  let text = '', away = false;
  for (const what of ['books', 'essays', 'gallery', 'events', 'posts', 'settings']) {
    text += await get(`${API}/api/${what}`, {}, 10).then((r) => r.text()).catch((e) => (console.log(`${what}: ${e.message}`), away = true, ''));
  }
  // The API did not answer (it restarts on the same push): the files of the last publishing stay.
  const last = path.join(cache, 'list.json');
  if (away) text += JSON.parse(await fs.readFile(last, 'utf8').catch(() => '[]')).map((p) => ` /storage/v1/object/public/${p} `).join('');
  const kept = [], wanted = new Set(['list.json']);
  let total = 0, fetched = 0;
  const one = async (name, url, accept) => {
    wanted.add(name);
    const file = path.join(cache, name);
    let size = await fs.stat(file).then((s) => s.size, () => 0);
    if (!size) {
      const res = await get(url, { headers: accept ? { accept } : {} }, 2);
      if (accept && !(res.headers.get('content-type') || '').includes('webp')) throw new Error('not sent as webp');
      if (Number(res.headers.get('content-length')) > MOST_EACH) { await res.body?.cancel(); throw new Error('too large for the site'); }
      const body = Buffer.from(await res.arrayBuffer());
      await fs.writeFile(file, body); size = body.length; fetched += 1;
    }
    if (total + size > MOST_ALL) throw new Error('the site is full');
    total += size;
    const to = path.join(out, name.replaceAll('+', '/'));
    await fs.mkdir(path.dirname(to), { recursive: true }); await fs.copyFile(file, to);
  };
  for (const p of filesIn(text)) {
    const flat = safe(p).replaceAll('/', '+');
    try {
      if (isPicture(p)) for (const w of WIDTHS) await one(`${flat}-${w}.webp`, `${STORE}/render/image/public/${p}?width=${w}&quality=72&resize=contain`, 'image/webp');
      else if (isSound(p)) await one(flat, `${STORE}/object/public/${p}`);
      else continue;
      kept.push(p);
    } catch (error) { console.log(`left at Supabase: ${p} (${error.message})`); }
  }
  // Files taken off the site leave the cache too, unless the API was away.
  if (kept.length && !away) for (const f of await fs.readdir(cache)) if (!wanted.has(f)) await fs.rm(path.join(cache, f), { force: true });
  await fs.mkdir(out, { recursive: true });
  for (const f of [path.join(out, 'list.json'), last]) await fs.writeFile(f, JSON.stringify(kept.sort()), 'utf8');
  if (process.env.GITHUB_OUTPUT) await fs.appendFile(process.env.GITHUB_OUTPUT, `fetched=${fetched}\n`);
  console.log(`${kept.length} files kept with the site, ${Math.round(total / MB)} MB, ${fetched} fetched now`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv[2] || 'dist');
