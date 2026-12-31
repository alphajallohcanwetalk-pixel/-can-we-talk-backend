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
const { default: orders } = await import('../routes/orders.js');
const { default: books } = await import('../routes/books.js');
const { default: newsletter } = await import('../routes/newsletter.js');
const { default: push } = await import('../routes/push.js');
const { default: comments } = await import('../routes/comments.js');
const { default: contact } = await import('../routes/contact.js');
const { limit } = await import('./limit.js');
const { plainErrors, finalError } = await import('./errors.js');
const { sendNewEssayAlert, sendContactToAuthor, welcomeEmail, newEssayEmail, orderEmail } = await import('./email.js');
const { webAddress } = await import('./validate.js');

const app = express();
app.use('/webhooks', express.raw({ type: 'application/json' }), webhooks);
app.use(express.json());
app.get('/boom', async () => { throw new Error('boom'); });
app.use('/auth', auth);
app.use('/shipping', shipping);
app.use('/orders', orders);
app.use('/newsletter', newsletter);
app.use('/push', push);
app.use('/comments', comments);
app.use('/contact', contact);
app.use('/books', plainErrors, books);
app.get('/limited', limit(1, 2), (req, res) => res.json({ ok: true }));
app.use((err, req, res, next) => (/boom/.test(err.message) ? res.status(500).json({ error: err.message }) : finalError(err, req, res, next)));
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

// ---------- Orders and payments ----------
const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const address = { shipping_address: '1 Test Road, Nairobi', customer_name: 'Ada Test', customer_phone: '0700000000', country_code: 'KE' };
// A shop with one book. `format` changes what is on sale, `text` whether the eBook can be read.
const shop = ({ format = {}, text = 0, rates = [200, [{ country_code: 'KE', country_name: 'Kenya', price_cents: 800, free_over_cents: null }]] } = {}) => (c) => {
  if (asUser(c)) return asUser(c);
  if (c.path === 'books' && c.method === 'HEAD') return [200, []];
  if (c.path === 'books') return [200, { id: A, title: 'Test Book', is_active: true }];
  if (c.path === 'book_formats') return [200, { id: 'f1', book_id: A, format_name: 'Paperback', price_cents: 1000, stock_count: null, is_offered: true, ...format }];
  if (c.path === 'shipping_rates') return rates;
  if (c.path === 'orders') return [200, { id: A }];
  return undefined;
};
let sessions = [];
stripe.checkout.sessions.create = async (o) => { sessions.push(o); return { id: 'cs_1', url: 'https://checkout.test/1' }; };
const buy = (items, extra = {}) => { sessions = []; return call('POST', '/orders/checkout', { items, ...address, ...extra }, signedIn); };

test('a printed book is charged with its postage', async () => {
  answer = shop();
  assert.equal((await buy([{ book_id: A, format_name: 'Paperback', qty: 2, signed: true }])).status, 200);
  assert.deepEqual(sessions[0].line_items.map((l) => [l.price_data.product_data.name, l.price_data.unit_amount, l.quantity]),
    [['Test Book (Paperback, signed)', 1000, 2], ['Postage to Kenya', 800, 1]]);
  assert.equal(sessions[0].payment_intent_data.metadata.order_id, A);
});

test('an eBook with no text cannot be sold', async () => {
  answer = shop({ format: { format_name: 'eBook' } });
  const res = await buy([{ book_id: A, format_name: 'eBook', qty: 1 }]);
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /not ready yet/);
  assert.equal(sessions.length, 0);
});

test('two lines of the same book cannot take more than the stock', async () => {
  answer = shop({ format: { stock_count: 5 } });
  const line = { book_id: A, format_name: 'Paperback', qty: 3 };
  assert.equal((await buy([line])).status, 200);
  assert.equal((await buy([line, { ...line, signed: true }])).status, 400);
});

test('no order is taken when the postage cannot be read, or the cart is damaged', async () => {
  answer = shop({ rates: [500, { message: 'down' }] });
  assert.equal((await buy([{ book_id: A, format_name: 'Paperback', qty: 1 }])).status, 503);
  assert.equal((await buy([null])).status, 400);
  assert.equal(calls.some((c) => c.path === 'orders'), false);
});

const paid = { id: 'cs_1', payment_status: 'paid', metadata: { order_id: A } };
const fullOrder = { id: A, status: 'pending', total_cents: 1800, customer_name: 'Ada Test', customer_phone: '0700000000', shipping_address: '1 Test Road, Nairobi',
  profiles: { email: 'ada@x.co', language: 'en' }, order_items: [{ book_id: A, format_name: 'Paperback', qty: 1, unit_price_cents: 1000, signed: true, books: { title: 'Test Book' } }] };

