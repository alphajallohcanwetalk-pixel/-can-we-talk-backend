// Publishing step for the site (run by .github/workflows/deploy-pages.yml).
//
// frontend/app.html stays one file to edit. From it this makes a page of its own for every address:
//   /  /books  /foundation  /events ...  /book/<id>  /essay/<id>   and 404.html for anything else
// Each page carries only its own words (the text of its books, essays and events already in it), its
// own title, description, preview picture and structured data, and the few style rules it needs to
// paint. Everything else comes after, in two files named after their content and kept by the browser:
//   app-<hash>.js   the script, with the other pages' markup inside (they are put back before it runs)
//   site-<hash>.css the whole stylesheet
// so a phone paints the page from one small file, and a search engine finds a different page at each address.
//
// The API may be asleep or restarting (Render redeploys on the same push), so it is asked for up to six
// minutes. If it never answers the publishing stops and the site that is live stays as it is.
//
// Usage: node scripts/build-pages.mjs frontend/app.html dist
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const API = process.env.API_URL || 'https://can-we-talk-backend.onrender.com';
const SITE = process.env.SITE_URL || 'https://canwetalkvoice.com';
const AUTHOR = { '@type': 'Person', '@id': `${SITE}/about#alpha-amadu-jalloh`, name: 'Alpha Amadu Jalloh', url: `${SITE}/about` };
const GROUP = { '@id': `${SITE}/#foundation` };

