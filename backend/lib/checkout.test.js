import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shouldFulfilCheckout } from './checkout.js';

const ev = (type, payment_status) => ({ type, data: { object: { payment_status } } });

test('a completed checkout that is paid is fulfilled', () => {
  assert.equal(shouldFulfilCheckout(ev('checkout.session.completed', 'paid')), true);
  assert.equal(shouldFulfilCheckout(ev('checkout.session.completed', 'no_payment_required')), true);
});

test('a completed checkout still waiting for a bank payment is not fulfilled', () => {
  assert.equal(shouldFulfilCheckout(ev('checkout.session.completed', 'unpaid')), false);
  assert.equal(shouldFulfilCheckout(ev('checkout.session.completed', undefined)), false);
});

test('a delayed payment that succeeds is fulfilled; one that fails is not', () => {
  assert.equal(shouldFulfilCheckout(ev('checkout.session.async_payment_succeeded', 'paid')), true);
  assert.equal(shouldFulfilCheckout(ev('checkout.session.async_payment_failed', 'unpaid')), false);
  assert.equal(shouldFulfilCheckout(ev('checkout.session.expired', 'unpaid')), false);
});
