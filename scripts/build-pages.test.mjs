// The publishing step. The second half reads the pages that were just built (dist, or DIST=<folder>) and is
// skipped when there are none. Run: node --test scripts/build-pages.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ABOUT, critical, endOfDiv, esc, pieces, put, readApp, squeeze, trim } from './build-pages.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = readApp(readFileSync(path.join(root, 'frontend/app.html'), 'utf8'));

test('every address has a page, a title and a description of its own', () => {
  const at = Object.entries(app.address);
  assert.equal(new Set(at.map(([, a]) => a)).size, at.length, 'two pages share an address');
  for (const [view, a] of at) {
    assert.ok(app.views[view], 'no page for ' + a);
    if (view.startsWith('book-')) continue;
    assert.ok(app.titles[view]?.length > 10 && app.titles[view].length <= 90, 'title of ' + view);
    assert.ok(ABOUT[view]?.length >= 50 && ABOUT[view].length <= 170, `description of ${view}: ${ABOUT[view]?.length}`);
  }
  assert.equal(new Set(Object.values(ABOUT)).size, Object.keys(ABOUT).length);
  assert.doesNotMatch(Object.values(ABOUT).join(''), /[‐-―−]/);
});

test('views are cut out whole and nothing of them is left in the shell', () => {
  for (const [name, html] of Object.entries(app.views)) assert.equal((html.match(/<div\b/g) || []).length, (html.match(/<\/div>/g) || []).length, name);
  assert.doesNotMatch(app.shell.top + app.shell.rest, /class="view/);
  assert.ok(app.shell.rest.includes('id="views-end"'));
  assert.equal(endOfDiv('<div><div>a</div></div>b', 0), 23);
});

test('text from the database cannot become markup', () => {
  assert.equal(esc('<b a="\'">&'), '&lt;b a=&quot;&#39;&quot;&gt;&amp;');
  assert.equal(put('<p id="x" class="y">old</p><i>z</i>', 'id="x"', 'new'), '<p id="x" class="y">new</p><i>z</i>');
  assert.throws(() => put('<p></p>', 'id="x"', 'new'));
  assert.equal(trim('one two three', 10), 'one...');
});

test('the script starts after the page has loaded, so it never waits for that alone', () => {
  const waits = [...app.code.matchAll(/(?:window|document)\.addEventListener\('(load|DOMContentLoaded)'/g)];
  for (const w of waits) assert.match(app.code.slice(w.index - 90, w.index), /readyState/, w[0]);
});

test('the first styles hold the rules a page uses, and only those', () => {
  const css = squeeze('@media (max-width: 9px){ .a{ color:red; } .z{color:blue} } .a > .b , .z{ margin:0 ; } .c:not(.z)::before{content:"; }"} .d:is(.a, .q){top:0} .e:hover{left:0} /* no */');
  const out = critical(css, '<div class="a"><i class="b"></i></div><p class="c"></p><p class="d"></p>');
  for (const has of ['max-width: 9px){.a{color:red}}', '.a > .b{margin:0}', 'content:"; }"', '.d:is(.a,.q)']) assert.ok(out.replace(/, /g, ',').includes(has), has + ' in ' + out);
  assert.doesNotMatch(out, /\.z\{|\.e:/);
  assert.equal(pieces('a{b:c}@import "x;y";d{e{f:g}}').length, 3);
});

const dist = path.resolve(process.env.DIST || path.join(root, 'dist'));
const built = existsSync(path.join(dist, 'books.html')) && existsSync(path.join(dist, 'sitemap.xml'));
const read = (f) => readFileSync(path.join(dist, f), 'utf8');
const fileOf = (at) => (at === '/' ? 'index.html' : existsSync(path.join(dist, at)) && statSync(path.join(dist, at)).isFile() ? at.slice(1) : at.slice(1) + '.html');

test('the published pages', { skip: !built && 'nothing built' }, () => {
  const listed = [...read('sitemap.xml').matchAll(/<loc>https:\/\/[^/]+([^<]*)<\/loc>/g)].map((m) => m[1]);
  assert.ok(listed.length >= 21);
  const titles = new Set(), about = new Set();
  const js = readdirSync(dist).filter((f) => /^app-[0-9a-f]+\.js$/.test(f)), css = readdirSync(dist).filter((f) => /^site-[0-9a-f]+\.css$/.test(f));
  assert.equal(js.length, 1); assert.equal(css.length, 1);
  for (const at of [...listed, '/404']) {
    const f = fileOf(at); assert.ok(existsSync(path.join(dist, f)), 'no page at ' + at);
    if (/privacy|deletion/.test(f)) continue;
    const html = read(f), one = (re, what) => { const m = [...html.matchAll(re)]; assert.equal(m.length, 1, `${what} in ${f}: ${m.length}`); return m[0][1]; };
    const title = one(/<title>([^<]+)<\/title>/g, 'title'), words = one(/<meta name="description" content="([^"]+)"/g, 'description');
    if (at === '/404') { assert.match(html, /<meta name="robots" content="noindex">/); assert.doesNotMatch(html, /rel="canonical"/); } else {
      assert.equal(one(/<link rel="canonical" href="https:\/\/[^/"]+([^"]*)">/g, 'canonical'), at);
      assert.ok(!titles.has(title), 'title used twice: ' + title); titles.add(title);
      assert.ok(!about.has(words), 'description used twice: ' + words); about.add(words);
    }
    for (const [, data] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) assert.ok(JSON.parse(data)['@context'], f);
    one(/<div class="view active" role="main" id="view-([\w-]+)"/g, 'main part');
    assert.equal((html.match(/<div class="view/g) || []).length, 1, 'other pages in ' + f);
    assert.equal((html.match(/<h1\b/g) || []).length, 1, 'main heading in ' + f);
    assert.ok(html.includes(`href="/${js[0]}"`) && html.includes(`'/${js[0]}'`) && html.includes(`href="/${css[0]}"`), f);
    assert.doesNotMatch(html, /\/storage\/v1\/object\/public\/[^"]+"[^>]*(?:src|srcset)|<img[^>]+src="[^"]*supabase\.co/, 'a picture straight from Supabase in ' + f);
    // Links inside the site lead to a page that exists.
    for (const [, to] of html.matchAll(/<a\b[^>]*\shref="(\/[^"#?]*)[^"]*"/g)) assert.ok(existsSync(path.join(dist, fileOf(to))), `${f} links to ${to}`);
    for (const [, to] of html.matchAll(/(?:src|href)="(\/(?:art|icons|fonts|vendor|files|i18n)\/[^"]+)"/g)) assert.ok(existsSync(path.join(dist, to)), `${f} asks for ${to}`);
  }
});
