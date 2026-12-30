import express from 'express';
import { permissionsFor } from '../lib/staff.js';
import { supabaseAdmin } from '../lib/supabase.js';
import { sendWelcomeEmail } from '../lib/email.js';
import { requireAuth } from '../middleware/auth.js';
import { stripe } from '../lib/stripe.js';
import { libraryFor } from '../lib/entitlements.js';
import { isLang } from '../lib/i18n.js';

const router = express.Router();

// Note: the frontend should generally call supabase.auth.signUp() directly using the
// public anon key (Supabase's JS SDK handles this well). This endpoint exists mainly
// to trigger our own welcome email as a side effect right after signup.
router.post('/welcome', async (req, res) => {
  const { email, full_name, language } = req.body;
  if (typeof email !== 'string' || !/^\S+@\S+\.\S+$/.test(email) || typeof full_name !== 'string' || full_name.trim().length < 2 || full_name.length > 120) {
    return res.status(400).json({ error: 'Valid email and name required' });
  }
  // Only for an account created in the last 30 minutes, and with the name the
  // account was made with: otherwise anyone could make the site email any
  // address with any text in it.
  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('full_name, created_at')
    .eq('email', email.trim().toLowerCase())
    .maybeSingle();
  if (!profile || Date.now() - new Date(profile.created_at).getTime() > 30 * 60 * 1000) {
    return res.json({ sent: false });
  }
  try {
    await sendWelcomeEmail(email, profile.full_name || full_name, isLang(language) ? language : 'en');
    res.json({ sent: true });
  } catch (err) {
    console.error('Welcome email failed:', err);
    res.status(500).json({ error: 'Email failed to send' });
  }
});

router.get('/me', requireAuth, async (req, res) => {
  // is_developer arrives with migration 007. Until that has been run the column
  // does not exist and selecting it fails the whole query, which would lock the
  // author out of the dashboard, so fall back to the original column set.
  // language arrives with migration 016; without it the next query below still works.
  // staff_role arrives with migration 018.
  let { data, error } = await supabaseAdmin.from('profiles')
    .select('id,email,is_author,is_developer,language,staff_role').eq('id', req.user.id).single();
  if (error) ({ data, error } = await supabaseAdmin
    .from('profiles')
    .select('id,email,is_author,is_developer,language')
    .eq('id', req.user.id)
    .single());
  if (error) {
    ({ data, error } = await supabaseAdmin
      .from('profiles')
      .select('id,email,is_author,is_developer')
      .eq('id', req.user.id)
      .single());
  }

  if (error) {
    ({ data, error } = await supabaseAdmin
      .from('profiles')
      .select('id,email,is_author')
      .eq('id', req.user.id)
      .single());
    if (data) data.is_developer = false;
  }

  if (error || !data) return res.status(404).json({ error: 'Profile not found' });
  res.json({ ...data, permissions: permissionsFor(data) });
});

// PATCH /api/auth/me/language { language }: the reader's language, saved so it follows them to every device.
router.patch('/me/language', requireAuth, async (req, res) => {
  const language = req.body?.language;
  if (!isLang(language)) return res.status(400).json({ error: 'Unknown language' });
  const { error } = await supabaseAdmin.from('profiles').update({ language }).eq('id', req.user.id);
  if (error) return res.status(500).json({ error: 'Could not save the language' });
  res.json({ language });
});

// GET /api/auth/library: everything this account may read or hear. The browser
// asks for it after a payment, so what was bought opens straight away.
router.get('/library', requireAuth, async (req, res) => {
  try {
    res.json(await libraryFor(req.user.id));
  } catch (err) {
    res.status(500).json({ error: 'Could not load your library' });
  }
});

