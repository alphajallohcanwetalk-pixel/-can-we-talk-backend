import { Resend } from 'resend';
import { MAILBOX, fromAddress } from './mailboxes.js';
import { t } from './i18n.js';

// Made on first send, so building an email (and testing it) needs no key.
let resend = null;
const mail = () => (resend ||= new Resend(process.env.RESEND_API_KEY));
const FROM = fromAddress();
const SHOP = fromAddress('cwt');   // books, essays and the Book Club write as Can We Talk?, everything else as the Foundation

// Resend reports a refused email in its answer instead of throwing. Throw, so callers notice.
async function send(message) {
  const result = Array.isArray(message) ? await mail().batch.send(message) : await mail().emails.send(message);
  if (result.error) throw new Error(result.error.message);
  return result;
}

// Names, book titles and essay text are interpolated into HTML below. Escape
// them so a stray angle bracket cannot break the layout or inject markup.
const esc = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

// The first word of the name someone typed. A web address in place of a name is left out, so the
// site's emails cannot be used to send a stranger's link to people.
const plainFirst = (name) => {
  const first = String(name ?? '').trim().split(/\s+/)[0].slice(0, 40);
  return /[/:@\\<>]|\.[a-z]{2,}|^www/i.test(first) ? '' : first;
};
const firstName = (name) => esc(plainFirst(name) || 'there');
const RTL = new Set(['ar']);
const SITE = new URL(process.env.FRONTEND_APP_URL || 'https://canwetalkvoice.com').origin;

// Readers' emails are written in their language (lang: the profile's language, 'en' by default):
// every sentence goes through t(), from the same dictionaries as the site (backend/i18n).
// place: 'cwt' for Can We Talk? (midnight blue), otherwise the Foundation (forest green), as on the site.
const wrapper = (bodyHtml, lang = 'en', place = '') => (place === 'cwt' ? (html) => html.replaceAll('#142923', '#202C39') : (html) => html)(`
  <div lang="${esc(lang)}" dir="${RTL.has(lang) ? 'rtl' : 'ltr'}" style="font-family: Georgia, serif; background:#F8F4EB; padding:40px 20px;">
    <div style="max-width:520px; margin:0 auto; background:#ffffff; border-radius:8px; overflow:hidden; border:1px solid #e5e2d8;">
      <div style="background:#142923; padding:20px 32px; border-bottom:4px solid #D7B16D; color:#F8F4EB;">
        <div style="font-size:19px;">${place === 'cwt' ? 'Can We Talk?' : 'The Misfit Voice Foundation'}</div>
        <div style="font-size:13px; color:#D7B16D;">canwetalkvoice.com</div>
      </div>
      <div style="padding:36px 32px;">
        ${bodyHtml}
      </div>
      <div style="padding:20px 32px; background:#f0ede3; font-size:12px; color:#777; text-align:center;">
        ${place === 'cwt' ? 'Can We Talk?, canwetalkvoice.com<br>Books and writing by Alpha Amadu Jalloh' : 'The Misfit Voice Foundation, canwetalkvoice.com<br>One Humanity. Many Voices. A Shared Future.'}
      </div>
    </div>
  </div>
`);

export function welcomeEmail(lang, name) {
  const html = wrapper(`
    <h2 style="margin:0 0 14px;">${esc(t(lang, 'Welcome, {name}', { name: '\u0000' })).replace('\u0000', firstName(name))}</h2>
    <p style="color:#444; line-height:1.6;">
      ${esc(t(lang, 'Your account is ready. You can comment on books and essays, keep your place while you read, and follow your orders.'))}
    </p>
    <p style="color:#444; line-height:1.6;">${esc(t(lang, 'Question Power. Question Society. Question Yourself.'))}</p>
  `, lang);
  return { subject: t(lang, 'Welcome to The Misfit Voice Foundation'), html };
}

