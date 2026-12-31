import express from 'express';
import { supabaseAdmin } from '../lib/supabase.js';
import { requireAuth, can } from '../middleware/auth.js';
import { stripDashes, webAddress } from '../lib/validate.js';
import { sendEventRegistration } from '../lib/email.js';
import { limit } from '../lib/limit.js';

// The International Events page and its registrations (migration 018).
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const missing = (e) => ['42P01', 'PGRST205'].includes(e?.code) || /public\.event/.test(e?.message || '');
const text = (v, max) => (typeof v === 'string' && v.trim() ? stripDashes(v.trim()).slice(0, max) : null);
const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : null);

function read(b) {
  if (!text(b?.title, 300)) return null;
  const lines = Array.isArray(b.programme) ? b.programme : String(b.programme || '').split(/\r?\n/);
  const capacity = Number.parseInt(b.capacity, 10);
  return {
    title: text(b.title, 300), summary: text(b.summary, 4000), starts_on: day(b.starts_on), ends_on: day(b.ends_on),
    time_text: text(b.time_text, 120), venue: text(b.venue, 300), city: text(b.city, 120), country: text(b.country, 120),
    programme: lines.map((l) => text(l, 300)).filter(Boolean).slice(0, 40),
    poster_url: webAddress(b.poster_url), link_url: webAddress(b.link_url), registration_open: b.registration_open === true,
    capacity: capacity > 0 && capacity <= 100000 ? capacity : null, featured: b.featured === true,
    published: b.published !== false, updated_at: new Date().toISOString(),
  };
}

const router = express.Router();
router.get('/', async (req, res) => {
  const { data, error } = await supabaseAdmin.from('events').select('*').eq('published', true).order('starts_on', { nullsFirst: false });
  if (error) return missing(error) ? res.json([]) : res.status(500).json({ error: error.message });
  res.json(data.map(({ capacity, created_at, updated_at, published, ...e }) => e));
});

// POST /api/events/:id/register { name, email, country, seats, note, website } ("website" is a hidden bot trap)
router.post('/:id/register', limit(60, 60), async (req, res) => {
  const b = req.body || {};
  if (typeof b.website === 'string' && b.website.trim()) return res.status(201).json({ ok: true });
  const seats = Number(b.seats ?? 1);
  const row = { event_id: req.params.id, name: text(b.name, 120), email: String(b.email || '').trim().toLowerCase(), country: text(b.country, 120), seats, note: text(b.note, 1000) };
  if (!row.name || !EMAIL_RE.test(row.email) || row.email.length > 200) return res.status(400).json({ error: 'Please add your name and a valid email address.' });
  if (!Number.isInteger(seats) || seats < 1 || seats > 10) return res.status(400).json({ error: 'You can register between 1 and 10 people.' });

  const { data: event, error } = await supabaseAdmin.from('events').select('id,title,starts_on,city,country,registration_open,capacity,published').eq('id', row.event_id).maybeSingle();
  if (error || !event || !event.published) return res.status(404).json({ error: 'That event was not found.' });
  const today = new Date().toISOString().slice(0, 10);
  if (!event.registration_open || (event.starts_on && event.starts_on < today)) return res.status(409).json({ error: 'Registration for this event is closed.' });

  if (event.capacity) {
    const { data: taken, error: e2 } = await supabaseAdmin.from('event_registrations').select('seats').eq('event_id', event.id).in('status', ['new', 'confirmed']);
    if (e2) return res.status(500).json({ error: 'Your registration could not be saved. Please try again.' });
    if (taken.reduce((n, r) => n + r.seats, 0) + seats > event.capacity) row.status = 'waitlist';
  }
  // The database counts again as it saves (migration 021), so two people taking the last seat in the
  // same second cannot both get it. Its answer is the one that counts.
  let { data: saved, error: saveError } = await supabaseAdmin.from('event_registrations').insert(row).select('status');
  // Already registered: the same answer, so the form cannot be used to find out who is coming.
  // Someone who cancelled and changed their mind gets their place back.
  if (saveError?.code === '23505') {
    const again = await supabaseAdmin.from('event_registrations').update({ ...row, status: row.status || 'new' })
      .eq('event_id', event.id).eq('email', row.email).eq('status', 'cancelled').select('status');
    if (!again.error && !again.data?.length) return res.status(201).json({ ok: true, waitlist: row.status === 'waitlist' });
    saveError = again.error; saved = again.data;
  }
  if (saveError) return res.status(500).json({ error: 'Your registration could not be saved. Please try again.' });
  const waitlist = (saved?.[0]?.status || row.status) === 'waitlist';
  sendEventRegistration(row.email, row.name, event, waitlist).catch((err) =>
    console.error(JSON.stringify({ type: 'error', scope: 'event_email', message: err.message })));
  res.status(201).json({ ok: true, waitlist });
});

router.get('/manage', requireAuth, can('events'), async (req, res) => {
  const [events, regs] = await Promise.all([
    supabaseAdmin.from('events').select('*').order('starts_on', { ascending: false, nullsFirst: true }),
    supabaseAdmin.from('event_registrations').select('*').order('created_at', { ascending: false }).limit(5000),
  ]);
  const error = events.error || regs.error;
  if (error) return res.status(missing(error) ? 503 : 500).json({ error: missing(error) ? 'Run migration 018 first.' : error.message });
  res.json({ events: events.data, registrations: regs.data });
});
router.patch('/registrations/:id', requireAuth, can('events'), async (req, res) => {
  if (!['new', 'confirmed', 'waitlist', 'cancelled'].includes(req.body?.status)) return res.status(400).json({ error: 'Unknown status' });
  const { data, error } = await supabaseAdmin.from('event_registrations').update({ status: req.body.status }).eq('id', req.params.id).select().maybeSingle();
  if (error) return res.status(500).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'Not found' });
  res.json(data);
});
const save = (write) => async (req, res) => {
  const row = read(req.body);
  if (!row) return res.status(400).json({ error: 'Give the event a title.' });
  if (row.ends_on && row.starts_on && row.ends_on < row.starts_on) return res.status(400).json({ error: 'The event ends before it starts.' });
  const { data, error } = await write(row, req).select().maybeSingle();
  if (error) return res.status(500).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'Not found' });
  res.status(req.method === 'POST' ? 201 : 200).json(data);
};
router.post('/', requireAuth, can('events'), save((row) => supabaseAdmin.from('events').insert(row)));
router.put('/:id', requireAuth, can('events'), save((row, req) => supabaseAdmin.from('events').update(row).eq('id', req.params.id)));
router.delete('/:id', requireAuth, can('events'), async (req, res) => {
  const { error } = await supabaseAdmin.from('events').delete().eq('id', req.params.id);
  if (error?.code === '23503') return res.status(409).json({ error: 'People have registered for this event, so it cannot be deleted. Hide it instead.' });
  if (error) return res.status(500).json({ error: error.message });
  res.status(204).send();
});
export default router;
