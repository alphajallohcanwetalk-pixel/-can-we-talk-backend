import express from 'express';
import { supabaseAdmin } from '../lib/supabase.js';
import { isLang, reqLang } from '../lib/i18n.js';
import { requireAuth, can } from '../middleware/auth.js';
import { sendNewsletterConfirmation, sendEssayToNewsletter } from '../lib/email.js';
import { stripDashes } from '../lib/validate.js';

const router = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const notMigrated = (error) => /newsletter_subscribers/.test(error?.message || '');

// POST /api/newsletter/subscribe  { email, full_name }
//
// Double opt in: the row is created unconfirmed and nothing is sent to it until
// the address is confirmed from the inbox. That keeps someone from signing up a
// stranger, and keeps the list clean enough that it does not damage the sending
// reputation the Resend domain depends on.
// One confirmation email per address every ten minutes, so the form cannot fill a stranger's inbox.
const lastSent = new Map();
const COOLDOWN = 10 * 60 * 1000;
function sentRecently(email) {
  const now = Date.now();
  for (const [who, at] of lastSent) if (now - at > COOLDOWN) lastSent.delete(who);
  if (lastSent.has(email)) return true;
  lastSent.set(email, now);
  return false;
}

router.post('/subscribe', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const fullName = typeof req.body?.full_name === 'string' ? stripDashes(req.body.full_name.trim()).slice(0, 120) : null;

  if (!EMAIL_RE.test(email) || email.length > 200) {
    return res.status(400).json({ error: 'Please enter a valid email address' });
  }

  const { data: existing, error: lookupError } = await supabaseAdmin
    .from('newsletter_subscribers')
    .select('id, token, confirmed_at, unsubscribed_at')
    .ilike('email', email.replace(/[\\%_]/g, '\\$&')) // an underscore would match any letter
    .maybeSingle();

  if (lookupError && notMigrated(lookupError)) {
    return res.status(503).json({ error: 'The newsletter is not set up yet', hint: 'Run migration 011.' });
  }

  let row = existing;
  if (existing) {
    // Re-subscribing after leaving should work, and should go through
    // confirmation again rather than silently reactivating.
    if (existing.unsubscribed_at || !existing.confirmed_at) {
      const { data: updated } = await supabaseAdmin
        .from('newsletter_subscribers')
        // Only the confirmation link brings back someone who left; typing their address here does not.
        .update({ confirmed_at: null, full_name: fullName || undefined })
        .eq('id', existing.id)
        .select()
        .single();
      row = updated || existing;
    } else {
      // Already on the list. Say the same thing either way, so this form cannot
      // be used to test whether an address is subscribed.
      return res.json({ ok: true });
    }
  } else {
    const { data: created, error } = await supabaseAdmin
      .from('newsletter_subscribers')
      .insert({ email, full_name: fullName })
      .select()
      .single();
    if (error) return res.status(500).json({ error: 'Could not sign you up' });
    row = created;
  }

  if (sentRecently(email)) return res.json({ ok: true });
  try {
    await sendNewsletterConfirmation(email, fullName, row.token, isLang(req.body?.language) ? req.body.language : reqLang(req));
  } catch (mailError) {
    lastSent.delete(email); // it did not go out: the person may try again
    console.error(JSON.stringify({ type: 'error', scope: 'newsletter_confirmation', message: mailError.message }));
  }
  res.json({ ok: true });
});

// GET /api/newsletter/confirm/:token
router.get('/confirm/:token', async (req, res) => {
  const { data, error } = await supabaseAdmin
    .from('newsletter_subscribers')
    .update({ confirmed_at: new Date().toISOString(), unsubscribed_at: null })
    .eq('token', req.params.token)
    .select('email')
    .maybeSingle();

  const target = process.env.FRONTEND_APP_URL || 'https://canwetalkvoice.com';
  if (error || !data) return res.redirect(`${target}/?newsletter=invalid`);
  res.redirect(`${target}/?newsletter=confirmed`);
});

// GET /api/newsletter/unsubscribe/:token
// A link in an email must work without signing in, so the token is the proof.
router.get('/unsubscribe/:token', async (req, res) => {
  const { data, error } = await supabaseAdmin
    .from('newsletter_subscribers')
    .update({ unsubscribed_at: new Date().toISOString() })
    .eq('token', req.params.token)
    .select('email')
    .maybeSingle();

  const target = process.env.FRONTEND_APP_URL || 'https://canwetalkvoice.com';
  if (error || !data) return res.redirect(`${target}/?newsletter=invalid`);
  res.redirect(`${target}/?newsletter=unsubscribed`);
});

