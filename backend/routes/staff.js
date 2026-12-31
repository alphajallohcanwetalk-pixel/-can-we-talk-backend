import express from 'express';
import { supabaseAdmin } from '../lib/supabase.js';
import { requireAuth, requireAuthor, can } from '../middleware/auth.js';
import { PERMISSIONS } from '../lib/staff.js';
import { sendTeamAccess } from '../lib/email.js';
import { stripDashes } from '../lib/validate.js';

// The team: visits, backups, and who may do what.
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

router.get('/visits', requireAuth, can('visits'), async (req, res) => {
  const from = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
  const { data, error } = await supabaseAdmin.from('page_views').select('day,page,views').gte('day', from).limit(5000);
  if (error) return res.status(503).json({ error: 'Run migration 018 first.' });
  const days = {}, pages = {};
  for (const r of data) { days[r.day] = (days[r.day] || 0) + r.views; pages[r.page] = (pages[r.page] || 0) + r.views; }
  res.json({ total: data.reduce((n, r) => n + r.views, 0), days, pages });
});

// GET /api/staff/backup: the site's own content as one file. Accounts, orders and other people's details are not in it.
router.get('/backup', requireAuth, can('technical'), async (req, res) => {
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

// ---------- Team and roles: the Founder and Director only ----------
router.use(requireAuth, requireAuthor);
const missing = (error) => /team_roles|staff_roles/.test(error?.message || '') && /find|exist/.test(error.message);
const notReady = 'Run migration 022 first.';
const rolesList = () => supabaseAdmin.from('team_roles').select('key,name,description,permissions').order('sort_order').order('name');
const holders = (key) => supabaseAdmin.from('profiles').select('email,full_name').contains('staff_roles', [key]);
const noted = (req, action) => supabaseAdmin.from('staff_activity').insert({ user_id: req.user.id, email: req.user.email, action });

router.get('/', async (req, res) => {
  const [team, activity, roles] = await Promise.all([
    supabaseAdmin.from('profiles').select('id,full_name,email,is_author,is_developer,staff_roles').or('is_author.eq.true,is_developer.eq.true,staff_roles.neq.{}'),
    supabaseAdmin.from('staff_activity').select('email,action,created_at').order('created_at', { ascending: false }).limit(50),
    rolesList(),
  ]);
  const error = team.error || activity.error || roles.error;
  if (error) return res.status(503).json({ error: missing(error) ? notReady : error.message });
  res.json({ team: team.data, activity: activity.data, roles: roles.data, permissions: PERMISSIONS });
});

// PUT /api/staff { email, roles: [key], tell }  The roles replace what the person had; none removes the access.
// The person must already have an account. tell: also send them an email about what they can do.
router.put('/', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const keys = Array.isArray(req.body?.roles) ? [...new Set(req.body.roles)] : null;
  if (!email || !keys) return res.status(400).json({ error: 'Enter an email address and choose at least one role.' });
  const { data: all, error: rolesError } = await rolesList();
  if (rolesError) return res.status(503).json({ error: missing(rolesError) ? notReady : rolesError.message });
  const chosen = all.filter((r) => keys.includes(r.key));
  if (chosen.length !== keys.length) return res.status(400).json({ error: 'One of these roles no longer exists. Open Team and roles again.' });
  const { data: person, error } = await supabaseAdmin.from('profiles').select('id,is_author,email,full_name').ilike('email', email.replace(/[\\%_]/g, '\\$&')).maybeSingle();
  if (error) return res.status(500).json({ error: error.message });
  if (!person) return res.status(404).json({ error: 'No account uses that email yet. Ask them to create a free account on the site, then add them here.' });
  if (person.is_author) return res.status(409).json({ error: 'The Founder and Director already has full access.' });
  const { error: saveError } = await supabaseAdmin.from('profiles').update({ staff_roles: chosen.map((r) => r.key) }).eq('id', person.id);
  if (saveError) return res.status(500).json({ error: saveError.message });
  await noted(req, chosen.length ? `Gave ${email}: ${chosen.map((r) => r.name).join(', ')}` : `Removed ${email} from the team`);
  let emailed = false;
  if (chosen.length && req.body.tell === true) {
    const may = Object.entries(PERMISSIONS).filter(([p]) => chosen.some((r) => r.permissions.includes(p))).map(([, words]) => words);
    try { await sendTeamAccess(person.email, person.full_name, chosen.map((r) => r.name), may); emailed = true; } catch (err) {
      console.error(JSON.stringify({ type: 'error', scope: 'team_access_email', message: err.message }));
    }
  }
  res.json({ ok: true, emailed });
});

// A role as the form sends it, or a sentence saying what is wrong.
function readRole(body) {
  const name = stripDashes(String(body?.name || '')).replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
  const description = stripDashes(String(body?.description || '')).replace(/[<>]/g, '').trim();
  const permissions = Array.isArray(body?.permissions) ? [...new Set(body.permissions)] : [];
  if (name.length < 2 || name.length > 60) return 'Give the role a name of 2 to 60 letters.';
  if (description.length > 300) return 'Keep the description under 300 letters.';
  if (!permissions.length || permissions.some((p) => !Object.hasOwn(PERMISSIONS, p))) return 'Tick at least one thing this role may do.';
  return { name, description, permissions };
}
const sameName = 'There is already a role with this name.';

router.post('/roles', async (req, res) => {
  const role = readRole(req.body);
  if (typeof role === 'string') return res.status(400).json({ error: role });
  // The key only links people to the role; the name can change later, also to one in another script.
  const key = `${role.name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'role'}-${Date.now().toString(36)}`;
  const { data, error } = await supabaseAdmin.from('team_roles').insert({ key, ...role }).select('key').single();
  if (error?.code === '23505') return res.status(409).json({ error: sameName });
  if (error) return res.status(missing(error) ? 503 : 500).json({ error: missing(error) ? notReady : error.message });
  await noted(req, `Created the role ${role.name}`);
  res.status(201).json(data);
});

router.put('/roles/:key', async (req, res) => {
  const role = readRole(req.body);
  if (typeof role === 'string') return res.status(400).json({ error: role });
  const { data, error } = await supabaseAdmin.from('team_roles').update({ ...role, updated_at: new Date().toISOString() }).eq('key', req.params.key).select('key').maybeSingle();
  if (error?.code === '23505') return res.status(409).json({ error: sameName });
  if (error) return res.status(500).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'This role no longer exists.' });
  await noted(req, `Changed the role ${role.name}`);
  res.json(data);
});

// A role somebody holds stays: removing it would quietly take their access away.
router.delete('/roles/:key', async (req, res) => {
  const { data: people, error } = await holders(req.params.key);
  if (error) return res.status(500).json({ error: error.message });
  if (people.length) return res.status(409).json({ error: `Still held by ${people.map((p) => p.full_name || p.email).join(', ')}. Give them another role first.` });
  const { data, error: deleteError } = await supabaseAdmin.from('team_roles').delete().eq('key', req.params.key).select('name').maybeSingle();
  if (deleteError) return res.status(500).json({ error: deleteError.message });
  if (data) await noted(req, `Deleted the role ${data.name}`);
  res.status(204).send();
});
export default router;
