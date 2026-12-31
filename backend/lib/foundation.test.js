// The Foundation's routes (events, posts, team, scheduling) against a fake Supabase and Resend.
import { readFileSync } from 'node:fs';
import { test, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import './asyncRoutes.js';

Object.assign(process.env, { SUPABASE_URL: 'http://supabase.test', SUPABASE_SERVICE_ROLE_KEY: 'test', STRIPE_SECRET_KEY: 'sk_test_x', RESEND_API_KEY: 're_test' });
let calls = [];
let answer = () => undefined;
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url ?? input);
  if (url.hostname === '127.0.0.1') return realFetch(input, init);
  const call = { method: init.method || 'GET', path: url.pathname.replace('/rest/v1/', ''), url, body: init.body ? JSON.parse(init.body) : null };
  calls.push(call);
  const [status, json] = answer(call) || [200, url.hostname === 'api.resend.com' ? { id: 'e1' } : []];
  return new Response(status === 204 ? null : JSON.stringify(json), { status, headers: { 'content-type': 'application/json' } });
};
const [{ default: events }, { default: posts }, { default: staff }, { default: essays }, { announceDue }, { permissionsFor }] = await Promise.all([
  import('../routes/events.js'), import('../routes/posts.js'), import('../routes/staff.js'), import('../routes/essays.js'), import('./scheduler.js'), import('./staff.js')]);
