// Scheduled articles become visible by themselves (routes/essays.js compares publish_at with the clock).
// This tells readers once, at that moment, and refreshes the share pages. Checks every minute.
import { supabaseAdmin } from './supabase.js';
import { announce } from './push.js';
import { markChanged } from './changes.js';
import { requestSiteRebuild } from './redeploy.js';

export async function announceDue(now = new Date()) {
  const { data, error } = await supabaseAdmin.from('essays').select('id,title,audio_url,cover_image_url')
    .eq('published', true).is('announced_at', null).or(`publish_at.is.null,publish_at.lte.${now.toISOString()}`);
  if (error || !data?.length) return 0; // before migration 018 the columns are missing: nothing to do
  let told = 0;
  for (const e of data) {
    // Claim it first, so two servers never announce the same article twice.
    const { data: mine } = await supabaseAdmin.from('essays').update({ announced_at: now.toISOString() }).eq('id', e.id).is('announced_at', null).select('id');
    if (!mine?.length) continue;
    told += 1;
    announce({ title: e.audio_url ? 'New audio essay' : 'New essay', body: e.title, url: `/#essay-${e.id}`, image: e.cover_image_url || null });
  }
  if (told) { markChanged('essays'); requestSiteRebuild(); }
  return told;
}

// The error log is kept for 30 days, as the privacy policy says.
export async function pruneErrorLog(now = Date.now()) {
  await supabaseAdmin.from('app_error_logs').delete().lt('occurred_at', new Date(now - 30 * 24 * 3600 * 1000).toISOString());
}

export function startScheduler() {
  const prune = () => pruneErrorLog().catch(() => {});
  prune();
  setInterval(prune, 24 * 3600 * 1000).unref();
  setInterval(() => announceDue().catch((err) => console.error(JSON.stringify({ type: 'error', scope: 'scheduler', message: err.message }))), 60_000).unref();
}
