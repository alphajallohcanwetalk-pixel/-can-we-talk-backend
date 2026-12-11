// The real routes against a fake Supabase, Stripe and Resend: nothing leaves this computer.
import { test, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import './asyncRoutes.js';

Object.assign(process.env, {
  SUPABASE_URL: 'http://supabase.test', SUPABASE_SERVICE_ROLE_KEY: 'test', STRIPE_SECRET_KEY: 'sk_test_x',
  STRIPE_WEBHOOK_SECRET: 'whsec_test', RESEND_API_KEY: 're_test',
});

let calls = [];
let answer = () => undefined; // (method, table or host path, body) => [status, json] or undefined
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url ?? input);
  if (url.hostname === '127.0.0.1') return realFetch(input, init);
  const call = { method: init.method || 'GET', path: url.pathname.replace('/rest/v1/', ''), url, body: init.body ? JSON.parse(init.body) : null };
  calls.push(call);
  const [status, json] = answer(call) || [200, url.hostname === 'api.resend.com' ? { id: 'e1' } : []];
  return new Response(status === 204 ? null : JSON.stringify(json), { status, headers: { 'content-type': 'application/json' } });
};

const { stripe } = await import('./stripe.js');
const { default: webhooks } = await import('../routes/webhooks.js');
const { default: auth } = await import('../routes/auth.js');
const { default: shipping } = await import('../routes/shipping.js');
const { sendNewEssayAlert, sendContactToAuthor } = await import('./email.js');

const app = express();
app.use('/webhooks', express.raw({ type: 'application/json' }), webhooks);
app.use(express.json());
app.get('/boom', async () => { throw new Error('boom'); });
app.use('/auth', auth);
app.use('/shipping', shipping);
app.use((err, req, res, next) => res.status(500).json({ error: err.message }));
const server = app.listen(0, '127.0.0.1');
await new Promise((ok) => server.once('listening', ok));
after(() => server.close());
beforeEach(() => { calls = []; answer = () => undefined; });

const call = (method, path, body, headers = {}) => realFetch(`http://127.0.0.1:${server.address().port}${path}`, {
  method, headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body),
});
const stripeEvent = (type, object) => {
  const payload = JSON.stringify({ id: 'evt_1', object: 'event', type, data: { object } });
  return call('POST', '/webhooks/stripe', payload, { 'stripe-signature': stripe.webhooks.generateTestHeaderString({ payload, secret: 'whsec_test' }) });
};
const joined = { payment_status: 'paid', subscription: 'sub_1', metadata: { book_club_user_id: 'u1', plan: 'monthly' } };
const signedIn = { authorization: 'Bearer token' };
const asUser = (c) => (c.path === '/auth/v1/user' ? [200, { id: '11111111-1111-4111-8111-111111111111', email: 'a@b.co', aud: 'authenticated' }] : undefined);

test('an error in an async route answers 500 instead of stopping the server', async () => {
  const res = await call('GET', '/boom');
  assert.equal(res.status, 500);
  assert.deepEqual(await res.json(), { error: 'boom' });
});

test('welcome refuses an email that is not text', async () => {
  assert.equal((await call('POST', '/auth/welcome', { email: ['a@b.co'], full_name: 'Test' })).status, 400);
});

test('joining the Book Club saves the subscription without ON CONFLICT', async () => {
  assert.equal((await stripeEvent('checkout.session.completed', joined)).status, 200);
  const insert = calls.find((c) => c.method === 'POST' && c.path === 'book_club_subscriptions');
  assert.equal(insert.body.stripe_subscription_id, 'sub_1');
  assert.equal(insert.url.searchParams.has('on_conflict'), false);
});

test('a membership that could not be saved answers 500, so Stripe tries again', async () => {
  answer = (c) => (c.method === 'POST' && c.path === 'book_club_subscriptions' ? [400, { code: 'XX000', message: 'down' }] : undefined);
  assert.equal((await stripeEvent('checkout.session.completed', joined)).status, 500);
});

test('the same Book Club event twice changes nothing', async () => {
  answer = (c) => (c.method === 'GET' && c.path === 'book_club_subscriptions' ? [200, [{ id: 's1' }]] : undefined);
  assert.equal((await stripeEvent('checkout.session.completed', joined)).status, 200);
  assert.equal(calls.some((c) => c.method !== 'GET'), false);
});

for (const [name, subs] of [['the membership cannot be checked', [500, { message: 'down' }]], ['a member has no saved subscription', [200, []]]]) {
  test(`an account is not deleted when ${name}`, async () => {
    answer = (c) => asUser(c) || (c.path === 'profiles' ? [200, { is_author: false, book_club_active: true }] : c.path === 'book_club_subscriptions' ? subs : undefined);
    const res = await call('DELETE', '/auth/account', { confirm: 'DELETE' }, signedIn);
    assert.ok(res.status >= 400);
    assert.equal(calls.some((c) => ['DELETE', 'PATCH'].includes(c.method)), false);
  });
}

test('a postage rate is updated, or added when new, without ON CONFLICT', async () => {
  for (const exists of [true, false]) {
    calls = [];
    answer = (c) => asUser(c)
      || (c.path === 'profiles' ? [200, { is_author: true }] : undefined)
      || (c.path.startsWith('/auth/v1/admin') ? [200, []] : undefined)
      || (c.path === 'shipping_rates' ? [200, c.method === 'PATCH' && !exists ? [] : c.method === 'PATCH' ? [{ country_code: 'KE' }] : { country_code: 'KE' }] : undefined);
    const res = await call('PUT', '/shipping/ke', { price_cents: 900 }, signedIn);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).country_code, 'KE');
    const writes = calls.filter((c) => c.path === 'shipping_rates');
    assert.deepEqual(writes.map((c) => c.method), exists ? ['PATCH'] : ['PATCH', 'POST']);
    assert.equal(writes.some((c) => c.url.searchParams.has('on_conflict')), false);
  }
});

test('new essay emails never show one member the address of another', async () => {
  const people = Array.from({ length: 150 }, (_, i) => `m${i}@x.co`);
  await sendNewEssayAlert(people, { id: 'e', title: 'T', excerpt: 'E' });
  assert.deepEqual(calls.map((c) => c.body.length), [100, 50]);
  assert.deepEqual(calls.flatMap((c) => c.body.map((m) => m.to)), people);
});

test('Reply on a contact message goes to the sender, and a refused email is an error', async () => {
  const msg = { name: 'Ada', email: 'ada@x.co', reason: 'Other', message: 'Hi' };
  await sendContactToAuthor('info@x.co', msg);
  assert.equal(calls[0].body.reply_to, 'ada@x.co');
  answer = () => [422, { name: 'validation_error', message: 'refused' }];
  await assert.rejects(sendContactToAuthor('info@x.co', msg), /refused/);
});