test('a paid order is emailed to the buyer and to the people who pack it, once', async () => {
  let status = 'pending';
  answer = (c) => {
    if (c.path === 'orders' && c.method === 'PATCH') { const first = status === 'pending'; status = 'paid'; return [200, first ? [{ id: A }] : []]; }
    if (c.path === 'orders') return [200, [fullOrder]];
    if (c.path === 'book_formats' && c.method === 'GET') return [200, [{ id: 'f1', stock_count: 4 }]];
    return undefined;
  };
  assert.deepEqual((await Promise.all([1, 2].map(() => stripeEvent('checkout.session.completed', paid)))).map((r) => r.status), [200, 200]);
  const mails = calls.filter((c) => c.url.hostname === 'api.resend.com').map((c) => c.body);
  assert.equal(mails.length, 2);
  assert.ok(mails[0].to.includes('books@canwetalkvoice.com'));
  assert.match(mails[0].html, /1 Test Road, Nairobi/);
  assert.match(mails[0].html, /0700000000/);
  assert.equal([].concat(mails[1].to)[0], 'ada@x.co');
  assert.deepEqual(calls.filter((c) => c.path === 'book_formats' && c.method === 'PATCH').map((c) => c.body), [{ stock_count: 3 }]);
});

test('an order that cannot be read is not marked paid, so Stripe tries again', async () => {
  answer = (c) => (c.path === 'orders' ? [500, { message: 'down' }] : undefined);
  assert.equal((await stripeEvent('checkout.session.completed', paid)).status, 500);
  assert.equal(calls.some((c) => c.method === 'PATCH'), false);
});

test('a cancelled membership ends, unless another one is still running, and a failure is retried', async () => {
  for (const running of [[], [{ plan: 'annual' }]]) {
    calls = [];
    answer = (c) => (c.path === 'book_club_subscriptions' ? [200, c.method === 'PATCH' ? [{ user_id: 'u1' }] : running] : undefined);
    assert.equal((await stripeEvent('customer.subscription.deleted', { id: 'sub_1', status: 'canceled' })).status, 200);
    assert.equal(calls.find((c) => c.path === 'profiles').body.book_club_active, running.length > 0);
  }
  answer = (c) => (c.path === 'book_club_subscriptions' ? [500, { message: 'down' }] : undefined);
  assert.equal((await stripeEvent('customer.subscription.deleted', { id: 'sub_1', status: 'canceled' })).status, 500);
});

test('a full refund marks the order refunded', async () => {
  assert.equal((await stripeEvent('charge.refunded', { refunded: true, metadata: { order_id: A } })).status, 200);
  assert.deepEqual(calls.find((c) => c.path === 'orders').body, { status: 'refunded' });
});

// ---------- Protection ----------
test('the limit counts each visitor, not the server in front', async () => {
  const visit = (ip) => call('GET', '/limited', undefined, { 'cf-connecting-ip': ip }).then((r) => r.status);
  assert.deepEqual([await visit('1.1.1.1'), await visit('1.1.1.1'), await visit('1.1.1.1'), await visit('2.2.2.2')], [200, 200, 429, 200]);
});

test('visitors never see database wording, and a bad id is not found', async () => {
  answer = (c) => (c.path === 'books' ? [400, { message: 'relation "secret" is broken' }] : undefined);
  const res = await call('GET', '/books');
  assert.equal(res.status, 500);
  assert.doesNotMatch((await res.json()).error, /secret/);
  assert.equal((await call('GET', '/books/%E0%A4%A')).status, 400);
});

test('when the second factor cannot be checked, a password alone is not enough', async () => {
  answer = (c) => asUser(c) || (c.path === 'profiles' ? [200, { is_author: true }] : c.path.startsWith('/auth/v1/admin') ? [500, { message: 'down' }] : undefined);
  assert.equal((await call('PUT', '/shipping/ke', { price_cents: 900 }, signedIn)).status, 503);
});

test('the newsletter form sends one confirmation, and someone who left must confirm again', async () => {
  answer = (c) => (c.path === 'newsletter_subscribers' ? [200, c.method === 'GET' ? [{ id: 'n1', token: 't', confirmed_at: 'x', unsubscribed_at: 'y' }] : { id: 'n1', token: 't' }] : undefined);
  for (let i = 0; i < 3; i += 1) assert.equal((await call('POST', '/newsletter/subscribe', { email: 'left@x.co' })).status, 200);
  assert.equal(calls.filter((c) => c.url.hostname === 'api.resend.com').length, 1);
  assert.equal(calls.find((c) => c.method === 'PATCH').body.confirmed_at, null);
});

