import express from 'express';
import { supabaseAdmin } from '../lib/supabase.js';
import { stripe } from '../lib/stripe.js';
import { requireAuth, can } from '../middleware/auth.js';
import { sendOrderSentEmail } from '../lib/email.js';
import { isLang } from '../lib/i18n.js';
import { stripDashes } from '../lib/validate.js';
import { quoteShipping } from './shipping.js';

const router = express.Router();
const isEbook = (name) => /^e-?book$/i.test(String(name).trim());

// POST /api/orders/checkout
// body: { items: [{ book_id, format_name, qty, signed }], shipping_address, customer_name, customer_phone }
router.post('/checkout', requireAuth, async (req, res) => {
  const { items, shipping_address, customer_name, customer_phone } = req.body;
  if (!Array.isArray(items) || items.length === 0 || items.length > 20) {
    return res.status(400).json({ error: 'Cart is empty' });
  }
  if (typeof shipping_address !== 'string' || shipping_address.trim().length < 5 || shipping_address.length > 500 ||
    typeof customer_name !== 'string' || customer_name.trim().length < 2 || customer_name.length > 120 ||
    typeof customer_phone !== 'string' || customer_phone.trim().length < 7 || customer_phone.length > 40) {
    return res.status(400).json({ error: 'Valid customer and shipping details are required' });
  }

  const normalizedItems = [];
  const wanted = new Map(); // copies asked for per format, over all lines of the cart
  for (const item of items) {
    const quantity = Number(item?.qty);
    if (!item?.book_id || typeof item.format_name !== 'string' || !Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
      return res.status(400).json({ error: 'Invalid cart item' });
    }
    const [{ data: book }, { data: format }] = await Promise.all([
      supabaseAdmin.from('books').select('id,title,is_active').eq('id', item.book_id).single(),
      supabaseAdmin.from('book_formats').select('id,book_id,format_name,price_cents,stock_count,is_offered').eq('book_id', item.book_id).eq('format_name', item.format_name).single()
    ]);
    const copies = (wanted.get(format?.id) || 0) + quantity;
    // An audiobook is sold chapter by chapter on the Listen page; as a book format there would be nothing to deliver.
    if (!book?.is_active || !format || format.is_offered === false || /^audiobook$/i.test(format.format_name.trim())) {
      return res.status(400).json({ error: `${book?.title || 'A book in your cart'} (${item.format_name}) is no longer available.` });
    }
    if (format.stock_count !== null && format.stock_count < copies) {
      return res.status(400).json({ error: format.stock_count > 0 ? `Only ${format.stock_count} left of ${book.title} (${format.format_name}). Please change the number in your cart.` : `${book.title} (${format.format_name}) is no longer available: it is sold out.` });
    }
    const digital = isEbook(format.format_name);
    if (digital) {
      // An eBook is read on the site, so it can only be sold once its text is there.
      const { count, error: textError } = await supabaseAdmin.from('books').select('id', { count: 'exact', head: true })
        .eq('id', book.id).not('reader_full_text', 'is', null).neq('reader_full_text', '');
      if (textError || !count) return res.status(400).json({ error: `The eBook of ${book.title} is not ready yet. Please choose a printed copy.` });
    }
    wanted.set(format.id, copies);
    normalizedItems.push({ ...format, title: book.title, qty: quantity, digital, signed: item.signed === true && !digital });
  }

  const subtotal_cents = normalizedItems.reduce((sum, i) => sum + i.price_cents * i.qty, 0);

  // Postage depends on where it is going. Without this every destination paid
  // the same, which does not survive posting a hardback overseas.
  let shipping = { price_cents: 0, country_name: null };
  if (normalizedItems.some((i) => !i.digital)) {
    try {
      shipping = await quoteShipping(req.body?.country_code, subtotal_cents);
    } catch (shippingError) {
      // Better to ask the customer to try again than to post a book for nothing.
      console.error('Shipping quote failed:', shippingError.message);
      return res.status(503).json({ error: 'The postage could not be worked out just now. Please try again in a moment.' });
    }
  }
  if (shipping.unavailable) return res.status(400).json({ error: 'We do not post to this country yet. Please write to books@canwetalkvoice.com.' });
  const total_cents = subtotal_cents + (shipping.price_cents || 0);

  // Create a pending order first, so we have an ID to attach to the Stripe session
  const { data: order, error } = await supabaseAdmin
    .from('orders')
    .insert({ user_id: req.user.id, status: 'pending', total_cents, shipping_address, customer_name, customer_phone })
    .select()
    .single();
  if (error) return res.status(500).json({ error: error.message });

  const orderItemRows = normalizedItems.map((i) => ({
    order_id: order.id,
    book_id: i.book_id,
    format_name: i.format_name,
    signed: !!i.signed,
    qty: i.qty,
    unit_price_cents: i.price_cents
  }));
  const { error: itemError } = await supabaseAdmin.from('order_items').insert(orderItemRows);
  if (itemError) {
    await supabaseAdmin.from('orders').delete().eq('id', order.id);
    return res.status(500).json({ error: 'Could not create order' });
  }

  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      // Omitting payment_method_types lets Stripe use the methods enabled in Dashboard.
      line_items: [
        ...normalizedItems.map((i) => ({
          price_data: {
            currency: 'usd',
            product_data: { name: `${i.title} (${i.format_name}${i.signed ? ', signed' : ''})` },
            unit_amount: i.price_cents
          },
          quantity: i.qty
        })),
        // Postage as its own line, so the customer sees what they are paying
        // for rather than finding it folded into the book price.
        ...(shipping.price_cents > 0 ? [{
          price_data: {
            currency: 'usd',
            product_data: { name: `Postage to ${shipping.country_name || 'your address'}` },
            unit_amount: shipping.price_cents
          },
          quantity: 1
        }] : [])
      ],
      customer_email: req.user.email,
      metadata: { order_id: order.id },
      // Copied by Stripe onto the payment, so a refund can be matched to its order.
      payment_intent_data: { metadata: { order_id: order.id } },
      success_url: `${process.env.FRONTEND_APP_URL}#order-confirm?order=${order.id}`,
      cancel_url: `${process.env.FRONTEND_APP_URL}#cart`
    });

    const { error: sessionError } = await supabaseAdmin.from('orders').update({ stripe_session_id: session.id }).eq('id', order.id);
    if (sessionError) {
      console.error('Order session ID save failed:', sessionError.message);
      return res.status(500).json({ error: 'Could not save payment session' });
    }
    res.json({ checkout_url: session.url });
  } catch (error) {
    await supabaseAdmin.from('orders').delete().eq('id', order.id).eq('status', 'pending');
    console.error('Book checkout failed:', JSON.stringify({ type: error.type, code: error.code, message: error.message }));
    res.status(502).json({ error: 'Payment service unavailable' });
  }
});

