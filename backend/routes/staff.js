import express from 'express';
import { supabaseAdmin } from '../lib/supabase.js';
import { requireAuth, requireAuthor } from '../middleware/auth.js';
import { ROLES } from '../lib/staff.js';

// Team, activity, visits and backups: the Founder and Director only.
const router = express.Router();

// POST /api/staff/view { page }  (public) counts one visit to a page. Nothing about the visitor is read or kept.
// Only pages the site has (the view-<name> blocks in frontend/app.html; a test compares the two).
export const PAGES = new Set(['home', 'book-mrp', 'book-mono', 'book-generic', 'books-catalog', 'essays', 'essay-detail', 'about', 'foundation',
  'human-rights', 'peacebuilding', 'arts-culture', 'media', 'support', 'contact', 'bookclub', 'reader', 'cart', 'checkout', 'order-confirm',
  'events', 'audio', 'videos', 'gallery', 'speaking', 'privacy', 'terms', 'account']);
router.post('/view', async (req, res) => {
  if (PAGES.has(req.body?.page)) await supabaseAdmin.rpc('count_page_view', { p_page: req.body.page });
  res.status(204).send();
});

router.use(requireAuth, requireAuthor);

router.get('/', async (req, res) => {
  const [team, activity] = await Promise.all([
    supabaseAdmin.from('profiles').select('id,full_name,email,is_author,staff_role').or('is_author.eq.true,staff_role.not.is.null'),
    supabaseAdmin.from('staff_activity').select('email,action,created_at').order('created_at', { ascending: false }).limit(50),
  ]);
  const error = team.error || activity.error;
  if (error) return res.status(503).json({ error: 'Run migration 018 first.' });
  res.json({ team: team.data, activity: activity.data, roles: Object.keys(ROLES) });
});

// PUT /api/staff { email, role }  role null removes access. The person must already have an account.
router.put('/', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const role = req.body?.role || null;
  if (!email || (role && !Object.hasOwn(ROLES, role))) return res.status(400).json({ error: 'Enter an email address and choose a role.' });
  const { data: person, error } = await supabaseAdmin.from('profiles').select('id,is_author').ilike('email', email.replace(/[\\%_]/g, '\\$&')).maybeSingle();
  if (error) return res.status(500).json({ error: error.message });
  if (!person) return res.status(404).json({ error: 'No account uses that email yet. Ask them to create a free account on the site, then add them here.' });
  if (person.is_author) return res.status(409).json({ error: 'The Founder and Director already has full access.' });
  const { error: e2 } = await supabaseAdmin.from('profiles').update({ staff_role: role }).eq('id', person.id);
  if (e2) return res.status(500).json({ error: e2.message });
  await supabaseAdmin.from('staff_activity').insert({ user_id: req.user.id, email: req.user.email, action: role ? `Gave ${email} the ${role} role` : `Removed ${email} from the team` });
  res.json({ ok: true });
});

router.get('/visits', async (req, res) => {
  const from = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
  const { data, error } = await supabaseAdmin.from('page_views').select('day,page,views').gte('day', from).limit(5000);
  if (error) return res.status(503).json({ error: 'Run migration 018 first.' });
  const days = {}, pages = {};
  for (const r of data) { days[r.day] = (days[r.day] || 0) + r.views; pages[r.page] = (pages[r.page] || 0) + r.views; }
  res.json({ total: data.reduce((n, r) => n + r.views, 0), days, pages });
});

// GET /api/staff/backup: the site's own content as one file. Accounts, orders and other people's details are not in it.
router.get('/backup', async (req, res) => {
  const tables = ['books', 'book_formats', 'essays', 'gallery_items', 'media_coverage', 'audiobook_chapters', 'site_settings', 'foundation_posts', 'events', 'shipping_rates'];
  const out = { made_at: new Date().toISOString(), site: 'canwetalkvoice.com', tables: {} };
  for (const t of tables) {
    const { data, error } = await supabaseAdmin.from(t).select('*');
    if (error) return res.status(500).json({ error: `The backup stopped at ${t}: ${error.message}` });
    out.tables[t] = data;
  }
  res.setHeader('Content-Disposition', `attachment; filename="canwetalkvoice-backup-${out.made_at.slice(0, 10)}.json"`);
  res.json(out);
});
export default router;