export const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
export const trim = (v, n) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 3).replace(/\s\S*$/, '')}...` : t; };
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 10);

// What each page says about itself in search results and when it is shared. Titles are in app.html (TITLE).
export const ABOUT = {
  home: 'Buy the books of Alpha Amadu Jalloh, or enter The Misfit Voice Foundation: human rights, peacebuilding, literature, culture and international events.',
  'books-catalog': "Buy Mr. President, Can We Talk? and Monopoly of Happiness by Alpha Amadu Jalloh. Printed and signed copies sent worldwide, audio essays and a Book Club.",
  essays: 'Independent commentary, essays, reports and creative writing by Alpha Amadu Jalloh on power, justice, Africa and everyday life. Free to read.',
  audio: "Alpha Amadu Jalloh's books and essays, read aloud. Listen online or save them to your phone to hear with no connection.",
  bookclub: "Read Alpha Amadu Jalloh's books with other readers. Monthly or annual membership, every new essay by email and a live discussion each month.",
  foundation: 'The Misfit Voice Foundation works for human dignity, equality, peace, literature and cultural understanding. One Humanity. Many Voices. A Shared Future.',
  about: 'Our story, vision, mission and values, and Alpha Amadu Jalloh, the Sierra Leonean author and human rights advocate who founded The Misfit Voice Foundation.',
  'human-rights': 'How The Misfit Voice Foundation speaks up for dignity, equality and accountability: campaigns, research reports and public statements.',
  peacebuilding: 'Preventing conflict and helping people live together after it: the peacebuilding and dialogue work of The Misfit Voice Foundation.',
  'arts-culture': 'Stories, languages, food and memory, kept alive and shared: the arts and culture programme of The Misfit Voice Foundation.',
  events: 'Book launches, cultural evenings and public conversations around the world. Next: the New York literary and cultural programme, May 2027.',
  speaking: 'Invite Alpha Amadu Jalloh to speak on leadership, accountability, inequality and civic courage at your university, conference or community event.',
  media: 'Press releases, interviews, newspaper articles, recordings and photographs from Alpha Amadu Jalloh and The Misfit Voice Foundation.',
  gallery: 'Photographs, newspapers and videos from book launches and events with Alpha Amadu Jalloh, including the Nairobi launch with Professor P. L. O. Lumumba.',
  videos: 'Watch talks, interviews and conversations with Alpha Amadu Jalloh, author of Mr. President, Can We Talk?',
  support: 'Partner with The Misfit Voice Foundation, sponsor an event, volunteer your skills or share an article. Ways to help from any country.',
  contact: 'Write to The Misfit Voice Foundation and Alpha Amadu Jalloh: speaking, press, partnerships, book orders and general questions.',
  terms: 'The terms for using canwetalkvoice.com, buying books and joining the Book Club.',
};
// How much each page matters and how often it changes, for the sitemap.
const WEIGHT = { home: '1.0', 'books-catalog': '0.9', foundation: '0.9', essays: '0.8', events: '0.8', terms: '0.2' };

// ---------- reading app.html ----------
// The end of the element that starts at `at`, counting nested <div>s.
export function endOfDiv(html, at) {
  const tag = /<(\/?)div\b[^>]*>/g; tag.lastIndex = at;
  for (let depth = 0, m; (m = tag.exec(html));) { depth += m[1] ? -1 : 1; if (!depth) return tag.lastIndex; }
  throw new Error('Unclosed view at ' + html.slice(at, at + 60));
}
export function readApp(source) {
  let html = source.replace(/\r\n/g, '\n');
  const cut = (open, close) => { const a = html.indexOf(open); if (a < 0) throw new Error(`No ${open} in app.html`); const b = html.indexOf(close, a); const inner = html.slice(a + open.length, b); html = html.slice(0, a) + html.slice(b + close.length); return inner; };
  const code = cut('<script data-main>', '</script>');
  const lib = html.match(/<script src="(\/vendor\/supabase-js-[^"]+)"><\/script>\n?/);
  if (!lib) throw new Error('Sign in library tag not found');
  html = html.replace(lib[0], '');
  const css = cut('<style data-site>', '</style>');
  const list = (name) => { const m = code.match(new RegExp(`const ${name} = (\\{[\\s\\S]*?\\n  \\});`)); if (!m) throw new Error(`No ${name} in app.html`); return JSON.parse(m[1]); };
  const views = {}; let first = -1;
  for (let m; (m = html.match(/(?:<!--[^>]*-->\s*)?<div class="view(?: active)?"(?: role="main")? id="view-([\w-]+)">/));) {
    const at = html.indexOf('<div class="view', m.index), end = endOfDiv(html, at);
    views[m[1]] = html.slice(at, end).replace(/^<div class="view(?: active)?"(?: role="main")?/, '<div class="view"').replace(/<!--[\s\S]*?-->/g, '');
    if (first < 0) first = m.index;
    html = html.slice(0, m.index) + html.slice(end).replace(/^\s+/, '\n');
  }
  const shell = { head: html.slice(0, html.indexOf('<body')).replace(/<!--[\s\S]*?-->\n?/g, ''), top: html.slice(html.indexOf('<body'), first).replace(/<!--[\s\S]*?-->\n?/g, ''), rest: html.slice(first).replace(/<!--[\s\S]*?-->\n?/g, '') };
  return { code, lib: lib[1], css, address: list('ADDRESS'), titles: list('TITLE'), views, shell };
}

// ---------- styles ----------
// Whitespace and comments only; quoted text and url(...) are left alone.
export function squeeze(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '').split(/("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|url\((?!["'])[^)]*\))/).map((s, i) => (i % 2 ? s : s.replace(/\s+/g, ' ').replace(/\s*([{};,])\s*/g, '$1').replace(/;}/g, '}'))).join('').trim();
}
// The top level pieces of a stylesheet: [prelude, body] or [statement].
export function pieces(css) {
  const out = []; let i = 0;
  while (i < css.length) {
    let depth = 0, open = -1, j = i, quote = '';
    for (; j < css.length; j++) {
      const c = css[j];
      if (quote) { if (c === '\\') j++; else if (c === quote) quote = ''; continue; }
      if (c === '"' || c === "'") quote = c;
      else if (c === '{') { if (!depth++) open = j; } else if (c === '}') { if (!--depth) break; } else if (c === ';' && !depth) break;
    }
    if (open >= 0) out.push([css.slice(i, open).trim(), css.slice(open + 1, j)]); else if (css.slice(i, j).trim()) out.push([css.slice(i, j).trim()]);
    i = j + 1;
  }
  return out;
}
// The rules a page can use before the script runs: every class, id and tag they name is on the page (or is
// a state of the page itself). Rules left out come with the whole stylesheet a moment later, in the same order.
export function critical(css, html) {
  const words = new Set(['html', 'body', 'root', 'before', 'after']);
  for (const m of html.matchAll(/<([a-z][\w-]*)/gi)) words.add(m[1].toLowerCase());
  for (const m of html.matchAll(/\sclass="([^"]*)"/g)) m[1].split(/\s+/).forEach((c) => words.add('.' + c));
  for (const m of html.matchAll(/\sid="([^"]*)"/g)) words.add('#' + m[1]);
  ['play-build', 'install-seen', 'i18n-wait', 'lang-draft'].forEach((c) => words.add('.' + c));
  const used = (selector) => {
    const plain = selector.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, '').replace(/\[[^\]]*\]/g, (a) => { const m = a.match(/^\[([\w-]+)(?:([~|^$*]?=)"?([^"\]]*)"?)?/); return m && !/^(dir|data-view|data-place|open|hidden|aria-current|lang)$/.test(m[1]) && !html.includes(m[1]) ? ' .__none ' : ''; });
    // :is(a, b) needs one of them; the rest needs all.
    let ok = true;
    const outside = plain.replace(/:(?:is|where|has)\(((?:[^()]|\([^()]*\))*)\)/g, (_, inner) => { if (!inner.split(',').some((s) => used(s))) ok = false; return ''; });
    return ok && (outside.replace(/::?[\w-]+(\([^)]*\))?/g, '').match(/[.#]?[a-zA-Z_][\w-]*/g) || []).every((w) => words.has(/^[.#]/.test(w) ? w : w.toLowerCase()));
  };
  const walk = (list) => list.map(([prelude, body]) => {
    if (body === undefined) return `${prelude};`;
    if (/^@(media|supports|layer|container)/.test(prelude)) { const inner = walk(pieces(body)); return inner && `${prelude}{${inner}}`; }
    if (/^@keyframes/.test(prelude) || /^@font-face/.test(prelude) || prelude.startsWith('@')) return `${prelude}{${body}}`;
    // Commas inside :is( ) do not separate selectors.
    const kept = prelude.split(/,(?![^(]*\))/).filter(used);
    return kept.length ? `${kept.join(',')}{${body}}` : '';
  }).join('');
  let out = walk(pieces(css));
  // Animations and patterns nobody on this page uses.
  out = out.replace(/@keyframes ([\w-]+)\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, (all, name) => (out.split(name).length > 2 ? all : ''));
  for (const [decl, name] of [...out.matchAll(/(--[\w-]+):(?:url\("(?:[^"\\]|\\.)*"\))[^;}]*;?/g)].map((m) => [m[0], m[1]])) if (!out.includes(`var(${name})`)) out = out.replace(decl, '');
  return out;
}

// Starts the script once the page can be seen: after the styles, and after the picture at the top (the one the
// head asks for first) has been drawn, or a second and a half at most. Until then the phone has only the page to paint.
// The browser may offer to install the app before the script is there, so that offer is kept for it.
const START = `(function(d){addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.cwtInstall=e});var on;function go(){if(on)return;on=1;['LIB','APP'].forEach(function(u){var s=d.createElement('script');s.src=u;s.async=false;d.head.appendChild(s)})}
function next(){requestAnimationFrame(function(){setTimeout(go,0)})}
var p=[].filter.call(d.querySelectorAll('link[rel=preload][as=image]'),function(l){return !l.media||matchMedia(l.media).matches})[0],i;
if(p&&(i=new Image()).decode){i.src=p.href;i.decode().then(next,next)}else next();setTimeout(go,1500)})(document)`;

// ---------- what the pages show ----------
const money = (cents) => `$${(cents / 100).toFixed(2)}`;
const formats = (book) => (book.book_formats || []).filter((f) => f.is_offered !== false && !/^audiobook$/i.test(f.format_name) && !(/^e-?book$/i.test(f.format_name) && !book.has_text));
const ART = { 'mr. president': ['mrp', 320, 429], 'monopoly of happiness': ['mono', 320, 477] };
const own = (book) => Object.entries(ART).find(([k]) => String(book.title).toLowerCase().includes(k))?.[1];
function cover(book) { const a = own(book); return a ? { src: `/art/cover-${a[0]}-320-v1.webp`, share: `${SITE}/art/share-${a[0]}-1200x630-v1.jpg`, w: a[1], h: a[2] } : { src: book.cover_image_url, share: share(book.cover_image_url), w: 320, h: 480 }; }
// The preview picture. WhatsApp and Facebook leave out pictures over about 600 KB.
export function share(url) {
  if (!url) return `${SITE}/icons/share-1200x630-v1.jpg`;
  return url.includes('/storage/v1/object/public/') ? `${url.replace('/object/public/', '/render/image/public/')}?width=480&quality=72&resize=contain` : url;
}
function bookCards(books) {
  return books.map((b, i) => { const c = cover(b), at = `/book/${b.id}`, f = formats(b).map((x) => x.price_cents).sort((x, y) => x - y);
    return `<article class="book-card"><a href="${at}" class="bk-cover" tabindex="-1" aria-hidden="true">${c.src ? `<img src="${esc(c.src)}" alt="" width="${c.w}" height="${c.h}" decoding="async"${i > 1 ? ' loading="lazy"' : ''}>` : `<span>${esc(b.title)}</span>`}</a><div class="book-body"><h2 class="bk-title" data-no-i18n><a href="${at}">${esc(b.title)}</a></h2>${b.subtitle ? `<p class="bk-sub" data-no-i18n>${esc(b.subtitle)}</p>` : ''}<p class="bk-about">${esc(b.description)}</p>${f.length ? `<p class="bk-price">${f[0] === f.at(-1) ? money(f[0]) : `From ${money(f[0])}`}</p>` : ''}<div class="book-actions"><a href="${at}" class="btn btn-sm btn-primary">Buy the Book</a><a href="${at}" class="btn btn-sm btn-outline-dark">Order a Signed Copy</a></div></div></article>`; }).join('');
}
const essayCards = (essays, n, kept, cls = 'writing-card') => essays.slice(0, n).map((e) => { const pic = kept(e.cover_image_url, 640); return `<article class="${cls}">${e.cover_image_url ? `<div class="wc-cover"${pic ? ` style="background-image:url('${pic}');background-size:cover;background-position:center"` : ''}></div>` : ''}<span class="tag">${esc(e.section || e.category || '')}</span><h3>${esc(e.title)}</h3><p>${esc(e.excerpt)}</p><a class="read-more" href="/essay/${e.id}">Read</a></article>`; }).join('');
export const paragraphs = (text) => String(text || '').split(/\r?\n/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join('');
const dated = (iso) => new Date(iso).toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

// Structured data
const crumbs = (...steps) => ({ '@type': 'BreadcrumbList', itemListElement: [['Home', '/'], ...steps].map(([name, at], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + at })) });
function bookData(b) {
  const url = `${SITE}/book/${b.id}`, f = formats(b);
  return { '@type': ['Book', 'Product'], '@id': `${url}#book`, name: b.title, ...(b.subtitle ? { alternativeHeadline: b.subtitle } : {}), author: AUTHOR, brand: { '@type': 'Brand', name: 'Can We Talk?' }, description: trim(b.description, 500), image: cover(b).share, url, inLanguage: 'en',
    ...(b.isbn ? { isbn: b.isbn, gtin13: String(b.isbn).replace(/\D/g, '') } : {}), ...(b.publisher ? { publisher: { '@type': 'Organization', name: b.publisher } } : {}), ...(b.published_date ? { datePublished: b.published_date } : {}), ...(b.page_count ? { numberOfPages: b.page_count } : {}),
    ...(f.length ? { offers: f.map((x) => ({ '@type': 'Offer', name: x.format_name, price: (x.price_cents / 100).toFixed(2), priceCurrency: 'USD', availability: `https://schema.org/${x.stock_count === 0 ? 'OutOfStock' : 'InStock'}`, itemCondition: 'https://schema.org/NewCondition', url, seller: GROUP })) } : {}) };
}
function eventData(e) {
  return { '@type': 'Event', name: e.title, description: e.summary, startDate: e.starts_on, ...(e.ends_on ? { endDate: e.ends_on } : {}), eventStatus: 'https://schema.org/EventScheduled', eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: { '@type': 'Place', name: e.venue || e.city, address: { '@type': 'PostalAddress', addressLocality: e.city, addressCountry: e.country } }, image: e.poster_url || `${SITE}/icons/share-1200x630-v1.jpg`, organizer: { '@type': 'Organization', name: 'The Misfit Voice Foundation', url: `${SITE}/foundation` }, url: `${SITE}/events` };
}

