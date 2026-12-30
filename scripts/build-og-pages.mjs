/* Generates a small share page per book.
 *
 * The site is a single page app, and social crawlers do not run JavaScript.
 * A link shared to WhatsApp, Facebook or X therefore showed the same generic
 * title and icon whichever book it pointed at.
 *
 * This writes one static file per book at /book/<id>.html carrying that book's
 * own Open Graph tags, so the preview shows the real cover and description. A
 * human landing there is sent straight on to the app.
 *
 * Run at deploy time. The API may be asleep or restarting (Render redeploys on the same push), so it
 * is asked for up to six minutes. If it never answers the deploy stops and the site that is live
 * stays: publishing without these pages would break every link people have shared.
 */
import fs from 'node:fs/promises';
import path from 'node:path';

const API = process.env.API_URL || 'https://can-we-talk-backend.onrender.com';
const SITE = process.env.SITE_URL || 'https://canwetalkvoice.com';
const OUT = process.env.OUT_DIR || 'dist';

const esc = (v) => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const trim = (v, n) => {
  const t = String(v ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}...` : t;
};

// The preview picture. WhatsApp and Facebook leave out pictures over about 600 KB, and the two first
// covers are PNG files of several MB, so those have their own (frontend/art/share-*).
const OWN = { '1788488804260-547415': 'mrp', '1788488682683-547416': 'mono' };
function picture(url) {
  if (!url) return `${SITE}/icons/share-1200x630-v1.jpg`;
  const own = OWN[(url.match(/([^/]+)\.\w+$/) || [])[1]];
  if (own) return `${SITE}/art/share-${own}-1200x630-v1.jpg`;
  return url.includes('/storage/v1/object/public/') ? `${url.replace('/object/public/', '/render/image/public/')}?width=480&quality=72&resize=contain` : url;
}

async function list(what) {
  for (let left = 12; ; left -= 1) {
    try {
      const res = await fetch(`${API}/api/${what}`, { signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`the API answered ${res.status}`);
      const rows = await res.json();
      if (!Array.isArray(rows)) throw new Error('the API did not send a list');
      return rows;
    } catch (error) {
      if (left <= 1) throw new Error(`No ${what} for the share pages: ${error.message}`);
      console.log(`${what}: ${error.message}, trying again`);
      await new Promise((r) => setTimeout(r, Number(process.env.RETRY_MS ?? 30000)));
    }
  }
}

// What a person sees for the moment before the page opens.
const LOOK = `<style>
  @font-face{font-family:'Alegreya';font-weight:400 900;src:url('/fonts/alegreya-normal-v41.woff2') format('woff2');}
  body{margin:0;background:#142923;color:#F8F4EB;font:18px/1.6 'Alegreya',Georgia,serif;display:grid;place-items:center;min-height:100vh;text-align:center;padding:24px;box-sizing:border-box;}
  h1{font-size:2rem;line-height:1.1;margin:18px 0 8px;} a{color:#D7B16D;}
</style>`;
const LOGO = '<img src="/art/logo-v1.svg" alt="" width="72" height="72">';

function page(book) {
  const title = `${book.title}${book.subtitle ? `: ${book.subtitle}` : ''} | Alpha Amadu Jalloh`;
  const description = trim(book.description || 'A book by Alpha Amadu Jalloh, The Misfit Voice.', 300);
  const image = picture(book.cover_image_url);
  const target = `${SITE}/#book-${book.id}`;
  const here = `${SITE}/book/${book.id}`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(here)}">

<meta property="og:type" content="book">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:url" content="${esc(here)}">
<meta property="og:site_name" content="Can We Talk? canwetalkvoice.com">

<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(image)}">

<script type="application/ld+json">
${JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'Book',
  name: book.title,
  author: { '@type': 'Person', name: 'Alpha Amadu Jalloh' },
  description,
  image,
  url: here,
  ...(book.isbn ? { isbn: book.isbn } : {}),
  ...(book.publisher ? { publisher: { '@type': 'Organization', name: book.publisher } } : {}),
  ...(book.published_date ? { datePublished: book.published_date } : {}),
  ...(book.page_count ? { numberOfPages: book.page_count } : {}),
  ...(book.language ? { inLanguage: book.language } : {})
}, null, 2).replace(/</g, '\\u003c')}
</script>

