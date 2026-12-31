// Should this Stripe event unlock what the customer bought?
//
// checkout.session.completed also fires for delayed payment methods (bank debits,
// some wallets) with payment_status 'unpaid': the money has not arrived yet and
// may never arrive. Those are fulfilled later by checkout.session.async_payment_succeeded.
export function shouldFulfilCheckout(event) {
  const type = event?.type;
  const status = event?.data?.object?.payment_status;
  if (type === 'checkout.session.async_payment_succeeded') return true;
  if (type === 'checkout.session.completed') return status === 'paid' || status === 'no_payment_required';
  return false;
}

// One payment at a time for the same thing. Someone who opens the payment page twice could pay on
// both, so the older page is closed before a new one opens. Returns the reason when they must wait.
//   key    who is paying for what, so two presses in the same second cannot both pass
//   mine   (metadata) is this Checkout session for the same person and the same thing?
//   saved  (session)  has the finished payment already been saved?
//   open   opens the new Checkout session
const opening = new Set();
export async function oneCheckout(stripe, { key, mine, saved, open }) {
  if (opening.has(key)) return { wait: 'Your payment page is already opening. Please wait a moment.' };
  opening.add(key);
  try {
    const wait = { wait: 'We have just received a payment for this from you. Please refresh this page in a minute.' };
    // A session lives for 24 hours at most.
    const recent = await stripe.checkout.sessions.list({ limit: 100, created: { gte: Math.floor(Date.now() / 1000) - 86400 } }).autoPagingToArray({ limit: 2000 });
    for (const s of recent.filter((x) => mine(x.metadata || {}))) {
      if (s.status === 'complete' && !(await saved(s))) return wait;
      if (s.status !== 'open') continue;
      try { await stripe.checkout.sessions.expire(s.id); } catch (err) {
        // It cannot be closed because it was paid a moment ago.
        if ((await stripe.checkout.sessions.retrieve(s.id)).status === 'complete') return wait;
        throw err;
      }
    }
    return { session: await open() };
  } finally { opening.delete(key); }
}