// Puts words into an element of a page by its id (or a whole attribute): the script writes the same ones again.
export function put(html, mark, inner) {
  const at = html.search(new RegExp(`<[a-z0-9]+[^>]*\\s${mark}(?=[\\s>])`));
  if (at < 0) throw new Error('No place for ' + mark);
  const open = html.indexOf('>', at) + 1;
  const close = html.indexOf(`</${html.slice(at + 1).match(/^[a-z0-9]+/)[0]}>`, open);
  return html.slice(0, open) + inner + html.slice(close);
}

async function ask(what, one) {
  for (let left = 12; ; left -= 1) {
    try {
      const res = await fetch(`${API}/api/${what}`, { signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`the API answered ${res.status}`);
      const data = await res.json();
      if (!one && !Array.isArray(data)) throw new Error('the API did not send a list');
      return data;
    } catch (error) {
      if (left <= 1) throw new Error(`No ${what} for the pages: ${error.message}`);
      console.log(`${what}: ${error.message}, trying again`);
      await new Promise((r) => setTimeout(r, Number(process.env.RETRY_MS ?? 30000)));
    }
  }
}

// The script, smaller: esbuild when it can be had, the plain file when it cannot.
function small(code) {
  if (process.env.NO_MINIFY) return code;
  const r = spawnSync('npx', ['-y', 'esbuild@0.25.12', '--minify', '--charset=utf8', '--target=es2020', '--loader=js'], { input: code, encoding: 'utf8', maxBuffer: 64e6, shell: process.platform === 'win32' });
  if (r.status || !r.stdout) { console.log('the script is published as written (esbuild: ' + String(r.stderr || r.error).slice(0, 200) + ')'); return code; }
  return r.stdout;
}

export async function build(src, out) {
  const app = readApp(readFileSync(src, 'utf8'));
  mkdirSync(out, { recursive: true });
  const listed = path.join(out, 'files/list.json');
  const files = existsSync(listed) ? readFileSync(listed, 'utf8') : '[]';
  const names = new Set(JSON.parse(files));
  const kept = (url, w) => { const m = String(url || '').match(/\/storage\/v1\/object\/public\/(.+)$/); const n = m && decodeURIComponent(m[1]); return n && names.has(n) ? `/files/${n}-${w}.webp` : null; };
  if (!app.code.includes('const KEPT = new Set([]);')) throw new Error('No list of kept files in ' + src);

  const [books, essays, events] = [await ask('books'), await ask('essays'), await ask('events')];
  const newest = books.slice().sort((a, b) => (own(b)?.[0] === 'mrp') - (own(a)?.[0] === 'mrp'));
  const full = {}; for (const e of essays.filter((x) => x?.id)) full[e.id] = await ask(`essays/${e.id}`, true);

  // The script puts every page that is not in the document back before it starts. The foot of the site is the mark.
  const code = `(function(){var V=${JSON.stringify(app.views).replace(/</g, '\\u003c')},f=document.getElementById('views-end');for(var k in V)if(!document.getElementById('view-'+k))f.insertAdjacentHTML('beforebegin',V[k])})();\n`
    + app.code.replace('const KEPT = new Set([]);', () => `const KEPT = new Set(${files.replace(/</g, '\\u003c')});`);
  const js = small(code), jsName = `app-${hash(js)}.js`; writeFileSync(path.join(out, jsName), js, 'utf8');
  const css = squeeze(app.css), cssName = `site-${hash(css)}.css`; writeFileSync(path.join(out, cssName), css, 'utf8');

  const place = Object.fromEntries([...app.code.matchAll(/const PLACE = \{([\s\S]*?)\};/g)].flatMap((m) => [...m[1].matchAll(/(?:'([\w-]+)'|(\w+)):(?:'(\w*)'|null)/g)]).map((m) => [m[1] || m[2], m[3] ?? 'foundation']));
  const page = (view, { at, title, description, image, type = 'website', data, body, extra = '', robots }) => {
    const url = SITE + at, share1 = image || `${SITE}/icons/share-1200x630-v1.jpg`;
    const mine = (body || app.views[view]).replace('<div class="view"', '<div class="view active" role="main"');
    const top = app.shell.top.replace('<body data-view="home">', `<body data-view="${view}" data-place="${view in place ? place[view] : 'cwt'}">`);
    // One main heading a page: the banner is the home page's.
    const banner = view === 'home' ? top : top.replace(/<h1 class="mh-name"([^>]*)>([\s\S]*?)<\/h1>/, '<div class="mh-name" role="heading" aria-level="1"$1>$2</div>');
    const doc = `${banner}${mine}\n${app.shell.rest}`;
    let head = app.shell.head
      .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
      .replace(/(<meta (?:name|property)="(description|og:title|og:description|og:type|og:url|og:image|og:image:alt|twitter:title|twitter:description|twitter:image)" content=")[^"]*"/g, (_, a, k) => `${a}${esc({ description, 'og:title': title, 'og:description': description, 'og:type': type, 'og:url': url, 'og:image': share1, 'og:image:alt': title, 'twitter:title': title, 'twitter:description': description, 'twitter:image': share1 }[k])}"`)
      .replace(/<link rel="canonical" href="[^"]*">/, robots ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${esc(url)}">`);
    if (view !== 'home') head = head.replace(/<link rel="preload" as="image"[^>]*>\n?/g, '').replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, ld({ '@context': 'https://schema.org', '@graph': data }));
    if (image) head = head.replace(/<meta property="og:image:(width|height)"[^>]*>\n?/g, '');
    head = head.replace('</head>', `<style>${critical(css, doc)}</style>\n${extra}<link rel="preload" as="script" fetchpriority="low" href="${app.lib}">\n<link rel="preload" as="script" fetchpriority="low" href="/${jsName}">\n</head>`);
    // The words, fonts and the picture at the top come down the line first; then the script and the styles.
    // The whole stylesheet waits at the foot: it never holds back the first paint, and the script starts after it.
    return head + doc.replace(/<\/body>/, `<link rel="stylesheet" fetchpriority="low" href="/${cssName}">\n<script>${START.replace('LIB', app.lib).replace('APP', '/' + jsName)}</script>\n</body>`);
  };
  const write = (at, html) => { const f = path.join(out, at === '/' ? 'index.html' : at.slice(1) + '.html'); mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, html, 'utf8'); };
  const today = new Date().toISOString().slice(0, 10);
  const map = []; const listedAt = (at, weight, changed = today) => map.push({ at, weight, changed });

  const upcoming = events.filter((e) => e.starts_on && (e.ends_on || e.starts_on) >= today).sort((a, b) => a.starts_on.localeCompare(b.starts_on));
  const fill = {
    'books-catalog': (h) => put(put(h, 'id="catalogBookGrid"', bookCards(newest)), 'data-latest-essays', essayCards(essays, 3, kept)),
    home: (h) => put(h, 'data-latest-essays', essayCards(essays, 3, kept)),
    foundation: (h) => put(h, 'data-latest-essays', essayCards(essays, 3, kept)),
    essays: (h) => put(put(h, 'id="essayGrid"', essayCards(essays, 60, kept, 'essay-card writing-card')), 'id="noResults"', essays.length ? '' : 'Loading essays…'),
    events: (h) => (upcoming.length ? put(h, 'id="evUpcoming"', upcoming.map((e) => `<article class="ev-block"><h3>${esc(e.title)}</h3><p>${esc([dated(e.starts_on), e.city, e.country].filter(Boolean).join(', '))}</p><p>${esc(e.summary)}</p>${e.programme?.length ? `<ul>${e.programme.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}</article>`).join('')) : h),
  };
  const heading = (view) => (app.views[view].match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1]?.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  const KIND = { about: 'AboutPage', contact: 'ContactPage', 'books-catalog': 'CollectionPage', essays: 'CollectionPage', gallery: 'CollectionPage', videos: 'CollectionPage', audio: 'CollectionPage' };
  for (const [view, at] of Object.entries(app.address)) {
    if (!app.views[view]) throw new Error('No page for the address ' + at);
    if (view.startsWith('book-')) continue;   // with the other books, below
    const title = app.titles[view], description = ABOUT[view];
    if (!title || !description) throw new Error('No title or description for ' + view);
    const data = [{ '@type': KIND[view] || 'WebPage', '@id': `${SITE}${at}#page`, url: SITE + at, name: title, description, inLanguage: 'en', isPartOf: { '@id': `${SITE}/#website` }, about: GROUP }, crumbs([heading(view), at])];
    if (view === 'books-catalog') data.push({ '@type': 'ItemList', itemListElement: newest.map((b, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE}/book/${b.id}`, name: b.title })) });
    if (view === 'essays') data.push({ '@type': 'ItemList', itemListElement: essays.map((e, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE}/essay/${e.id}`, name: e.title })) });
    if (view === 'foundation' || view === 'about') data.push({ '@type': 'NGO', '@id': `${SITE}/#foundation`, name: 'The Misfit Voice Foundation', slogan: 'One Humanity. Many Voices. A Shared Future.', url: `${SITE}/foundation`, logo: `${SITE}/icons/icon-512-v3.png`, email: 'info@canwetalkvoice.com', founder: AUTHOR });
    if (view === 'about') data.push({ ...AUTHOR, jobTitle: 'Author, columnist and human rights advocate', nationality: 'Sierra Leonean', worksFor: GROUP });
    if (['events', 'foundation'].includes(view)) data.push(...upcoming.filter((e) => e.city).map(eventData));
    write(at, page(view, { at, title, description, data, body: (fill[view] || ((h) => h))(app.views[view]) }));
    listedAt(at, WEIGHT[view] || '0.7');
  }
  for (const b of books.filter((x) => x?.id)) {
    const at = `/book/${b.id}`, view = Object.entries(app.address).find(([, a]) => a === at)?.[0] || 'book-generic';
    let body = app.views[view];
    if (view === 'book-generic') for (const [id, v] of [['gb-crumb', b.title], ['gb-title', b.title], ['gb-title2', b.title], ['gb-subtitle', b.subtitle], ['gb-subtitle2', b.subtitle], ['gb-description', b.description]]) body = put(body, `id="${id}"`, esc(v));
    const c = cover(b), art = own(b);
    write(at, page(view, { at, title: `${b.title}${b.subtitle ? `: ${b.subtitle}` : ''} | Alpha Amadu Jalloh`, description: trim(`Buy ${b.title} by Alpha Amadu Jalloh. ${b.description || ''}`, 158), image: c.share, type: 'book', body,
      extra: art ? `<link rel="preload" as="image" href="/art/cover-${art[0]}-640-v1.webp">\n` : '', data: [bookData(b), crumbs(['The Book Store', '/books'], [b.title, at])] }));
    listedAt(at, '0.9');
  }
  for (const e of Object.values(full)) {
    const at = `/essay/${e.id}`, image = e.cover_image_url, big = kept(image, 1100);
    let body = app.views['essay-detail'];
    for (const [id, v] of [['essay-crumb', e.title], ['essay-detail-title', e.title], ['essay-detail-cat', e.section || e.category], ['essay-detail-year', e.created_at ? dated(e.created_at) : e.year]]) body = put(body, `id="${id}"`, esc(v));
    body = put(body, 'id="essay-detail-body"', paragraphs(e.full_text || e.excerpt)).replace('id="essay-detail-body"', `id="essay-detail-body" data-id="${e.id}"`);
    if (big) body = body.replace('id="essay-detail-cover" class="ea-cover" alt="" hidden', `id="essay-detail-cover" class="ea-cover" alt="" src="${big}"`);
    const description = trim(e.excerpt || e.full_text || 'An essay by Alpha Amadu Jalloh, The Misfit Voice.', 158);
    write(at, page('essay-detail', { at, title: `${e.title} | Alpha Amadu Jalloh`, description, image: share(image), type: 'article', body,
      data: [{ '@type': 'Article', '@id': `${SITE}${at}#article`, headline: e.title, description, articleSection: e.section || e.category, author: AUTHOR, publisher: { '@type': 'Organization', ...GROUP, name: 'The Misfit Voice Foundation', logo: { '@type': 'ImageObject', url: `${SITE}/icons/icon-512-v3.png` } }, image: share(image), mainEntityOfPage: SITE + at, inLanguage: 'en', isAccessibleForFree: true, wordCount: String(e.full_text || '').split(/\s+/).filter(Boolean).length, ...(e.created_at ? { datePublished: e.created_at, dateModified: e.updated_at || e.created_at } : {}), ...(e.audio_url ? { audio: { '@type': 'AudioObject', contentUrl: e.audio_url, name: e.title } } : {}) }, crumbs(['Essays', '/essays'], [e.title, at])] }));
    listedAt(at, '0.8', (e.updated_at || e.created_at || today).slice(0, 10));
  }
  // Anything else: GitHub Pages answers with this page. The script opens what the address asks for (a book or an
  // essay published since the last build, an old link) or goes home with a word.
  writeFileSync(path.join(out, '404.html'), page('home', { at: '/', title: app.titles.home, description: ABOUT.home, robots: true }), 'utf8');

  listedAt('/privacy.html', '0.2'); listedAt('/account-deletion.html', '0.1');
  writeFileSync(path.join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${map.map((p) => `  <url><loc>${SITE}${p.at}</loc><lastmod>${p.changed}</lastmod><priority>${p.weight}</priority></url>`).join('\n')}\n</urlset>\n`, 'utf8');
  writeFileSync(path.join(out, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`, 'utf8');
  const kb = (f) => Math.round(readFileSync(path.join(out, f)).length / 1024);
  console.log(`${map.length} pages. index.html ${kb('index.html')} KB, ${jsName} ${kb(jsName)} KB, ${cssName} ${kb(cssName)} KB`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await build(process.argv[2], process.argv[3]);