<!-- A person who opens this goes straight to the app; a crawler stops above. -->
<meta http-equiv="refresh" content="0; url=${esc(target)}">
<script>location.replace(${JSON.stringify(target)});</script>
${LOOK}
</head>
<body>
  <div>
    ${LOGO}
    <h1>${esc(book.title)}</h1>
    <p>Taking you to the book. <a href="${esc(target)}">Continue</a> if nothing happens.</p>
  </div>
</body>
</html>
`;
}

function essayPage(essay) {
  const title = `${essay.title} | Alpha Amadu Jalloh`;
  const description = trim(essay.excerpt || 'An essay by Alpha Amadu Jalloh, The Misfit Voice.', 300);
  const image = picture(essay.cover_image_url);
  const target = `${SITE}/#essay-${essay.id}`;
  const here = `${SITE}/essay/${essay.id}`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${esc(here)}">

<meta property="og:type" content="article">
<meta property="og:title" content="${esc(essay.title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:url" content="${esc(here)}">
<meta property="og:site_name" content="Can We Talk? canwetalkvoice.com">
<meta property="article:author" content="Alpha Amadu Jalloh">

<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(essay.title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${esc(image)}">

<script type="application/ld+json">
${JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'Article',
  headline: essay.title,
  author: { '@type': 'Person', name: 'Alpha Amadu Jalloh' },
  description,
  image,
  url: here,
  ...(essay.created_at ? { datePublished: essay.created_at } : {})
}, null, 2).replace(/</g, '\\u003c')}
</script>

<meta http-equiv="refresh" content="0; url=${esc(target)}">
<script>location.replace(${JSON.stringify(target)});</script>
${LOOK}
</head>
<body>
  <div>
    ${LOGO}
    <h1>${esc(essay.title)}</h1>
    <p>Opening the essay. <a href="${esc(target)}">Continue</a> if nothing happens.</p>
  </div>
</body>
</html>
`;
}

async function write(what, kind, make) {
  const rows = (await list(what)).filter((r) => r?.id);
  const dir = path.join(OUT, kind);
  await fs.mkdir(dir, { recursive: true });
  for (const row of rows) await fs.writeFile(path.join(dir, `${row.id}.html`), make(row), 'utf8');
  console.log(`${kind} share pages written: ${rows.length}`);
}

// The Foundation's own address, canwetalkvoice.com/foundation, with its own title and picture when shared.
function foundationPage() {
  const title = 'The Misfit Voice Foundation', target = `${SITE}/#foundation`, here = `${SITE}/foundation`, image = `${SITE}/icons/share-1200x630-v1.jpg`;
  const description = 'An independent initiative for human dignity, equality, social justice, peacebuilding, literature and cultural understanding. One Humanity. Many Voices. A Shared Future.';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${title}</title>
<meta name="description" content="${description}">
<link rel="canonical" href="${here}">
<meta property="og:type" content="website">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:image" content="${image}">
<meta property="og:url" content="${here}">
<meta property="og:site_name" content="${title}">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">
${JSON.stringify({ '@context': 'https://schema.org', '@type': 'Organization', name: title, slogan: 'One Humanity. Many Voices. A Shared Future.', description, url: here, logo: `${SITE}/icons/icon-512-v3.png`, founder: { '@type': 'Person', name: 'Alpha Amadu Jalloh' }, email: 'info@canwetalkvoice.com' }, null, 2)}
</script>
<meta http-equiv="refresh" content="0; url=${target}">
<script>location.replace(${JSON.stringify(target)});</script>
${LOOK}
</head>
<body>
  <div>
    ${LOGO}
    <h1>${title}</h1>
    <p>One Humanity. Many Voices. A Shared Future. <a href="${target}">Continue</a> if nothing happens.</p>
  </div>
</body>
</html>
`;
}
await fs.mkdir(OUT, { recursive: true });
await fs.writeFile(path.join(OUT, 'foundation.html'), foundationPage(), 'utf8');

await write('books', 'book', page);
await write('essays', 'essay', essayPage);
