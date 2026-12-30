import express from 'express';
import { supabaseAdmin } from '../lib/supabase.js';
import { requireAuth, can } from '../middleware/auth.js';
import { cleanTextFields, isSafeHttpUrl } from '../lib/validate.js';

// Campaigns, reports, statements, press releases, podcasts and partnerships (foundation_posts, migration 018).
export const AREAS = ['rights', 'peace', 'culture', 'media', 'support'];
export const KINDS = ['campaign', 'report', 'statement', 'initiative', 'press_release', 'interview', 'podcast', 'partnership'];
const missing = (e) => ['42P01', 'PGRST205'].includes(e?.code) || /foundation_posts/.test(e?.message || '');
const url = (v) => (isSafeHttpUrl(v) ? v.trim() : null);
const text = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

function read(b) {
  if (!AREAS.includes(b?.area) || !KINDS.includes(b?.kind) || !text(b.title, 300)) return null;
  return cleanTextFields({
    area: b.area, kind: b.kind, title: text(b.title, 300), summary: text(b.summary, 2000), body: text(b.body, 60000),
    image_url: url(b.image_url), link_url: url(b.link_url),
    item_date: /^\d{4}-\d{2}-\d{2}$/.test(b.item_date || '') ? b.item_date : null,
    published: b.published !== false, updated_at: new Date().toISOString(),
  }, ['title', 'summary', 'body']);
}

const router = express.Router();
router.get('/', async (req, res) => {
  const { data, error } = await supabaseAdmin.from('foundation_posts').select('*').eq('published', true)
    .order('item_date', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false });
  if (error) return missing(error) ? res.json([]) : res.status(500).json({ error: error.message });
  res.json(data);
});
router.get('/manage', requireAuth, can('posts'), async (req, res) => {
  const { data, error } = await supabaseAdmin.from('foundation_posts').select('*').order('created_at', { ascending: false });
  if (error) return res.status(missing(error) ? 503 : 500).json({ error: missing(error) ? 'Run migration 018 first.' : error.message });
  res.json(data);
});
const save = (write) => async (req, res) => {
  const row = read(req.body);
  if (!row) return res.status(400).json({ error: 'Choose where it belongs and what it is, and give it a title.' });
  const { data, error } = await write(row, req).select().maybeSingle();
  if (error) return res.status(500).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'Not found' });
  res.status(req.method === 'POST' ? 201 : 200).json(data);
};
router.post('/', requireAuth, can('posts'), save((row) => supabaseAdmin.from('foundation_posts').insert(row)));
router.put('/:id', requireAuth, can('posts'), save((row, req) => supabaseAdmin.from('foundation_posts').update(row).eq('id', req.params.id)));
router.delete('/:id', requireAuth, can('posts'), async (req, res) => {
  const { error } = await supabaseAdmin.from('foundation_posts').delete().eq('id', req.params.id);
  if (error) return res.status(500).json({ error: error.message });
  res.status(204).send();
});
export default router;