test('devices can only register addresses of real notification services', async () => {
  const sub = (endpoint) => call('POST', '/push/subscribe', { subscription: { endpoint, keys: { p256dh: 'a', auth: 'b' } } }).then((r) => r.status);
  assert.equal(await sub('https://169.254.169.254/x'), 400);
  assert.equal(await sub('https://fcm.googleapis.com.evil.example/x'), 400);
  assert.equal(await sub('https://fcm.googleapis.com/fcm/send/abc'), 201);
  assert.equal(await sub('https://web.push.apple.com/abc'), 201);
});

test('editing a book never adds a paperback, and an empty stock stays unlimited', async () => {
  const staff = (c) => asUser(c) || (c.path === 'profiles' ? [200, { is_author: true }] : c.path.startsWith('/auth/v1/admin') ? [200, []] : undefined);
  answer = (c) => staff(c) || (c.path === 'books' ? [200, { id: A, title: 'T' }] : c.path === 'book_formats' && c.method === 'GET' ? [200, []] : undefined);
  assert.equal((await call('PUT', `/books/${A}`, { description: 'New', price: 7 }, signedIn)).status, 200);
  assert.equal(calls.some((c) => c.path === 'book_formats' && c.method === 'POST'), false);
  answer = (c) => staff(c) || (c.path === 'books' ? [200, c.method === 'POST' ? { id: A, title: 'T' } : []] : undefined);
  await call('POST', '/books', { title: 'T', description: 'D', formats: [{ format_name: 'Paperback', price_cents: 100, stock_count: null }] }, signedIn);
  assert.equal(calls.find((c) => c.path === 'book_formats' && c.method === 'POST').body[0].stock_count, null);
  assert.equal((await call('POST', `/books/${A}/formats`, { format_name: 'eBook', price_cents: -500 }, signedIn)).status, 400);
});

test('comments carry a badge for annual members and no account details', async () => {
  answer = (c) => (c.path === 'comments' ? [200, [{ id: 'c1', user_id: 'u1', body: 'Hi', profiles: { full_name: 'Ada', book_club_active: true, book_club_plan: 'annual' } }]] : undefined);
  const [c] = await (await call('GET', `/comments?target_type=book&target_id=${A}`)).json();
  assert.deepEqual(c, { id: 'c1', body: 'Hi', profiles: { full_name: 'Ada' }, member: true });
});

test('a link typed as a name stays out of emails, and typed web addresses are completed', () => {
  assert.match(welcomeEmail('en', 'www.evil.example/x').html, /Welcome, there/);
  assert.match(welcomeEmail('en', 'J.R. Test').html, /Welcome, J\.R\./);
  assert.match(newEssayEmail('en', { id: A, title: 'T', excerpt: 'E' }).html, new RegExp(`/essay/${A}`));
  assert.equal(webAddress('www.example.org/page'), 'https://www.example.org/page');
  assert.equal(webAddress(' https://example.org '), 'https://example.org');
  for (const bad of ['javascript:alert(1)', 'hello', '', null]) assert.equal(webAddress(bad), null);
});

test('an article goes to confirmed newsletter readers and members once, each with a link to leave', async () => {
  let sent = null;
  answer = (c) => asUser(c) || (c.path === 'profiles' ? [200, c.url.searchParams.has('book_club_active') ? [{ email: 'member@x.co' }, { email: 'gone@x.co' }] : { is_author: true }]
    : c.path.startsWith('/auth/v1/admin') ? [200, []]
    : c.path === 'newsletter_subscribers' ? [200, c.url.searchParams.has('confirmed_at') ? [{ email: 'a@x.co', token: 'ta' }] : [{ email: 'gone@x.co' }]]
    : c.path === 'essays' ? (c.method === 'PATCH' ? [200, sent ? [] : [(sent = { id: A })]] : [200, { id: A, title: 'T', excerpt: 'E', published: true }]) : undefined);
  assert.deepEqual(await (await call('POST', '/newsletter/send', { essay_id: A }, signedIn)).json(), { sent: 2 });
  const mails = calls.filter((c) => c.url.hostname === 'api.resend.com').flatMap((c) => c.body);
  assert.deepEqual(mails.map((m) => m.to).flat().sort(), ['a@x.co', 'member@x.co']);
  assert.match(mails.find((m) => [m.to].flat()[0] === 'a@x.co').headers['List-Unsubscribe'], /unsubscribe\/ta>/);
  assert.equal((await call('POST', '/newsletter/send', { essay_id: A }, signedIn)).status, 409);
  answer = asUser; assert.equal((await call('POST', '/newsletter/send', { essay_id: A }, signedIn)).status, 403);
});

