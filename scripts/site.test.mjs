// Faults that once reached readers, kept from coming back. Run: node --test scripts/site.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const app = read('frontend/app.html');

test('a shared book link is opened after the whole script has run', () => {
  assert.match(app, /queueMicrotask\(openBookFromHash\)/);
  assert.doesNotMatch(app, /^\s*openBookFromHash\(\);/m);
});

test('every picture, font and script the page names is in the folder', () => {
  const files = [app, read('frontend/privacy.html'), read('frontend/account-deletion.html')].join('\n')
    .matchAll(/["'(]\/?((?:art|icons|fonts|vendor|i18n)\/[\w./-]+\.\w+)["')]/g);
  for (const [, f] of files) assert.ok(existsSync(path.join(root, 'frontend', f)), 'missing: ' + f);
});

test('published wording has no dashes and every dictionary is sound', () => {
  const dash = /[\u2010-\u2015\u2212]/;
  assert.doesNotMatch(app.replace(/<script data-main>[\s\S]*?<\/script>|<style>[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, ''), dash);
  const slots = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
  for (const f of readdirSync(path.join(root, 'frontend/i18n')).filter((n) => /^[a-z]{2,3}\.json$/.test(n))) {
    for (const [k, v] of Object.entries(JSON.parse(read('frontend/i18n/' + f)))) {
      assert.doesNotMatch(v, dash, `${f}: ${v.slice(0, 60)}`);
      assert.equal(slots(v), slots(k), `${f}: values differ in ${k.slice(0, 60)}`);
    }
  }
});