export function orderEmail(lang, order) {
  const itemsHtml = order.items.map(
    (i) => `<tr>
      <td style="padding:8px 0; border-bottom:1px solid #eee;">${esc(i.title)} (${esc(i.format_name)}${i.signed ? ', ' + esc(t(lang, 'signed')) : ''}) × ${Number(i.qty) || 0}</td>
      <td style="padding:8px 0; border-bottom:1px solid #eee; text-align:right;">$${(i.unit_price_cents * i.qty / 100).toFixed(2)}</td>
    </tr>`
  ).join('');
  const no = order.id.slice(0, 8);
  const html = wrapper(`
    <h2 style="margin:0 0 6px;">${esc(t(lang, 'Thank you for your order'))}</h2>
    <p style="color:#777; margin:0 0 20px; font-size:14px;">${esc(t(lang, 'Order #{number}', { number: no }))}</p>
    <table style="width:100%; border-collapse:collapse; font-size:14px; color:#333;">
      ${itemsHtml}
      <tr><td style="padding-top:14px; font-weight:700;">${esc(t(lang, 'Total'))}</td>
          <td style="padding-top:14px; font-weight:700; text-align:right;">$${(order.total_cents / 100).toFixed(2)}</td></tr>
    </table>
    <p style="color:#444; margin-top:24px; line-height:1.6;">
      ${esc(order.items.length && order.items.every((i) => /ebook/i.test(i.format_name || ''))
        ? t(lang, 'Your eBook is ready. Sign in and open your account to read it.')
        : t(lang, "Your order will ship within 2 business days. We'll email tracking details once it's on its way."))}
    </p>
  `, lang, 'cwt');
  return { subject: t(lang, 'Order confirmed: #{number}', { number: no }), html };
}

export function orderSentEmail(lang, order, tracking) {
  const no = order.id.slice(0, 8);
  const html = wrapper(`
    <h2 style="margin:0 0 6px;">${esc(t(lang, 'Your order is on its way'))}</h2>
    <p style="color:#777; margin:0 0 20px; font-size:14px;">${esc(t(lang, 'Order #{number}', { number: no }))}</p>
    ${tracking ? `<p style="color:#444; line-height:1.6;">${esc(t(lang, 'Tracking details'))}: ${esc(tracking)}</p>` : ''}
    <p style="color:#444; line-height:1.6;">${esc(t(lang, 'If it has not reached you within four weeks, reply to this email and we will look into it.'))}</p>
  `, lang, 'cwt');
  return { subject: `${t(lang, 'Your order is on its way')}: #${no}`, html };
}