test('one reader counts once in the average rating', async () => {
  answer = (c) => (c.path === 'comments' ? [200, [{ user_id: 'u1', rating: 1 }, { user_id: 'u1', rating: 5 }, { user_id: 'u2', rating: 4 }]] : undefined);
  assert.deepEqual(await (await call('GET', `/comments/summary?target_type=book&target_id=${A}`)).json(), { average: 4.5, count: 2 });
});

test('an order of eBooks only does not promise a parcel', () => {
  const html = (f) => orderEmail('en', { id: 'abcdef123456', total_cents: 1, items: [{ title: 'B', format_name: f, qty: 1, unit_price_cents: 1 }] }).html;
  assert.match(html('eBook'), /Your eBook is ready/); assert.match(html('Paperback'), /will ship/);
});

test('cancelling the Book Club stops the next payment and says until when it stays open', async () => {
  const { default: bookclub } = await import('../routes/bookclub.js');
  const s = express().use(express.json()).use('/bookclub', bookclub).listen(0, '127.0.0.1');
  await new Promise((ok) => s.once('listening', ok));
  const press = () => realFetch(`http://127.0.0.1:${s.address().port}/bookclub/cancel`, { method: 'POST', headers: signedIn });
  const real = stripe.subscriptions.update, asked = [];
  stripe.subscriptions.update = async (id, change) => { asked.push([id, change]); return { cancel_at: 1893456000 }; };
  try {
    answer = (c) => asUser(c);
    assert.equal((await press()).status, 404);
    answer = (c) => asUser(c) || (c.path === 'book_club_subscriptions' ? [200, [{ stripe_subscription_id: 'sub_1' }]] : undefined);
    assert.deepEqual(await (await press()).json(), { ok: true, until: '2030-01-01T00:00:00.000Z' });
    assert.deepEqual(asked, [['sub_1', { cancel_at_period_end: true }]]);
    stripe.subscriptions.update = async () => { throw new Error('down'); };
    assert.equal((await press()).status, 502);
  } finally { stripe.subscriptions.update = real; s.close(); }
});

test('a chapter refunded in full locks again; a part refund changes nothing', async () => {
  const about = { chapter_purchase_user_id: 'u1', chapter_id: 'c1' };
  const gone = () => calls.filter((c) => c.path === 'chapter_purchases' && c.method === 'DELETE');
  assert.equal((await stripeEvent('charge.refunded', { refunded: false, metadata: about })).status, 200);
  assert.equal(gone().length, 0);
  assert.equal((await stripeEvent('charge.refunded', { refunded: true, metadata: about })).status, 200);
  assert.equal(gone()[0].url.searchParams.get('user_id'), 'eq.u1'); assert.equal(gone()[0].url.searchParams.get('chapter_id'), 'eq.c1');
  // Bought before the payment itself carried the details.
  const real = stripe.checkout.sessions.list; calls = [];
  stripe.checkout.sessions.list = async (q) => (assert.equal(q.payment_intent, 'pi_1'), { data: [{ metadata: about }] });
  try { assert.equal((await stripeEvent('charge.refunded', { refunded: true, metadata: {}, payment_intent: 'pi_1' })).status, 200); assert.equal(gone().length, 1); }
  finally { stripe.checkout.sessions.list = real; }
  answer = (c) => (c.path === 'chapter_purchases' ? [500, { message: 'down' }] : undefined);
  assert.equal((await stripeEvent('charge.refunded', { refunded: true, metadata: about })).status, 500);
});