// DELETE /api/auth/account
// Permanent account deletion, required by Google Play for any app with accounts.
//
// Orders are not deleted. A completed sale is a financial record, and in most
// places a business is required to keep it. They are detached from the person
// instead: the user link is removed and the personal fields are redacted, so
// the books still balance but the row no longer identifies anyone.
// Everything genuinely personal (profile, comments, ratings, purchases,
// subscriptions) is removed, and the login itself is deleted last.
router.delete('/account', requireAuth, async (req, res) => {
  const userId = req.user.id;

  if (req.body?.confirm !== 'DELETE') {
    return res.status(400).json({ error: 'Send { "confirm": "DELETE" } to confirm this is intentional' });
  }

  try {
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('is_author, book_club_active')
      .eq('id', userId)
      .single();

    // Refuse to delete the last author. Doing so would lock the dashboard
    // permanently, with no way back in through the application.
    if (profile?.is_author) {
      const { count } = await supabaseAdmin
        .from('profiles')
        .select('*', { count: 'exact', head: true })
        .eq('is_author', true);
      if ((count ?? 0) <= 1) {
        return res.status(409).json({
          error: 'This is the only author account, so it cannot be deleted. Grant author access to another account first.'
        });
      }
    }

    // 0. Stop Book Club billing first. Deleting the account used to leave the
    //    Stripe subscription running, so a former member kept being charged.
    //    If Stripe cannot be reached, nothing is deleted and the reader can retry.
    const { data: subs, error: subsError } = await supabaseAdmin
      .from('book_club_subscriptions')
      .select('stripe_subscription_id, status')
      .eq('user_id', userId);
    if (subsError) return res.status(500).json({ error: 'Could not check your Book Club membership. Please try again.' });
    // Members who joined before the December 2026 fix may have no subscription row (see webhooks.js),
    // so there is nothing here to cancel with. Stop, rather than delete the account and leave Stripe charging.
    if (profile?.book_club_active && !subs.length) {
      console.error(JSON.stringify({ type: 'error', scope: 'account_delete_no_subscription_row', user_id: userId }));
      return res.status(409).json({ error: 'Please email books@canwetalkvoice.com to end your Book Club membership first, so you are not charged again.' });
    }
    for (const sub of subs) {
      if (!sub.stripe_subscription_id || sub.status === 'cancelled') continue;
      try {
        await stripe.subscriptions.cancel(sub.stripe_subscription_id);
      } catch (stripeError) {
        if (stripeError?.code !== 'resource_missing') {
          console.error(JSON.stringify({ type: 'error', scope: 'account_delete_cancel_subscription', user_id: userId, message: stripeError.message }));
          return res.status(502).json({ error: 'Could not cancel your Book Club membership. Please try again or contact us.' });
        }
      }
    }

    // 1. Detach and redact orders. orders.user_id has no cascade rule, so this
    //    has to happen before the profile goes or the delete fails outright.
    const { error: orderError } = await supabaseAdmin
      .from('orders')
      .update({
        user_id: null,
        customer_name: 'Deleted account',
        customer_phone: null,
        shipping_address: null
      })
      .eq('user_id', userId);
    if (orderError) return res.status(500).json({ error: 'Could not detach order history' });

    // 2. Public content written by this person.
    await supabaseAdmin.from('comments').delete().eq('user_id', userId);

    // 3. Entitlements and subscriptions. These cascade from the profile, but
    //    are cleared explicitly so the intent is on the record.
    await supabaseAdmin.from('chapter_purchases').delete().eq('user_id', userId);
    await supabaseAdmin.from('audiobook_bundle_purchases').delete().eq('user_id', userId);
    await supabaseAdmin.from('book_club_subscriptions').delete().eq('user_id', userId);

    // Places that hold the address without a link to the account.
    for (const table of ['newsletter_subscribers', 'event_registrations', 'contact_messages']) {
      await supabaseAdmin.from(table).delete().eq('email', String(req.user.email || '').toLowerCase());
    }
    await supabaseAdmin.from('staff_activity').update({ email: null }).eq('user_id', userId);

    // 4. Unlink from any error log rows rather than deleting the diagnostics.
    await supabaseAdmin.from('app_error_logs').update({ user_id: null }).eq('user_id', userId);

    // 5. The profile, then the login. Deleting the auth user cascades to the
    //    profile anyway; doing it in this order keeps the failure modes obvious.
    await supabaseAdmin.from('profiles').delete().eq('id', userId);

    const { error: authError } = await supabaseAdmin.auth.admin.deleteUser(userId);
    if (authError) return res.status(500).json({ error: 'Could not remove the login: ' + authError.message });

    console.log(JSON.stringify({ type: 'account_deleted', user_id: userId, at: new Date().toISOString() }));
    res.json({ deleted: true });
  } catch (error) {
    console.error('Account deletion failed:', error.message);
    res.status(500).json({ error: 'Could not delete the account' });
  }
});

export default router;
