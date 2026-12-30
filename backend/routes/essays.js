import express from 'express';
import { supabaseAdmin } from '../lib/supabase.js';
import { isLang, reqLang, translateRows } from '../lib/i18n.js';
import { requireAuth, can } from '../middleware/auth.js';
import { sendNewEssayAlert } from '../lib/email.js';
import { announce } from '../lib/push.js';
import { requestSiteRebuild } from '../lib/redeploy.js';
import { cleanTextFields, isSafeHttpUrl } from '../lib/validate.js';

// A stored link must be a plain http(s) address; anything else is dropped.
const urlOrNull = (v) => (isSafeHttpUrl(v) ? String(v).trim() : null);
const secondsOrNull = (v) => (Number.isInteger(Number(v)) && Number(v) > 0 && Number(v) < 86400 ? Number(v) : null);

// The parts of The Misfit Voice an article can belong to (essays.section, migration 018).
export const SECTIONS = ['Mr. President, Can We Talk?', 'Editorials and opinion', 'Investigative reports',
  'Political and social commentary', 'Satire and creative writing', 'International affairs'];
const sectionOrNull = (v) => (SECTIONS.includes(v) ? v : null);
const dateOrNull = (v) => { const d = v ? new Date(v) : null; return d && !Number.isNaN(d.getTime()) ? d.toISOString() : null; };
const noColumn = (error) => ['42703', 'PGRST204'].includes(error?.code) || /column/i.test(error?.message || '');
const isLive = (e) => e.published !== false && (!e.publish_at || new Date(e.publish_at) <= new Date());

const router = express.Router();

// GET /api/essays?search=&category=: powers the Essay Library search/filter
const ESSAY_LIST = 'id,title,category,year,excerpt,cover_image_url,published,created_at';
router.get('/', async (req, res) => {
  // audio_url arrives with migration 014. Ask for it, and fall back to the
  // plain list if the column is not there yet, so the library never empties.
  const build = (cols) => {
    let query = supabaseAdmin.from('essays').select(cols).eq('published', true);
    if (req.query.category && req.query.category !== 'all') {
      query = query.eq('category', req.query.category);
    }
    if (typeof req.query.search === 'string' && req.query.search.trim()) {
      // Strip the characters that carry meaning in a PostgREST filter or in LIKE
      // itself, so a search term cannot widen the match or break out of the filter.
      const term = req.query.search.trim().slice(0, 100).replace(/[%_,()\\*]/g, '');
      if (term) query = query.ilike('title', `%${term}%`);
    }
    return query.order('created_at', { ascending: false });
  };
  let { data, error } = await build(ESSAY_LIST + ',audio_url,audio_seconds,section,publish_at');
  if (error) ({ data, error } = await build(ESSAY_LIST + ',audio_url,audio_seconds'));
  if (error) ({ data, error } = await build(ESSAY_LIST));
  if (error) return res.status(500).json({ error: error.message });
  // A scheduled article stays private until its time.
  const live = (data || []).filter(isLive).map(({ publish_at, ...e }) => ({ ...e, created_at: publish_at || e.created_at }))
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  res.json(await translateRows('essay', live, ['title', 'excerpt'], reqLang(req)));
});

