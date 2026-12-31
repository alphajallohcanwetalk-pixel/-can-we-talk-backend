import express from 'express';
import { supabaseAdmin } from '../lib/supabase.js';
import { isLang } from '../lib/i18n.js';
import { stripe } from '../lib/stripe.js';
import { shouldFulfilCheckout } from '../lib/checkout.js';
import { sendOrderConfirmationEmail, sendOrderToTeam, sendBookClubWelcomeEmail } from '../lib/email.js';

const router = express.Router();

// IMPORTANT: this route must receive the RAW request body (not JSON-parsed), 
// see server.js where express.raw() is applied specifically to this path.
router.post('/stripe', async (req, res) => {
  const sig = req.headers['stripe-signature'];
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error('Webhook signature verification failed:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  // Fulfil only once the money is in (see lib/checkout.js): delayed payment methods
  // complete Checkout before paying, and arrive later as async_payment_succeeded.
  if (shouldFulfilCheckout(event)) {
    const session = event.data.object;

    // ---- Book purchase ----
    if (session.metadata?.order_id) {
      const orderId = session.metadata.order_id;
      // Read everything first: if this fails nothing has changed yet, and Stripe sends the event again.
      const { data: order, error: orderLookupError } = await supabaseAdmin
        .from('orders')
        .select('*, order_items(*, books(title)), profiles(email, language)')
        .eq('id', orderId)
        .maybeSingle();
      if (orderLookupError) return res.status(500).json({ error: 'Could not read the order' });
      if (!order) return res.status(400).json({ error: 'Order not found' });
      // Claim it: of two deliveries of the same payment only one finds the order still pending.
      const { data: claimed, error: orderUpdateError } = await supabaseAdmin.from('orders')
        .update({ status: 'paid', stripe_session_id: session.id }).eq('id', orderId).eq('status', 'pending').select('id');
      if (orderUpdateError) return res.status(500).json({ error: 'Could not fulfill order' });
      if (!claimed?.length) return res.json({ received: true });

      // Draw down stock for formats that track it. Formats with a null
      // stock_count are unlimited and are left alone.
      for (const item of order.order_items || []) {
        const { data: format } = await supabaseAdmin
          .from('book_formats')
          .select('id,stock_count')
          .eq('book_id', item.book_id)
          .eq('format_name', item.format_name)
          .maybeSingle();
        if (format && format.stock_count !== null) {
          await supabaseAdmin
            .from('book_formats')
            .update({ stock_count: Math.max(0, format.stock_count - item.qty) })
            .eq('id', format.id);
        }
      }

      // The order is already paid at this point. If the email provider is down,
      // that must not turn into a 500: Stripe would retry the webhook, and the
      // retry would be a no-op anyway because the status is now 'paid'.
      const items = (order.order_items || []).map((i) => ({ ...i, title: i.books?.title || 'Book' }));
      const letters = [['order_to_team', () => sendOrderToTeam({ ...order, items })]];
      if (order.profiles?.email) {
        letters.push(['order_confirmation_email', () => sendOrderConfirmationEmail(order.profiles.email, { ...order, items }, isLang(order.profiles.language) ? order.profiles.language : 'en')]);
      }
      for (const [scope, post] of letters) {
        try { await post(); } catch (emailError) {
          console.error(JSON.stringify({ type: 'error', scope, order_id: orderId, message: emailError.message }));
        }
      }
    }

    // ---- Book Club subscription ----
    if (session.metadata?.book_club_user_id) {
      const userId = session.metadata.book_club_user_id;
      const plan = session.metadata.plan;
      // Any failure answers 500, so Stripe sends the event again: the member has paid.
      const { data: existingSubscription, error: lookupError } = await supabaseAdmin
        .from('book_club_subscriptions')
        .select('id')
        .eq('stripe_subscription_id', session.subscription)
        .maybeSingle();
      if (lookupError) return res.status(500).json({ error: 'Could not check membership' });
      if (existingSubscription) return res.json({ received: true });

      const { error: profileError } = await supabaseAdmin
        .from('profiles')
        .update({ book_club_active: true, book_club_plan: plan })
        .eq('id', userId);
      if (profileError) return res.status(500).json({ error: 'Could not activate membership' });

      // A plain insert, not an upsert: the unique index on stripe_subscription_id is partial
      // (migration 001) and Postgres refuses ON CONFLICT on it, so the row was never saved and
      // cancelling never ended a membership. 23505: the same event arrived twice at once.
      const { error: insertError } = await supabaseAdmin.from('book_club_subscriptions').insert({
        user_id: userId,
        plan,
        stripe_subscription_id: session.subscription,
        status: 'active'
      });
      if (insertError?.code === '23505') return res.json({ received: true });
      if (insertError) {
        console.error(JSON.stringify({ type: 'error', scope: 'bookclub_subscription_save', user_id: userId, message: insertError.message }));
        return res.status(500).json({ error: 'Could not save membership' });
      }

      const { data: profile } = await supabaseAdmin.from('profiles').select('email, full_name, language').eq('id', userId).single();
      if (profile) {
        try {
          await sendBookClubWelcomeEmail(profile.email, profile.full_name, plan, isLang(profile.language) ? profile.language : 'en');
        } catch (emailError) {
          console.error(JSON.stringify({ type: 'error', scope: 'bookclub_welcome_email', user_id: userId, message: emailError.message }));
        }
      }
    }

    if (session.metadata?.chapter_purchase_user_id && session.metadata?.chapter_id) {
      const { error: purchaseError } = await supabaseAdmin.from('chapter_purchases').upsert({
        user_id: session.metadata.chapter_purchase_user_id,
        chapter_id: session.metadata.chapter_id
      }, { onConflict: 'user_id,chapter_id', ignoreDuplicates: true });
      if (purchaseError) return res.status(500).json({ error: 'Could not fulfill chapter purchase' });
    }
  }

  // A Checkout session expires when the customer never completes payment
  // (Stripe expires them after ~24h). Without this, every abandoned cart leaves
  // a 'pending' order behind forever, which is what made the orders table look
  // like payments were failing. Scoped to 'pending' so a paid order is never
  // touched, even if events arrive out of order.
  if (event.type === 'checkout.session.expired') {
    const session = event.data.object;
    const orderId = session.metadata?.order_id;
    if (orderId) {
      const { error: cleanupError } = await supabaseAdmin
        .from('orders')
        .delete()
        .eq('id', orderId)
        .eq('status', 'pending');
      if (cleanupError) console.error(JSON.stringify({ type: 'error', scope: 'expired_order_cleanup', order_id: orderId, message: cleanupError.message }));
    }
  }

  if (['customer.subscription.updated', 'customer.subscription.deleted'].includes(event.type)) {
    const sub = event.data.object;
    const status = event.type === 'customer.subscription.deleted' ? 'cancelled' : ['active', 'trialing'].includes(sub.status) ? 'active' : sub.status === 'canceled' ? 'cancelled' : 'past_due';
    const periodEnd = sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end;
    // Any failure answers 500, so Stripe sends the event again instead of a cancelled member keeping access.
    let change = supabaseAdmin
      .from('book_club_subscriptions')
      .update({ status, current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null })
      .eq('stripe_subscription_id', sub.id);
    // Stripe may deliver an older "updated" after "deleted"; a cancelled membership stays cancelled.
    if (status !== 'cancelled') change = change.neq('status', 'cancelled');
    const { data: rows, error: subError } = await change.select('user_id');
    if (subError) return res.status(500).json({ error: 'Could not update membership' });
    const userId = rows?.[0]?.user_id;
    if (userId) {
      // Someone who paid twice keeps access while either subscription is running.
      const { data: running, error: runningError } = await supabaseAdmin.from('book_club_subscriptions').select('plan').eq('user_id', userId).eq('status', 'active');
      if (runningError) return res.status(500).json({ error: 'Could not check membership' });
      const { error: profileError } = await supabaseAdmin.from('profiles')
        .update({ book_club_active: running.length > 0, ...(running[0]?.plan ? { book_club_plan: running[0].plan } : {}) }).eq('id', userId);
      if (profileError) return res.status(500).json({ error: 'Could not update membership' });
    }
  }

  const unpaid = event.data.object;
  const unpaidSub = event.type === 'invoice.payment_failed' && (unpaid.subscription || unpaid.parent?.subscription_details?.subscription);
  if (unpaidSub) {
    const { error } = await supabaseAdmin.from('book_club_subscriptions').update({ status: 'past_due' }).eq('stripe_subscription_id', unpaidSub);
    if (error) return res.status(500).json({ error: 'Could not update membership' });
  }

  // Refunded in full in Stripe: an order leaves the sales figures and its eBook closes; an audio chapter locks again.
  if (event.type === 'charge.refunded' && event.data.object.refunded) {
    const charge = event.data.object;
    let about = charge.metadata || {};
    // Chapters sold before the payment carried these details: ask the Checkout session it came from.
    if (!about.order_id && !about.chapter_id && charge.payment_intent) {
      try { about = (await stripe.checkout.sessions.list({ payment_intent: charge.payment_intent, limit: 1 })).data[0]?.metadata || {}; }
      catch (err) { return res.status(500).json({ error: 'Could not look up the payment' }); }
    }
    if (about.order_id) {
      const { error } = await supabaseAdmin.from('orders').update({ status: 'refunded' }).eq('id', about.order_id).in('status', ['paid', 'shipped']);
      if (error) return res.status(500).json({ error: 'Could not update the order' });
    }
    if (about.chapter_id && about.chapter_purchase_user_id) {
      const { error } = await supabaseAdmin.from('chapter_purchases').delete().eq('user_id', about.chapter_purchase_user_id).eq('chapter_id', about.chapter_id);
      if (error) return res.status(500).json({ error: 'Could not lock the chapter' });
    }
  }

  // A delayed payment (bank debit) that never arrived: the order was never paid.
  if (event.type === 'checkout.session.async_payment_failed' && event.data.object.metadata?.order_id) {
    const { error } = await supabaseAdmin.from('orders').delete().eq('id', event.data.object.metadata.order_id).eq('status', 'pending');
    if (error) return res.status(500).json({ error: 'Could not remove the unpaid order' });
  }

  res.json({ received: true });
});

export default router;
