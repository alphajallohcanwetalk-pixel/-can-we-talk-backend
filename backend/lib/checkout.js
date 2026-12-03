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