// GET /api/essays/manage: everything, with drafts and scheduled articles, for the dashboard.
router.get('/manage', requireAuth, can('essays'), async (req, res) => {
  const { data, error } = await supabaseAdmin.from('essays').select('*').order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

router.get('/:id', async (req, res) => {
  const { data, error } = await supabaseAdmin.from('essays').select('*').eq('id', req.params.id).eq('published', true).single();
  if (error || !isLive(data)) return res.status(404).json({ error: 'Essay not found' });
  const [row] = await translateRows('essay', [data], ['title', 'excerpt', 'full_text'], reqLang(req));
  res.json(row);
});

// POST /api/essays: Author Dashboard: publish new essay + optionally email subscribers
router.post('/', requireAuth, can('essays'), async (req, res) => {
  const { title, category, year, excerpt, full_text, cover_image_url, audio_url, audio_seconds, notify_subscribers, section, publish_at, published } = req.body;
  if (typeof title !== 'string' || !title.trim() || typeof excerpt !== 'string' || !excerpt.trim()) return res.status(400).json({ error: 'Title and excerpt are required' });
  const { data: existing } = await supabaseAdmin.from('essays').select('id').ilike('title', title.trim().replace(/[\\%_]/g, '\\$&')).limit(1).maybeSingle();
  if (existing) return res.status(409).json({ error: 'An essay with this title already exists. Edit the existing essay instead.' });
  const later = dateOrNull(publish_at) && new Date(publish_at) > new Date();
  const live = published !== false && !later;
  const row = cleanTextFields({
      title, category, year, excerpt, full_text,
      // The cover was uploaded but never saved, so new essays had no picture.
      cover_image_url: urlOrNull(cover_image_url),
      ...(audio_url ? { audio_url: urlOrNull(audio_url), audio_seconds: secondsOrNull(audio_seconds) } : {}),
    }, ['title', 'category', 'excerpt', 'full_text']);
  const extra = { section: sectionOrNull(section), publish_at: later ? dateOrNull(publish_at) : null, published: published !== false, announced_at: live ? new Date().toISOString() : null };
  let { data: essay, error } = await supabaseAdmin.from('essays').insert({ ...row, ...extra }).select().single();
  if (error && noColumn(error)) {
    // Before migration 018 an article can only be published now. Never publish a draft by accident.
    if (!live) return res.status(503).json({ error: 'Drafts and scheduling need migration 018 on the database first.' });
    ({ data: essay, error } = await supabaseAdmin.from('essays').insert(row).select().single());
  }
  if (error) return res.status(500).json({ error: error.message });
  if (!live) return res.status(201).json(essay);

  if (notify_subscribers) {
    let { data: subscribers, error: subErr } = await supabaseAdmin
      .from('profiles')
      .select('email,language')
      .eq('book_club_active', true); // or a separate "newsletter_opt_in" flag
    if (subErr) ({ data: subscribers } = await supabaseAdmin.from('profiles').select('email').eq('book_club_active', true));
    const byLang = new Map();
    for (const s of subscribers || []) {
      const l = isLang(s.language) ? s.language : 'en';
      if (!byLang.has(l)) byLang.set(l, []);
      byLang.get(l).push(s.email);
    }
    for (const [l, emails] of byLang) {
      // The essay is already published: a mail problem must not look like a failed publish.
      try {
        const [inLang] = await translateRows('essay', [essay], ['title', 'excerpt'], l);
        await sendNewEssayAlert(emails, inLang, l);
      } catch (mailError) {
        console.error(JSON.stringify({ type: 'error', scope: 'new_essay_email', essay_id: essay.id, message: mailError.message }));
      }
    }
  }

  // Tell every device with notifications on. Runs after the save and never
  // holds up or fails the publish.
  announce({
    title: essay.audio_url ? 'New audio essay' : 'New essay',
    body: essay.title,
    url: `/#essay-${essay.id}`,
    image: essay.cover_image_url || null,
  });

  requestSiteRebuild();
  res.status(201).json(essay);
});

// PUT /api/essays/:id: Author Dashboard: edit an existing essay
router.put('/:id', requireAuth, can('essays'), async (req, res) => {
  const { title, category, year, excerpt, full_text, cover_image_url, audio_url, audio_seconds, section, publish_at, published } = req.body;
  const patch = { title, category, year, excerpt, full_text };
  if (section !== undefined) patch.section = sectionOrNull(section);
  if (publish_at !== undefined) patch.publish_at = dateOrNull(publish_at);
  if (published !== undefined) patch.published = published === true;
  if (cover_image_url !== undefined) patch.cover_image_url = urlOrNull(cover_image_url);
  if (audio_url !== undefined) { patch.audio_url = urlOrNull(audio_url); patch.audio_seconds = patch.audio_url ? secondsOrNull(audio_seconds) : null; }
  cleanTextFields(patch, ['title', 'category', 'excerpt', 'full_text']);
  if (patch.published && !patch.publish_at) {
    const { data: before } = await supabaseAdmin.from('essays').select('published').eq('id', req.params.id).maybeSingle();
    if (before?.published === false) patch.created_at = new Date().toISOString(); // a draft going out now gets today's date
  }
  const write = (row) => supabaseAdmin.from('essays').update(row).eq('id', req.params.id).select().single();
  let { data, error } = await write(patch);
  if (error && noColumn(error)) {
    // Before migration 018: save the rest, but never pretend a schedule was kept.
    if (patch.publish_at) return res.status(503).json({ error: 'Scheduling needs migration 018 on the database first.' });
    const { section: _s, publish_at: _p, ...rest } = patch;
    ({ data, error } = await write(rest));
  }
  requestSiteRebuild();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

router.delete('/:id', requireAuth, can('essays'), async (req, res) => {
  const { error } = await supabaseAdmin.from('essays').delete().eq('id', req.params.id);
  if (error) return res.status(500).json({ error: error.message });
  res.status(204).send();
});

export default router;