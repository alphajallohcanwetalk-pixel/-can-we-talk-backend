// Who may do what: every dashboard address, against every single permission, with a fake Supabase and Resend.
import { test, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import express from 'express';
import './asyncRoutes.js';

Object.assign(process.env, { SUPABASE_URL: 'http://supabase.test', SUPABASE_SERVICE_ROLE_KEY: 'test', STRIPE_SECRET_KEY: 'sk_test_x', RESEND_API_KEY: 're_test', ADMIN_EMAIL: 'alpha@x.co' });
let calls = [], answer = () => undefined;
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url ?? input);
  if (url.hostname === '127.0.0.1') return realFetch(input, init);
  const c = { host: url.hostname, method: init.method || 'GET', path: url.pathname.replace('/rest/v1/', ''), url, body: init.body ? JSON.parse(init.body) : null };
  calls.push(c);
  const [status, json] = answer(c) || [200, c.host === 'api.resend.com' ? { id: 'e1' } : []];
  return new Response(status === 204 ? null : JSON.stringify(json), { status, headers: { 'content-type': 'application/json' } });
};
const names = ['books', 'essays', 'comments', 'orders', 'audiobook', 'media', 'settings', 'analytics', 'dev', 'newsletter', 'shipping', 'contact', 'gallery', 'posts', 'events', 'staff', 'narration', 'push', 'auth'];
const app = express();
app.use(express.json());
for (const n of names) app.use('/api/' + n, (await import(`../routes/${n}.js`)).default);
const { PERMISSIONS, permissionsFor } = await import('./staff.js');
const { requireAuth, requireAuthor, requireOwner } = await import('../middleware/auth.js');
const server = app.listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
after(() => server.close());
const ID = '22222222-2222-4222-8222-222222222222';
const call = (method, path, body) => realFetch(`http://127.0.0.1:${server.address().port}/api${path}`, { method, headers: { 'content-type': 'application/json', authorization: 'Bearer t' }, body: body ? JSON.stringify(body) : undefined });
// roles: { key: [permissions] } that exist; profile: the person asking.
const as = (profile, roles = {}, more = () => undefined) => (c) => more(c)
  || (c.path === '/auth/v1/user' ? [200, { id: ID, email: 'me@x.co', aud: 'authenticated' }]
    : c.path.startsWith('/auth/v1/admin/users/') ? [200, []]
      : c.path === 'profiles' && c.method === 'GET' && c.url.searchParams.get('id') === `eq.${ID}` ? [200, { id: ID, is_author: false, is_developer: false, staff_roles: [], ...profile }]
        : c.path === 'team_roles' && c.method === 'GET' ? [200, Object.entries(roles).map(([key, permissions]) => ({ key, name: key.toUpperCase(), permissions }))] : undefined);
beforeEach(() => { calls = []; answer = () => undefined; });

// Every address of the dashboard and what opens it ('director' and 'owner' are not permissions a role can have).
const DOORS = [
  ['GET', '/books/manage', 'books', 'prices'], ['GET', '/books/x/manage', 'books'], ['POST', '/books', 'books'], ['PUT', '/books/x', 'books'], ['DELETE', '/books/x', 'books'],
  ['POST', '/books/x/formats', 'prices'], ['PUT', '/books/formats/x', 'prices'], ['DELETE', '/books/formats/x', 'prices'], ['PUT', '/shipping/KE', 'prices'],
  ['POST', '/media', 'books'], ['DELETE', '/media/x', 'books'],
  ['GET', '/essays/manage', 'essays'], ['POST', '/essays', 'essays'], ['PUT', '/essays/x', 'essays'], ['DELETE', '/essays/x', 'essays'],
  ['GET', '/narration/config', 'essays'], ['POST', '/narration/essay/x', 'essays'], ['GET', '/narration/essay/x', 'essays'],
  ['GET', '/comments/moderation/queue', 'comments'], ['PATCH', '/comments/x/visibility', 'comments'], ['DELETE', '/comments/x', 'comments'],
  ['GET', '/orders/manage', 'orders'], ['PATCH', '/orders/x/sent', 'orders'], ['GET', '/analytics/overview', 'figures'],
  ['POST', '/audiobook/upload-url', 'audio'], ['POST', '/audiobook/x/chapters', 'audio'], ['DELETE', '/audiobook/chapters/x', 'audio'],
  ['PUT', '/settings', 'site', 'social'], ['GET', '/push/stats', 'site'], ['POST', '/push/test', 'director'],
  ['GET', '/dev/health', 'technical'], ['GET', '/dev/errors', 'technical'], ['GET', '/dev/errors/summary', 'technical'], ['DELETE', '/dev/errors', 'technical'], ['POST', '/dev/errors/client', 'technical'],
  ['GET', '/dev/auth-settings', 'owner'], ['PATCH', '/dev/auth-settings', 'owner'], ['POST', '/dev/auth-settings/use-resend', 'owner'],
  ['POST', '/newsletter/send', 'newsletter'], ['GET', '/newsletter/list', 'newsletter'],
  ['GET', '/contact', 'messages'], ['GET', '/contact/unread', 'messages'], ['PATCH', '/contact/x', 'messages'], ['POST', '/contact/x/reply', 'messages'], ['DELETE', '/contact/x', 'messages'],
  ['POST', '/gallery', 'gallery'], ['PUT', '/gallery/x', 'gallery'], ['DELETE', '/gallery/x', 'gallery'],
  ['GET', '/posts/manage', 'posts'], ['POST', '/posts', 'posts'], ['PUT', '/posts/x', 'posts'], ['DELETE', '/posts/x', 'posts'],
  ['GET', '/events/manage', 'events'], ['PATCH', '/events/registrations/x', 'events'], ['POST', '/events', 'events'], ['PUT', '/events/x', 'events'], ['DELETE', '/events/x', 'events'],
  ['GET', '/staff/visits', 'visits'], ['GET', '/staff/backup', 'technical'],
  ['GET', '/staff', 'director'], ['PUT', '/staff', 'director'], ['POST', '/staff/roles', 'director'], ['PUT', '/staff/roles/x', 'director'], ['DELETE', '/staff/roles/x', 'director'],
];