router.get('/confirmation/:id', requireAuth, async (req, res) => {
  const { data, error } = await supabaseAdmin
    .from('orders')
    .select('id,status,total_cents,created_at')
    .eq('id', req.params.id)
    .eq('user_id', req.user.id)
    .single();
  if (error || !data) return res.status(404).json({ error: 'Order not found' });
  res.json({ order: data, confirmed: data.status === 'paid' || data.status === 'shipped' });
});

// GET /api/orders/mine: order history for the signed-in user
router.get('/mine', requireAuth, async (req, res) => {
  const { data, error } = await supabaseAdmin
    .from('orders')
    .select('*, order_items(*)')
    .eq('user_id', req.user.id)
    .order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

// GET /api/orders/manage: every paid order with the address and the books, for whoever packs them.
router.get('/manage', requireAuth, can('director'), async (req, res) => {
  const { data, error } = await supabaseAdmin
    .from('orders')
    .select('id,status,total_cents,created_at,customer_name,customer_phone,shipping_address,profiles(email),order_items(format_name,qty,signed,unit_price_cents,books(title))')
    .neq('status', 'pending')
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

// PATCH /api/orders/:id/sent { tracking }: the parcel has left; the buyer is told by email.
router.patch('/:id/sent', requireAuth, can('director'), async (req, res) => {
  const tracking = typeof req.body?.tracking === 'string' ? stripDashes(req.body.tracking.trim()).slice(0, 300) : '';
  const { data: order, error } = await supabaseAdmin.from('orders').update({ status: 'shipped' })
    .eq('id', req.params.id).eq('status', 'paid').select('id,status,profiles(email,language)').maybeSingle();
  if (error) return res.status(500).json({ error: error.message });
  if (!order) return res.status(409).json({ error: 'Only a paid order that has not been sent yet can be marked as sent.' });
  let emailed = false;
  if (order.profiles?.email) {
    try {
      await sendOrderSentEmail(order.profiles.email, order, tracking, isLang(order.profiles.language) ? order.profiles.language : 'en');
      emailed = true;
    } catch (mailError) {
      console.error(JSON.stringify({ type: 'error', scope: 'order_sent_email', order_id: order.id, message: mailError.message }));
    }
  }
  res.json({ id: order.id, status: order.status, emailed });
});

export default router;