// The button mail apps show themselves (RFC 8058) posts here.
router.post('/unsubscribe/:token', async (req, res) => {
  const { error } = await supabaseAdmin.from('newsletter_subscribers').update({ unsubscribed_at: new Date().toISOString() }).eq('token', req.params.token);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ ok: true });
});

// The database hands out at most 1,000 rows at a time.
async function everyRow(query) {
  const all = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await query().range(from, from + 999);
    if (error) throw error;
    all.push(...data);
    if (data.length < 1000) return all;
  }
}

// POST /api/newsletter/send { essay_id }: emails one published article to everyone who confirmed,
// and to Book Club members, who are promised every new essay. Each article goes out once.
router.post('/send', requireAuth, can('newsletter'), async (req, res) => {
  const id = String(req.body?.essay_id || '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'Choose an article first.' });
  const { data: essay } = await supabaseAdmin.from('essays').select('*').eq('id', id).maybeSingle();
  if (!essay || essay.published === false || (essay.publish_at && new Date(essay.publish_at) > new Date())) {
    return res.status(409).json({ error: 'Only an article that is already on the site can be emailed.' });
  }
  let list, members, left;
  try {
    list = await everyRow(() => supabaseAdmin.from('newsletter_subscribers').select('email,token').not('confirmed_at', 'is', null).is('unsubscribed_at', null).order('id'));
    members = await everyRow(() => supabaseAdmin.from('profiles').select('email').eq('book_club_active', true).order('id'));
    // Someone who left the newsletter is not written to as a member either.
    left = await everyRow(() => supabaseAdmin.from('newsletter_subscribers').select('email').not('unsubscribed_at', 'is', null).order('id'));
  } catch (listError) { return res.status(500).json({ error: listError.message }); }
  const people = new Map(members.filter((m) => m.email).map((m) => [m.email.toLowerCase(), { email: m.email }]));
  for (const p of list) people.set(p.email.toLowerCase(), p);
  for (const p of left) people.delete(p.email.toLowerCase());
  if (!people.size) return res.status(409).json({ error: 'Nobody has confirmed yet, so there is nobody to send it to.' });

  // Claimed first, so two presses cannot send it twice.
  const { data: mine, error: claimError } = await supabaseAdmin.from('essays').update({ newsletter_sent_at: new Date().toISOString() }).eq('id', id).is('newsletter_sent_at', null).select('id');
  if (claimError) return res.status(503).json({ error: 'Sending needs migration 019 on the database first.' });
  if (!mine?.length) return res.status(409).json({ error: 'This article was already emailed.' });
  try {
    await sendEssayToNewsletter([...people.values()], essay);
  } catch (mailError) {
    // A first batch may have gone out, so only a small list, sent in one go, may be tried again.
    if (people.size <= 100) await supabaseAdmin.from('essays').update({ newsletter_sent_at: null }).eq('id', id);
    console.error(JSON.stringify({ type: 'error', scope: 'newsletter_send', essay_id: id, message: mailError.message }));
    return res.status(502).json({ error: people.size <= 100 ? 'The email could not be sent. Please try again in a few minutes.' : 'Part of the list may not have been reached. Please ask B&A Developers to check before sending again.' });
  }
  res.json({ sent: people.size });
});

// GET /api/newsletter/list: the author's view of the list.
router.get('/list', requireAuth, can('newsletter'), async (req, res) => {
  const { data, error } = await supabaseAdmin
    .from('newsletter_subscribers')
    .select('id, email, full_name, confirmed_at, unsubscribed_at, created_at, source')
    .order('created_at', { ascending: false })
    .limit(1000);

  if (error) {
    if (notMigrated(error)) return res.status(503).json({ error: error.message, hint: 'Run migration 011.' });
    return res.status(500).json({ error: error.message });
  }

  const rows = data || [];
  res.json({
    total: rows.length,
    confirmed: rows.filter((r) => r.confirmed_at && !r.unsubscribed_at).length,
    pending: rows.filter((r) => !r.confirmed_at && !r.unsubscribed_at).length,
    unsubscribed: rows.filter((r) => r.unsubscribed_at).length,
    subscribers: rows
  });
});

export default router;