test('every permission opens its own doors and no other', async () => {
  for (const p of [...Object.keys(PERMISSIONS), 'nothing']) {
    for (const [method, path, ...keys] of DOORS) {
      answer = as({ staff_roles: p === 'nothing' ? [] : ['one'] }, { one: [p] });
      const { status } = await call(method, path, method === 'GET' || method === 'DELETE' ? undefined : {});
      assert.equal(status !== 403, keys.includes(p), `${p}: ${method} ${path} answered ${status}`);
    }
  }
});

test('the Director opens every door; the developer only the technical ones', async () => {
  for (const [method, path, ...keys] of DOORS) {
    const body = method === 'GET' || method === 'DELETE' ? undefined : {};
    answer = as({ is_author: true });
    assert.notEqual((await call(method, path, body)).status, 403, `Director: ${method} ${path}`);
    answer = as({ is_developer: true });
    assert.equal((await call(method, path, body)).status !== 403, keys.includes('technical') || keys.includes('owner'), `developer: ${method} ${path}`);
  }
});

test('the list above names every guarded address in the code', () => {
  const found = [];
  for (const n of names) {
    const code = readFileSync(new URL(`../routes/${n}.js`, import.meta.url), 'utf8');
    assert.doesNotMatch(code, /requireDeveloper/);
    for (const [, method, path] of code.matchAll(/router\.(get|post|put|patch|delete)\('([^']+)', requireAuth, can\(/g)) found.push(`${method.toUpperCase()} /${n}${path === '/' ? '' : path.replace(/:\w+/g, 'x')}`);
  }
  assert.ok(found.length > 40);
  const listed = DOORS.map(([m, p]) => `${m} ${p.replace('/KE', '/x')}`);
  for (const f of found) assert.ok(listed.includes(f), f + ' is not tested');
  for (const guard of [requireAuth, requireAuthor, requireOwner]) assert.equal(typeof guard, 'function');
});

test('several roles add up, unknown ones and unknown permissions count for nothing', () => {
  const roles = [{ key: 'a', permissions: ['events', 'gallery'] }, { key: 'b', permissions: ['orders', 'gallery', 'director'] }, { key: 'c', permissions: ['books'] }];
  assert.deepEqual(permissionsFor({ staff_roles: ['a', 'b', 'gone', 'constructor'] }, roles), ['events', 'gallery', 'orders']);
  assert.deepEqual(permissionsFor({ staff_roles: null }, roles), []);
  assert.deepEqual(permissionsFor(null, roles), []);
  assert.ok(permissionsFor({ is_author: true }).includes('director'));
});

test('a person with two roles is told both, and what they allow', async () => {
  answer = as({ email: 'me@x.co', staff_roles: ['events', 'sales'] }, { events: ['events'], sales: ['orders'] });
  const me = await (await call('GET', '/auth/me')).json();
  assert.deepEqual(me.roles.map((r) => r.name), ['EVENTS', 'SALES']);
  assert.deepEqual(me.permissions, ['events', 'orders']);
});

test('before migration 022 only the Director gets in', async () => {
  const old = (author) => as({ is_author: author }, {}, (c) => (c.path === 'profiles' && /staff_roles/.test(c.url.search) ? [400, { code: '42703', message: 'column profiles.staff_roles does not exist' }] : undefined));
  answer = old(true); assert.equal((await call('GET', '/events/manage')).status, 200);
  answer = old(false); assert.equal((await call('GET', '/events/manage')).status, 403);
});

const team = { sales: ['orders', 'prices'], events: ['events'] };
const director = (person, more) => as({ is_author: true }, team, (c) => more?.(c) || (c.path === 'profiles' && c.method === 'GET' && c.url.searchParams.has('email') ? [200, person ? [person] : []] : undefined));
const wrote = (path, method) => calls.filter((c) => c.path === path && c.method === method);

test('the Director gives several roles at once, and the person is told', async () => {
  answer = director({ id: 'p1', is_author: false, email: 'ada@x.co', full_name: 'Ada <b>' });
  const r = await call('PUT', '/staff', { email: ' ADA@x.co ', roles: ['sales', 'events'], tell: true });
  assert.deepEqual([r.status, await r.json()], [200, { ok: true, emailed: true }]);
  assert.deepEqual(wrote('profiles', 'PATCH').map((c) => c.body), [{ staff_roles: ['sales', 'events'] }]);
  const mail = calls.find((c) => c.host === 'api.resend.com').body;
  assert.equal(mail.to, 'ada@x.co');
  assert.match(mail.html, /Orders/); assert.match(mail.html, /Events/); assert.doesNotMatch(mail.html, /Sales figures|Ada <b>/);
  assert.doesNotMatch(mail.html + mail.subject, /[\u2010-\u2015\u2212]/);
});

test('taking roles away sends nothing; wrong requests change nothing', async () => {
  const ada = { id: 'p1', is_author: false, email: 'ada@x.co' };
  answer = director(ada);
  assert.equal((await call('PUT', '/staff', { email: 'ada@x.co', roles: [], tell: true })).status, 200);
  assert.equal(calls.filter((c) => c.host === 'api.resend.com').length, 0);
  assert.deepEqual(wrote('profiles', 'PATCH')[0].body, { staff_roles: [] });
  for (const [person, body, status] of [[ada, { email: 'ada@x.co' }, 400], [ada, { roles: ['sales'] }, 400], [ada, { email: 'ada@x.co', roles: ['gone'] }, 400], [ada, { email: 'ada@x.co', roles: ['director'] }, 400],
    [null, { email: 'no@x.co', roles: ['sales'] }, 404], [{ ...ada, is_author: true }, { email: 'ada@x.co', roles: ['sales'] }, 409]]) {
    calls = []; answer = director(person);
    assert.equal((await call('PUT', '/staff', body)).status, status, JSON.stringify(body));
    assert.equal(wrote('profiles', 'PATCH').length, 0);
  }
});

test('the Director makes, changes and deletes roles', async () => {
  answer = director(null, (c) => (c.path === 'team_roles' && c.method === 'POST' ? [201, { key: c.body.key }] : undefined));
  assert.equal((await call('POST', '/staff/roles', { name: ' Volunteers <lead> ', description: 'Helps', permissions: ['events', 'events'] })).status, 201);
  const made = wrote('team_roles', 'POST')[0].body;
  assert.match(made.key, /^volunteers-lead-[a-z0-9]+$/);
  assert.deepEqual([made.name, made.permissions], ['Volunteers lead', ['events']]);
  assert.equal((await call('POST', '/staff/roles', { name: 'متطوعون', permissions: ['events'] })).status, 201);
  assert.match(wrote('team_roles', 'POST')[1].body.key, /^role-/);
  for (const bad of [{ name: 'A', permissions: ['events'] }, { name: 'Fine', permissions: [] }, { name: 'Fine', permissions: ['director'] }, { name: 'Fine', permissions: ['constructor'] }, { name: 'x'.repeat(61), permissions: ['events'] }]) {
    assert.equal((await call('POST', '/staff/roles', bad)).status, 400);
    assert.equal((await call('PUT', '/staff/roles/sales', bad)).status, 400);
  }
  answer = director(null, (c) => (c.path === 'team_roles' && c.method === 'POST' ? [409, { code: '23505', message: 'duplicate' }] : undefined));
  assert.equal((await call('POST', '/staff/roles', { name: 'Sales', permissions: ['orders'] })).status, 409);
});

test('a role somebody holds cannot be deleted', async () => {
  answer = director(null, (c) => (c.path === 'profiles' && c.url.searchParams.has('staff_roles') ? [200, [{ full_name: 'Ada' }]] : undefined));
  const r = await call('DELETE', '/staff/roles/sales');
  assert.equal(r.status, 409); assert.match((await r.json()).error, /Ada/);
  assert.equal(wrote('team_roles', 'DELETE').length, 0);
  answer = director(null);
  assert.equal((await call('DELETE', '/staff/roles/sales')).status, 204);
});

test('an editor cannot set prices, not even inside a new book', async () => {
  answer = as({ staff_roles: ['one'] }, { one: ['books'] }, (c) => (c.path === 'books' ? [200, c.method === 'POST' ? { id: 'b1', title: 'T' } : []] : undefined));
  assert.equal((await call('POST', '/books', { title: 'T', description: 'D', formats: [{ format_name: 'Paperback', price_cents: 1 }] })).status, 201);
  assert.equal(wrote('book_formats', 'POST').length, 0);
  assert.equal((await call('PUT', '/books/b1', { price: 1 })).status, 403);
});

test('social media cannot rewrite the About page, and finance sees no names', async () => {
  answer = as({ staff_roles: ['one'] }, { one: ['social'] }, (c) => (c.path === 'site_settings' ? [200, {}] : undefined));
  assert.equal((await call('PUT', '/settings', { author_bio: 'x' })).status, 403);
  assert.equal((await call('PUT', '/settings', { facebook_url: 'https://facebook.com/x' })).status, 200);
  const buyer = (c) => ({ orders: [200, [{ id: 'o1', user_id: 'u1', status: 'paid', total_cents: 100, created_at: '2026-12-01', customer_name: 'Buyer' }]], profiles: c.url.searchParams.has('id') ? undefined : [200, [{ id: 'u1', full_name: 'Buyer' }]] })[c.path];
  answer = as({ staff_roles: ['one'] }, { one: ['figures'] }, buyer);
  const seen = await (await call('GET', '/analytics/overview')).text();
  assert.match(seen, /"paid_orders":1/); assert.doesNotMatch(seen, /Buyer/);
  answer = as({ staff_roles: ['one'] }, { one: ['figures', 'orders'] }, buyer);
  assert.match(await (await call('GET', '/analytics/overview')).text(), /Buyer/);
});

test("an answer from the team carries the Foundation's name, only Alpha's carries his", async () => {
  for (const [who, signed] of [[{ staff_roles: ['one'] }, 'The Misfit Voice Foundation'], [{ is_author: true }, 'Alpha Amadu Jalloh']]) {
    calls = []; answer = as(who, { one: ['messages'] }, (c) => (c.path === 'contact_messages' ? [200, { id: 'm1', name: 'Bob', email: 'bob@x.co', message: 'Hi' }] : undefined));
    assert.equal((await call('POST', '/contact/m1/reply', { reply: 'Hello there' })).status, 200);
    const mail = calls.find((c) => c.host === 'api.resend.com').body;
    assert.ok(mail.html.includes(`>${signed}</p>`), signed);
    assert.equal(/Alpha Amadu Jalloh/.test(mail.subject), Boolean(who.is_author));
  }
});

test('the migration and the code know the same permissions', () => {
  const sql = readFileSync(new URL('../migrations/022_team_roles.sql', import.meta.url), 'utf8');
  const allowed = sql.match(/permissions <@ array\[([\s\S]*?)\]/)[1].match(/[a-z]+/g);
  assert.deepEqual(allowed.sort(), Object.keys(PERMISSIONS).sort());
});

test('the dashboard explains the permissions in the same words, and every tab needs known ones', async () => {
  const { readFileSync } = await import('node:fs');
  const { PERMISSIONS } = await import('./staff.js');
  const html = readFileSync(new URL('../../frontend/app.html', import.meta.url), 'utf8');
  const object = (name) => Function(`return ${html.match(new RegExp(`const ${name} = (\\{[\\s\\S]*?\\});\\r?\\n`))[1]}`)();
  assert.deepEqual(object('MAY'), PERMISSIONS);
  const known = [...Object.keys(PERMISSIONS), 'owner', 'director'];
  const used = [...Object.values(object('TAB_NEEDS')).flat(), ...[...html.matchAll(/data-(?:need|lack)="([^"]+)"/g)].flatMap((m) => m[1].split(' '))];
  assert.deepEqual(used.filter((p) => !known.includes(p)), []);
  assert.deepEqual(Object.keys(PERMISSIONS).filter((p) => !Object.values(object('TAB_NEEDS')).flat().includes(p)), []);   // each opens a tab
});
