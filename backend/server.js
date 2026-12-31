import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import crypto from 'node:crypto';
import * as Sentry from '@sentry/node';

import './lib/asyncRoutes.js';
import { limit } from './lib/limit.js';
// { "toString": 1 } in a body makes String() and Number() throw, so those keys are dropped.
const json = (max) => express.json({ limit: max, reviver: (k, v) => (k === 'toString' || k === 'valueOf' ? undefined : v) });
import { plainErrors, finalError } from './lib/errors.js';
import authRoutes from './routes/auth.js';
import bookRoutes from './routes/books.js';
import essayRoutes from './routes/essays.js';
import commentRoutes from './routes/comments.js';
import orderRoutes from './routes/orders.js';
import bookclubRoutes from './routes/bookclub.js';
import audiobookRoutes from './routes/audiobook.js';
import mediaRoutes from './routes/media.js';
import settingsRoutes from './routes/settings.js';
import analyticsRoutes from './routes/analytics.js';
import devRoutes from './routes/dev.js';
import readingRoutes from './routes/reading.js';
import newsletterRoutes from './routes/newsletter.js';
import telemetryRoutes from './routes/telemetry.js';
import shippingRoutes from './routes/shipping.js';
import galleryRoutes from './routes/gallery.js';
import searchRoutes from './routes/search.js';
import contactRoutes from './routes/contact.js';
import pushRoutes from './routes/push.js';
import narrationRoutes from './routes/narration.js';
import postRoutes from './routes/posts.js';
import eventRoutes from './routes/events.js';
import staffRoutes from './routes/staff.js';
import webhookRoutes from './routes/webhooks.js';
import { changes, trackChanges } from './lib/changes.js';
import { startScheduler } from './lib/scheduler.js';
import { loadServerConfig } from './lib/serverConfig.js';

const app = express();
app.set('trust proxy', 1);
if (process.env.SENTRY_DSN) Sentry.init({ dsn: process.env.SENTRY_DSN, environment: process.env.NODE_ENV || 'development', tracesSampleRate: 0.1 });
app.use((req, res, next) => {
	const requestId = req.headers['x-request-id'] || crypto.randomUUID();
	req.requestId = requestId;
	res.setHeader('x-request-id', requestId);
	const startedAt = Date.now();
	res.on('finish', () => console.log(JSON.stringify({ type: 'request', request_id: requestId, method: req.method, path: req.path, status: res.statusCode, duration_ms: Date.now() - startedAt })));
	next();
});

const isProduction = process.env.NODE_ENV === 'production';

if (isProduction) {
	const required = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'STRIPE_PRICE_BOOKCLUB_MONTHLY', 'STRIPE_PRICE_BOOKCLUB_ANNUAL', 'FRONTEND_APP_URL'];
	const missing = required.filter((name) => !process.env[name]);
	const invalid = [process.env.STRIPE_SECRET_KEY, process.env.STRIPE_PRICE_BOOKCLUB_MONTHLY, process.env.STRIPE_PRICE_BOOKCLUB_ANNUAL].some((value) => value?.startsWith('sk_test_') || value?.startsWith('prod_'));
	if (missing.length || invalid) throw new Error(`Production configuration invalid${missing.length ? `; missing: ${missing.join(', ')}` : ''}${invalid ? '; Stripe must use live secret and price IDs' : ''}`);
}

const allowedOrigins = new Set([
	process.env.FRONTEND_URL,
	process.env.FRONTEND_APP_URL,
	process.env.STAGING_URL,
	'https://canwetalkvoice.com',
	'https://www.canwetalkvoice.com',
	...(isProduction ? [] : ['http://127.0.0.1:5500', 'http://localhost:5500'])
].filter(Boolean));

app.use(helmet({
	contentSecurityPolicy: false,
	crossOriginEmbedderPolicy: false
}));
app.use(cors({ origin: (origin, callback) => {
	if (!origin || allowedOrigins.has(origin)) return callback(null, true);
	return callback(null, false);
} }));

// What changed last (gallery, books, essays, settings). Open pages ask every 25 seconds, so it sits
// before the general limit: many phones can share one address on a mobile network.
app.get('/api/changes', (req, res) => { res.set('Cache-Control', 'no-store'); res.json(changes()); });

// version: the commit Render runs, so anyone can see that a publishing has arrived.
app.get('/api/health', (req, res) => res.json({ ok: true, version: (process.env.RENDER_GIT_COMMIT || '').slice(0, 7) }));

// Stripe's own messages: never limited (every one of them is a payment), and they need the RAW body
// for the signature check, so they come before express.json().
app.use('/api/webhooks', express.raw({ type: 'application/json' }), webhookRoutes);

// One page load asks about 15 questions, and on a mobile network or an event's wifi many people share one
// address. So reading has a wide limit; changing things a smaller one; and emails and payments their own.
const reads = (req) => req.method === 'GET' || req.method === 'HEAD';
app.use('/api', limit(15, 5000, { skip: (req) => !reads(req) }), limit(15, 1000, { skip: reads }), plainErrors);
app.use('/api/auth/welcome', limit(60, 40));
app.use('/api/orders/checkout', limit(15, 40));

// A full book manuscript runs to several hundred kilobytes, so the book
// routes take up to 5 MB, and a long article up to 1 MB. Everything else keeps the tight 100 KB
// limit. The first parser to run marks the body as read and the second skips it.
app.use('/api/books', json('5mb'));
app.use(['/api/essays', '/api/posts'], json('1mb'));
app.use(json('100kb'));

app.use('/api/auth', authRoutes);
app.use('/api/books', trackChanges('books'), bookRoutes);
app.use('/api/essays', trackChanges('essays'), essayRoutes);
app.use('/api/comments', commentRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/bookclub', bookclubRoutes);
app.use('/api/audiobook', audiobookRoutes);
app.use('/api/media', mediaRoutes);
app.use('/api/settings', trackChanges('settings'), settingsRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/dev', devRoutes);
app.use('/api/reading', readingRoutes);
app.use('/api/newsletter/subscribe', limit(60, 40));
app.use('/api/newsletter', newsletterRoutes);
// Public browser error reporting. Open on purpose, because the errors worth
// knowing about happen to readers, not to the developer. Rate limited so it
// cannot be used to flood the log.
app.use('/api/telemetry', limit(1, 60), telemetryRoutes);
app.use('/api/shipping', shippingRoutes);
app.use('/api/contact', limit(60, 25, { skip: (req) => req.method !== 'POST' || !['/', '/words'].includes(req.path) }), contactRoutes);
app.use('/api/gallery', trackChanges('gallery'), galleryRoutes);
app.use('/api/posts', trackChanges('posts'), postRoutes);
app.use('/api/events', trackChanges('events'), eventRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/narration', narrationRoutes);
app.use('/api/push', limit(1, 90), pushRoutes);

app.get('/', (req, res) => res.json({
	name: 'The Misfit Voice Foundation API',
	status: 'online',
	health: '/api/health'
}));

app.use(finalError);

const port = process.env.PORT || 4000;
// Fill in settings missing on Render from the private server-config file (notification keys).
await loadServerConfig();
startScheduler();
app.listen(port, () => console.log(`Can We Talk? API running on port ${port}`));