/* Writes dist/sitemap.xml and dist/robots.txt at deploy time, so Google Search Console
 * (verified 1 November 2026, URL prefix https://canwetalkvoice.com) finds every page.
 * The pages are the app itself, one address per book and article (written just before this by
 * build-og-pages.mjs) and the two standalone legal pages.
 */
import fs from 'node:fs/promises';
import path from 'node:path';

const SITE = process.env.SITE_URL || 'https://canwetalkvoice.com';
const OUT = process.env.OUT_DIR || 'dist';
const today = new Date().toISOString().slice(0, 10);
const pages = [
  { loc: `${SITE}/`, priority: '1.0', changefreq: 'weekly' },
  { loc: `${SITE}/foundation`, priority: '0.9', changefreq: 'weekly' },
  { loc: `${SITE}/privacy.html`, priority: '0.3', changefreq: 'yearly' },
  { loc: `${SITE}/account-deletion.html`, priority: '0.2', changefreq: 'yearly' },
];
for (const kind of ['book', 'essay']) {
  for (const f of await fs.readdir(path.join(OUT, kind)).catch(() => [])) pages.push({ loc: `${SITE}/${kind}/${f.replace(/\.html$/, '')}`, priority: '0.8', changefreq: 'monthly' });
}

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map((p) => `  <url><loc>${p.loc}</loc><lastmod>${today}</lastmod><changefreq>${p.changefreq}</changefreq><priority>${p.priority}</priority></url>`).join('\n')}
</urlset>
`;
await fs.writeFile(path.join(OUT, 'sitemap.xml'), xml, 'utf8');
await fs.writeFile(path.join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`, 'utf8');
console.log(`sitemap.xml (${pages.length} pages) and robots.txt written`);