const app = express();
app.use(express.json());
app.use('/events', events).use('/posts', posts).use('/staff', staff).use('/essays', essays);
const server = app.listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
after(() => server.close());
beforeEach(() => { calls = []; answer = () => undefined; });
const call = (method, path, body, headers = {}) => realFetch(`http://127.0.0.1:${server.address().port}${path}`, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
const token = { authorization: 'Bearer token' };
const as = (profile) => (c) => (c.path === '/auth/v1/user' ? [200, { id: '11111111-1111-4111-8111-111111111111', email: 'a@b.co', aud: 'authenticated' }]
  : c.path === 'profiles' && c.method === 'GET' ? [200, profile] : undefined);
const event = { id: 'ev1', title: 'New York', starts_on: '2099-05-22', registration_open: true, published: true, capacity: null };
const wrote = (path, method = 'POST') => calls.filter((c) => c.path === path && c.method === method);

test('each role reaches only its own part of the dashboard', async () => {
  for (const [role, ok, no] of [['editor', '/posts/manage', '/events/manage'], ['events', '/events/manage', '/essays/manage'], ['communications', '/posts/manage', '/essays/manage']]) {
    answer = as({ is_author: false, staff_role: role });
    assert.equal((await call('GET', ok, null, token)).status, 200, role);
    assert.equal((await call('GET', no, null, token)).status, 403, role);
    assert.equal((await call('GET', '/staff', null, token)).status, 403, role);
    assert.equal((await call('GET', '/staff/backup', null, token)).status, 403, role);
  }
  assert.deepEqual(permissionsFor({ staff_role: 'constructor' }), []);
  assert.deepEqual(permissionsFor(null), []);
});

test('a reader reaches nothing', async () => {
  answer = as({ is_author: false, staff_role: null });
  for (const p of ['/posts/manage', '/events/manage', '/essays/manage', '/staff']) assert.equal((await call('GET', p, null, token)).status, 403);
  assert.equal((await call('GET', '/staff')).status, 401);
});

test('a registration is saved and answered by email', async () => {
  answer = (c) => (c.path === 'events' ? [200, event] : undefined);
  assert.equal((await call('POST', '/events/ev1/register', { name: 'Ada', email: 'Ada@X.co', seats: 2, country: 'Kenya' })).status, 201);
  assert.equal(wrote('event_registrations')[0].body.email, 'ada@x.co');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(calls.filter((c) => c.url.hostname === 'api.resend.com').length, 1);
});

test('a full event puts people on the waiting list; a closed or past one refuses', async () => {
  answer = (c) => (c.path === 'events' ? [200, { ...event, capacity: 3 }] : c.path === 'event_registrations' && c.method === 'GET' ? [200, [{ seats: 2 }]] : undefined);
  await call('POST', '/events/ev1/register', { name: 'Ada', email: 'a@x.co', seats: 2 });
  assert.equal(wrote('event_registrations')[0].body.status, 'waitlist');
  for (const change of [{ registration_open: false }, { starts_on: '2020-01-01' }]) {
    calls = [];
    answer = (c) => (c.path === 'events' ? [200, { ...event, ...change }] : undefined);
    assert.equal((await call('POST', '/events/ev1/register', { name: 'Ada', email: 'a@x.co' })).status, 409);
    assert.equal(wrote('event_registrations').length, 0);
  }
});

test('when the last seat goes in the same second, the answer of the database counts', async () => {
  answer = (c) => (c.path === 'events' ? [200, { ...event, capacity: 3 }] : c.path === 'event_registrations' ? [c.method === 'POST' ? 201 : 200, c.method === 'POST' ? [{ status: 'waitlist' }] : []] : undefined);
  const res = await call('POST', '/events/ev1/register', { name: 'Ada', email: 'a@x.co', seats: 2 });
  assert.deepEqual(await res.json(), { ok: true, waitlist: true });
});

test('bad registrations are refused, and registering twice looks the same as once', async () => {
  for (const b of [{ name: '', email: 'a@x.co' }, { name: 'A', email: 'nope' }, { name: 'A', email: 'a@x.co', seats: 99 }, { name: 'A', email: 'a@x.co', seats: 1.5 }]) assert.equal((await call('POST', '/events/ev1/register', b)).status, 400);
  answer = (c) => (c.path === 'events' ? [200, event] : c.path === 'event_registrations' ? (c.method === 'POST' ? [409, { code: '23505', message: 'duplicate' }] : [200, []]) : undefined);
  assert.equal((await call('POST', '/events/ev1/register', { name: 'Ada', email: 'a@x.co' })).status, 201);
});

test('the public pages stay up before migration 018', async () => {
  answer = (c) => [404, { code: 'PGRST205', message: `Could not find the table 'public.${c.path}'` }];
  for (const p of ['/events', '/posts']) { const r = await call('GET', p); assert.equal(r.status, 200); assert.deepEqual(await r.json(), []); }
});

test('a scheduled article is private until its time, and a draft is never announced', async () => {
  const soon = new Date(Date.now() + 3600e3).toISOString(), past = new Date(Date.now() - 3600e3).toISOString();
  answer = (c) => (c.path === 'essays' ? [200, [{ id: '1', title: 'Later', published: true, publish_at: soon, created_at: past }, { id: '2', title: 'Now', published: true, publish_at: past, created_at: past }]] : undefined);
  assert.deepEqual((await (await call('GET', '/essays')).json()).map((e) => e.title), ['Now']);
  answer = (c) => (c.path === 'essays' ? [200, { id: '1', title: 'Later', published: true, publish_at: soon }] : undefined);
  assert.equal((await call('GET', '/essays/1')).status, 404);
});

test('before migration 018, a draft is refused instead of being published', async () => {
  const author = as({ is_author: true });
  answer = (c) => author(c) || (c.path.startsWith('/auth/v1/admin') ? [200, []] : c.path === 'essays' && c.method === 'POST' && 'section' in (c.body || {}) ? [400, { code: 'PGRST204', message: "Could not find the 'announced_at' column" }] : undefined);
  const r = await call('POST', '/essays', { title: 'T', excerpt: 'E', category: 'Africa', year: 2026, published: false }, token);
  assert.equal(r.status, 503);
  assert.equal(wrote('essays').length, 1);
});

test('each due article is announced once', async () => {
  let claimed = false;
  answer = (c) => (c.path !== 'essays' ? undefined : c.method === 'GET' ? [200, [{ id: '1', title: 'T' }]] : [200, claimed ? [] : ((claimed = true), [{ id: '1' }])]);
  assert.equal(await announceDue(), 1);
  assert.equal(await announceDue(), 0);
});

test('a visit is counted by page name only', async () => {
  await call('POST', '/staff/view', { page: 'home' });
  await call('POST', '/staff/view', { page: '<script>' });
  await call('POST', '/staff/view', { page: 'made-up' });
  assert.deepEqual(calls.map((c) => [c.path, c.body]), [['rpc/count_page_view', { p_page: 'home' }]]);
  const { PAGES } = await import('../routes/staff.js');
  const app = readFileSync(new URL('../../frontend/app.html', import.meta.url), 'utf8');
  const views = [...app.matchAll(/<div class="view[^>]* id="view-([\w-]+)"/g)].map((m) => m[1]).filter((v) => v !== 'admin');
  assert.deepEqual([...PAGES].sort(), [...new Set(views)].sort());
});