export function newEssayEmail(lang, essay, token) {
  const leave = token ? `${process.env.PUBLIC_API_URL || 'https://can-we-talk-backend.onrender.com'}/api/newsletter/unsubscribe/${encodeURIComponent(token)}` : null;
  const html = wrapper(`
    <span style="font-family:monospace; font-size:11px; letter-spacing:1px; text-transform:uppercase; color:#9B4F32;">${esc(t(lang, 'New Essay Published'))}</span>
    <h2 style="margin:10px 0 14px;">${esc(essay.title)}</h2>
    <p style="color:#444; line-height:1.6;">${esc(essay.excerpt)}</p>
    <a href="${esc(SITE)}/essay/${esc(essay.id)}" style="display:inline-block; margin-top:18px; background:#142923; color:#fff; padding:12px 22px; border-radius:4px; text-decoration:none; font-size:14px;">${esc(t(lang, 'Read on the site'))}</a>
    <p style="color:#777; font-size:12px; margin:26px 0 0;">${leave ? `<a href="${leave}" style="color:#777;">${esc(t(lang, 'Stop these emails'))}</a>` : esc(t(lang, 'You get this as a member of the AJ Book Club. To stop these emails, reply with the word stop.'))}</p>
  `, lang, 'cwt');
  // Mail apps show their own "unsubscribe" button from these two headers.
  return { subject: t(lang, 'New essay: {title}', { title: essay.title }), html, ...(leave ? { headers: { 'List-Unsubscribe': `<${leave}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } } : {}) };
}

export function bookClubWelcomeEmail(lang, name, plan) {
  const html = wrapper(`
    <h2 style="margin:0 0 14px;">${esc(t(lang, 'Welcome to the AJ Book Club'))}</h2>
    <p style="color:#444; line-height:1.6;">
      ${esc(t(lang, 'Hi {name}, your {plan} membership is active. You can read books online as they are added, and every new essay will come to your inbox.', { name: plainFirst(name) || 'there', plan: t(lang, String(plan)) }))}
    </p>
    <p style="color:#444; line-height:1.6;">${esc(t(lang, 'You can cancel at any time on the Book Club page of the site, once you are signed in.'))}</p>
  `, lang, 'cwt');
  return { subject: t(lang, 'Welcome to the AJ Book Club'), html };
}

export function newsletterConfirmEmail(lang, name, token) {
  const base = process.env.PUBLIC_API_URL || 'https://can-we-talk-backend.onrender.com';
  const confirmUrl = `${base}/api/newsletter/confirm/${encodeURIComponent(token)}`;
  const first = plainFirst(name);
  const ask = first
    ? t(lang, '{name}, someone asked to receive new essays from Alpha Amadu Jalloh at this address. Confirm below and you will get each new piece as it is published.', { name: first })
    : t(lang, 'Someone asked to receive new essays from Alpha Amadu Jalloh at this address. Confirm below and you will get each new piece as it is published.');
  const html = wrapper(`
    <h2 style="margin:0 0 14px;">${esc(t(lang, 'Confirm your email'))}</h2>
    <p style="color:#444; line-height:1.6;">${esc(ask)}</p>
    <a href="${confirmUrl}" style="display:inline-block; margin-top:18px; background:#142923; color:#fff; padding:13px 24px; border-radius:4px; text-decoration:none; font-size:14px;">${esc(t(lang, 'Yes, sign me up'))}</a>
    <p style="color:#777; font-size:12px; margin-top:22px; line-height:1.6;">
      ${esc(t(lang, 'If this was not you, ignore this message. Nothing will be sent to you unless you confirm.'))}
    </p>
  `, lang, 'cwt');
  return { subject: t(lang, 'Confirm your email'), html };
}

export async function sendWelcomeEmail(toEmail, name, lang = 'en') {
  return send({ from: FROM, replyTo: MAILBOX.general, to: toEmail, ...welcomeEmail(lang, name) });
}

export async function sendOrderConfirmationEmail(toEmail, order, lang = 'en') {
  return send({ from: SHOP, replyTo: MAILBOX.books, to: toEmail, ...orderEmail(lang, order) });
}

export async function sendOrderSentEmail(toEmail, order, tracking, lang = 'en') {
  return send({ from: SHOP, replyTo: MAILBOX.books, to: toEmail, ...orderSentEmail(lang, order, tracking) });
}

// A paid order, to the people who pack it: what to send, to whom and where.
export async function sendOrderToTeam(order) {
  const html = wrapper(`
    <h2 style="margin:0 0 6px;">New paid order</h2>
    <p style="color:#777; margin:0 0 18px; font-size:14px;">Order #${esc(order.id.slice(0, 8))}, $${(order.total_cents / 100).toFixed(2)} in total</p>
    <ul style="color:#333; line-height:1.7; padding-left:18px;">${order.items.map((i) => `<li>${Number(i.qty) || 0} × ${esc(i.title)}, ${esc(i.format_name)}${i.signed ? ', <strong>signed</strong>' : ''}</li>`).join('')}</ul>
    <p style="color:#444; line-height:1.6;"><strong>Send to</strong><br>${esc(order.customer_name)}<br><span style="white-space:pre-line;">${esc(order.shipping_address)}</span></p>
    <p style="color:#444; line-height:1.6;">Phone: ${esc(order.customer_phone)}<br>Email: ${esc(order.profiles?.email || 'not known')}</p>
    <p style="color:#777; font-size:13px; line-height:1.6;">When the parcel has left, open the dashboard, Overview, Orders, and press Mark as sent. The buyer is then told by email.</p>
  `, 'en', 'cwt');
  return send({
    from: SHOP, to: [...new Set([MAILBOX.books, MAILBOX.author])], replyTo: order.profiles?.email || undefined,
    subject: `New order #${order.id.slice(0, 8)}: ${String(order.customer_name || '').replace(/\s+/g, ' ').slice(0, 60)}`, html
  });
}

// One email per person: a shared "to" list shows every member's address to all the others (and
// Resend refuses more than 50). Resend takes 100 emails per batch.
export async function sendNewEssayAlert(toEmails, essay, lang = 'en') {
  const email = { from: SHOP, replyTo: MAILBOX.general, ...newEssayEmail(lang, essay) };
  for (let i = 0; i < toEmails.length; i += 100) {
    await send(toEmails.slice(i, i + 100).map((to) => ({ ...email, to })));
  }
}

// The same article to newsletter readers, each with their own link to leave: people = [{ email, token }].
export async function sendEssayToNewsletter(people, essay) {
  for (let i = 0; i < people.length; i += 100) {
    await send(people.slice(i, i + 100).map((p) => ({ from: SHOP, replyTo: MAILBOX.general, to: p.email, ...newEssayEmail('en', essay, p.token) })));
  }
}

export async function sendBookClubWelcomeEmail(toEmail, name, plan, lang = 'en') {
  return send({ from: SHOP, replyTo: MAILBOX.books, to: toEmail, ...bookClubWelcomeEmail(lang, name, plan) });
}

export async function sendNewsletterConfirmation(toEmail, name, token, lang = 'en') {
  return send({ from: SHOP, replyTo: MAILBOX.general, to: toEmail, ...newsletterConfirmEmail(lang, name, token) });
}

// A message from the Contact page, to Alpha. Replying in the email app goes straight to the sender.
export async function sendContactToAuthor(toEmail, msg) {
  const html = wrapper(`
    <p style="margin:0 0 6px; color:#777; font-size:13px; text-transform:uppercase; letter-spacing:1px;">${esc(msg.reason || 'Message')}</p>
    <h2 style="margin:0 0 14px;">New message from ${esc(msg.name)}</h2>
    <p style="color:#444; line-height:1.6; white-space:pre-wrap;">${esc(msg.message)}</p>
    <p style="color:#777; font-size:13px; line-height:1.6;">From: ${esc(msg.name)} &lt;${esc(msg.email)}&gt;<br>
    Press Reply to answer them directly, or open the dashboard (Messages) to reply and mark it done.</p>
  `);
  return send({
    from: FROM,
    to: toEmail,
    replyTo: msg.email,
    subject: `${msg.reason || 'Message'}: ${String(msg.name).slice(0, 60)}`,
    html
  });
}

// A reply from the dashboard, to the person who wrote. author: written by Alpha himself.
export async function sendContactReply(toEmail, name, reply, original, replyTo, author = true) {
  const html = wrapper(`
    <h2 style="margin:0 0 14px;">Hello ${firstName(name)}</h2>
    <p style="color:#444; line-height:1.6; white-space:pre-wrap;">${esc(reply)}</p>
    <p style="color:#444; line-height:1.6;">${author ? 'Alpha Amadu Jalloh' : 'The Misfit Voice Foundation'}</p>
    <div style="margin-top:22px; padding-top:14px; border-top:1px solid #eee; color:#888; font-size:13px; white-space:pre-wrap;">Your message:\n${esc(original)}</div>
  `);
  return send({
    from: FROM,
    to: toEmail,
    replyTo: replyTo || undefined,
    subject: author ? 'Reply from Alpha Amadu Jalloh, The Misfit Voice Foundation' : 'Reply from The Misfit Voice Foundation',
    html
  });
}

export async function sendEventRegistration(toEmail, name, event, waitlist = false) {
  const place = [event.city, event.country].filter(Boolean).join(', ');
  const html = wrapper(`
    <h2 style="margin:0 0 16px;">${esc(event.title)}</h2>
    <p>Dear ${firstName(name)},</p>
    <p>${waitlist ? 'The places for this event are taken, so you are on the waiting list. We will write to you if a place opens.' : 'We have received your registration. We will write to you with the venue and the final programme.'}</p>
    <p>${[event.starts_on, place].filter(Boolean).map(esc).join('<br>')}</p>`);
  return send({ from: FROM, to: toEmail, replyTo: MAILBOX.general, subject: waitlist ? `Waiting list: ${event.title}` : `Registration received: ${event.title}`, html });
}

// Someone was given roles in the team. may: [[name, what it means]] of everything the roles allow.
export async function sendTeamAccess(toEmail, name, roles, may) {
  const html = wrapper(`
    <h2 style="margin:0 0 14px;">Welcome to the team, ${firstName(name)}</h2>
    <p style="color:#444; line-height:1.6;">You now help run canwetalkvoice.com as <strong>${roles.map(esc).join('</strong> and <strong>')}</strong>. This is what you can do:</p>
    <ul style="color:#444; line-height:1.6; padding-left:20px;">${may.map(([what, how]) => `<li style="margin-bottom:6px;"><strong>${esc(what)}.</strong> ${esc(how)}.</li>`).join('')}</ul>
    <ol style="color:#444; line-height:1.7; padding-left:20px;"><li>Open <a href="${SITE}" style="color:#9B4F32;">canwetalkvoice.com</a> and sign in with this email address.</li><li>Your dashboard opens by itself. Later you find it in the menu under your name.</li><li>Please open Security there and turn on two factor sign in. It protects the site if someone learns your password.</li></ol>
    <p style="color:#777; font-size:13px; line-height:1.6;">Not expecting this? Reply to this email and tell us.</p>`);
  return send({ from: FROM, to: toEmail, replyTo: MAILBOX.general, subject: 'You are now part of The Misfit Voice Foundation team', html });
}
