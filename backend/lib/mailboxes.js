// The site's real mailboxes (on the canwetalkvoice.com mail hosting). Only these three exist:
// anything else on the domain bounces.
//   info@   general questions, the main contact, replies to the site's general emails
//   books@  orders, shipping, signed copies, bookstores, the Book Club
//   alpha.jalloh@  Alpha himself: speaking, media and press, replies to readers
export const MAILBOX = {
  general: process.env.MAIL_GENERAL || 'info@canwetalkvoice.com',
  books: process.env.MAIL_BOOKS || 'books@canwetalkvoice.com',
  author: process.env.ADMIN_EMAIL || 'alpha.jalloh@canwetalkvoice.com',
};

// The sender for the site's emails. EMAIL_FROM on Render used questions@, which has no mailbox, so
// replies bounced; that address is swapped for info@ (same domain, so Resend still accepts it).
// place 'cwt': the same address under the name Can We Talk? (book orders, essays, the Book Club).
export function fromAddress(place) {
  if (place === 'cwt') return fromAddress().replace(/^[^<]*</, '"Can We Talk?" <');
  const raw = (process.env.EMAIL_FROM || '').trim();
  if (!raw) return `The Misfit Voice Foundation <${MAILBOX.general}>`;
  // The name set on Render before the Foundation existed is brought up to date too.
  return raw.replace(/questions@canwetalkvoice\.com/i, MAILBOX.general).replace(/^"?can we talk( voice)?\??"?\s*</i, 'The Misfit Voice Foundation <');
}

// Which mailbox a contact form message belongs in, by the reason the visitor chose.
export function mailboxForReason(reason) {
  if (/speaking|media|press/i.test(reason || '')) return MAILBOX.author;
  if (/order|bookstore|signed|book club|shipping|refund/i.test(reason || '')) return MAILBOX.books;
  return MAILBOX.general;
}

// Who receives a contact form message. Translation suggestions are for B&A's translators at info@:
// Alpha cannot judge a Yoruba or Krio wording, so they skip Alpha's mailbox and devices.
export function recipientsFor(reason) {
  if (/^translation$/i.test(String(reason || '').trim())) return { to: [MAILBOX.general], notifyAuthor: false };
  return { to: [...new Set([mailboxForReason(reason), MAILBOX.author])], notifyAuthor: true };
}