test('only one payment page can be open for the same membership or chapter', async () => {
  const [{ default: bookclub }, { default: audiobook }] = await Promise.all([import('../routes/bookclub.js'), import('../routes/audiobook.js')]);
  Object.assign(process.env, { STRIPE_PRICE_BOOKCLUB_MONTHLY: 'price_1', FRONTEND_APP_URL: 'https://x.test/' });
  const s = express().use(express.json()).use('/bookclub', bookclub).use('/audiobook', audiobook).listen(0, '127.0.0.1');
  await new Promise((ok) => s.once('listening', ok));
  const post = (path, body) => realFetch(`http://127.0.0.1:${s.address().port}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...signedIn }, body: JSON.stringify(body || {}) });
  const join = () => post('/bookclub/subscribe', { plan: 'monthly' }), buy = () => post('/audiobook/chapters/c1/buy');
  const api = stripe.checkout.sessions, real = { ...api, list: api.list, create: api.create, expire: api.expire, retrieve: api.retrieve }, pay = stripe.paymentIntents.retrieve;
  const me = '11111111-1111-4111-8111-111111111111';
  let recent = [], made = 0, closed = [];
  api.list = () => ({ autoPagingToArray: async () => recent });
  api.create = async (o) => { made += 1; await new Promise((r) => setTimeout(r, 30)); return { url: `https://pay.test/${made}`, o }; };
  api.expire = async (id) => { closed.push(id); };
  try {
    answer = (c) => asUser(c) || (c.path === 'profiles' ? [200, { book_club_active: false, is_author: false }] : c.path === 'audiobook_chapters' ? [200, { id: 'c1', title: 'One', price_cents: 300 }] : undefined);
    // Two presses in the same second: one page.
    assert.deepEqual((await Promise.all([join(), join()])).map((r) => r.status).sort(), [200, 409]); assert.equal(made, 1);
    // An older page still open is closed first; other people's pages are left alone.
    recent = [{ id: 'cs_mine', status: 'open', metadata: { book_club_user_id: me } }, { id: 'cs_other', status: 'open', metadata: { book_club_user_id: 'x' } }, { id: 'cs_ch', status: 'open', metadata: { chapter_purchase_user_id: me, chapter_id: 'c1' } }];
    assert.equal((await join()).status, 200); assert.deepEqual(closed, ['cs_mine']);
    assert.equal((await buy()).status, 200); assert.deepEqual(closed, ['cs_mine', 'cs_ch']);
    // Paid, but the news from Stripe has not arrived yet.
    recent = [{ id: 'cs_paid', status: 'complete', subscription: 'sub_9', metadata: { book_club_user_id: me } }]; made = 0;
    assert.equal((await join()).status, 409); assert.equal(made, 0);
    // Paid in the moment it is being closed.
    recent = [{ id: 'cs_mine', status: 'open', metadata: { book_club_user_id: me } }];
    api.expire = async () => { throw new Error('not open'); }; api.retrieve = async () => ({ status: 'complete' });
    assert.equal((await join()).status, 409); assert.equal(made, 0);
    // A chapter bought, refunded, and wanted again.
    recent = [{ id: 'cs_ch', status: 'complete', payment_intent: 'pi_1', metadata: { chapter_purchase_user_id: me, chapter_id: 'c1' } }];
    stripe.paymentIntents.retrieve = async () => ({ status: 'succeeded', latest_charge: { refunded: false } });
    assert.equal((await buy()).status, 409);
    stripe.paymentIntents.retrieve = async () => ({ status: 'succeeded', latest_charge: { refunded: true } });
    assert.equal((await buy()).status, 200);
  } finally { Object.assign(api, real); stripe.paymentIntents.retrieve = pay; s.close(); }
});

test('people who share one address (mobile network, event wifi) can all read the site', async () => {
  const { readFileSync } = await import('node:fs');
  const [, reads] = readFileSync(new URL('../server.js', import.meta.url), 'utf8').match(/app\.use\('\/api', limit\(15, (\d+), \{ skip: \(req\) => !reads\(req\) \}\)/);
  assert.ok(Number(reads) >= 15 * 200, 'at least 200 people opening a page in 15 minutes');
});

test('better words from readers are kept and emailed, never more than twenty, only for our languages', async () => {
  const words = Array.from({ length: 30 }, (_, i) => ({ en: `Word ${i}`, word: `Wɔd <b>${i}</b>` }));
  const res = await call('POST', '/contact/words', { lang: 'kri', name: 'Fatmata', words: [{ en: 'Home', word: '  ' }, ...words] });
  assert.equal(res.status, 201);
  const kept = calls.find((c) => c.path === 'contact_messages');
  assert.equal(kept.method, 'POST');
  assert.equal(kept.body.reason, 'Translation');
  assert.match(kept.body.message, /^Better words for kri\n\nWord 0\n= Wɔd/);
  assert.doesNotMatch(kept.body.message, /Home|Word 19/);
  const mail = calls.find((c) => c.url.hostname === 'api.resend.com');
  assert.ok(mail && !mail.body.html.includes('<b>0</b>'), 'what readers type is never markup in the email');
  for (const bad of [{ lang: 'kri', words: [] }, { lang: 'en', words }, { lang: 'xx', words }, { lang: 'kri', words: 'x' }, {}]) {
    calls = [];
    assert.equal((await call('POST', '/contact/words', bad)).status, 400);
    assert.equal(calls.length, 0);
  }
});
