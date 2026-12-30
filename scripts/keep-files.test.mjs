// Run: node --test scripts/keep-files.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { filesIn, isPicture, isSound, safe, WIDTHS } from './keep-files.mjs';

const S = 'https://x.supabase.co/storage/v1/object/public/';
test('only plain public files are taken from what staff typed', () => {
  assert.deepEqual(filesIn(JSON.stringify([{ a: S + 'covers/a/1.jpg' }, { b: S + 'covers/a/1.jpg' }, { v: S + 'media/v/2.mp4#t=1' }])), ['covers/a/1.jpg', 'media/v/2.mp4']);
  assert.deepEqual(filesIn(S + 'covers/../../secret.jpg ' + S + 'private/x.jpg ' + S + 'covers/<b>.jpg'), []);
  assert.ok(isPicture('a/B.JPG') && isSound('a/b.mp4') && !isPicture('a/b.html') && !isSound('a/b.html'));
});
test('the page looks for the same names and sizes as are written', () => {
  const app = readFileSync(new URL('../frontend/app.html', import.meta.url), 'utf8');
  assert.ok(app.includes(`const KEPT_WIDTHS = [${WIDTHS.join(', ')}];`));
  assert.ok(app.includes("p.replace(/[^\\w.\\/-]/g, '_')"));
  assert.equal(safe('covers/g/a (1)%20é.jpg'), 'covers/g/a__1__20_.jpg');
  assert.match(app, /const KEPT = new Set\(\[\]\);/);
});
