# ROADMAP: Can We Talk? author site, app and API

What is next, what is waiting on someone, and ideas for later. Tick items off (or remove them) as they are done, and add new ones. Detail lives in the linked notes.
Back to the [BRAIN](BRAIN.md) · [LOG](LOG.md)

## The Foundation site (live since 30 December 2026)
- [x] Approved by Alpha, translated into 24 languages, database backed up, migration 018 applied, published.
- [ ] Alpha signs in to the dashboard, publishes one draft, and registers once for the New York event to see that the email arrives.
- [ ] Alpha checks the details: email shown first on Contact, the New York programme, the text about him on About Us.
- [ ] Alpha confirms: the home page choice, the two places, and "Buying a book is an order for the book, not a donation to the Foundation."
- [x] Stripe webhook also sends refunds and failed payments (31 December 2026).
- [ ] Alpha gives the team their roles: each person makes a free account first. Steps in [TEAM_ROLES.md](TEAM_ROLES.md).
- [ ] Alpha adds his webmail to the Gmail app with the steps sent to him on 31 December 2026 ([EMAIL_ON_PHONES.md](EMAIL_ON_PHONES.md)); ask him if it worked.
- [ ] Supabase shows "Exceeding usage limits" until 28 January 2027 (see LOG). Watch for an email from them; if they restrict the project, one month of the Pro plan lifts it.
- [ ] Long films: YouTube links instead of uploads keep the site light (the dashboard takes both).
- [ ] cPanel (optional): `_dmarc` TXT, point foundation.canwetalkvoice.com to /foundation, transfer lock on the domain.
- [ ] Fix titles in the gallery ("PlO lumumba speech", "Sierra leone right advocate", items called only "Article" or "Video").
- [ ] Later: buying without an account; mobile money needs another provider than Stripe.
- [x] Book Store or Foundation choice, options while scrolling, language welcome, an address for every page, small faults closed (31 December 2026, see LOG).
- [ ] Google Search Console: look in a week or two whether Google has read the sitemap and which pages it lists.
- [ ] Read the words visitors send in for their language, have a speaker confirm them, then add them to frontend/i18n/<code>.json.
- [ ] Fula, Mende and Temne: a native speaker translates about 500 phrases still in English (`node scripts/i18n-coverage.mjs` lists the gaps).
- [ ] Android app: new icon and name in a later release.

## Now and next (from the B&A owner area, 16 October 2026)
- [x] Languages (22 October 2026): the whole site, Alpha's content and the emails in 28 languages, floating translator button. See LOG.
- [ ] Owner: Alpha creates the Google Cloud Translation key (steps in CLAUDE_HANDOFF.md) and sends it to B&A privately; B&A adds GOOGLE_TRANSLATE_KEY on Render.
- [ ] Then B&A: automatic translation of new essays, captions and descriptions (per paragraph, monthly budget TRANSLATE_MONTHLY_CHARS), and the sign in emails (confirm, reset) per language (needs SUPABASE_ACCESS_TOKEN on Render).
- [ ] Ask native speakers to check the draft languages (Pidgin, Krio, Temne, Mende, Fula, Wolof, Twi, Amharic, Somali); fixes go in frontend/i18n/<code>.json; when one is approved, remove its draft flag in the head script of frontend/app.html.
- [ ] Language polish (small, from the review): reader cover keeps the translated title after Read the original; arrow keys and swipe direction in Arabic; essay search should also match the English title; a "Translation coming soon" note on untranslated content (new posts, Temne and Mende essays); "1 essay" style counters; staff views of messages skip translation; Book Club email plan name; one shared language list with a test; meta charset first in privacy.html and account-deletion.html; bump the service worker version when dictionaries change. Full list: .superpowers ledger lines are gone, so this line is the record.
- [x] Sideways scroll on computers (11 December 2026).
- [ ] **Book Club members from before 11 December 2026:** compare the active subscriptions in Stripe with the table book_club_subscriptions. Add the missing rows (user_id, plan, stripe_subscription_id, status), and set book_club_active to false for anyone who already cancelled. See LOG.
- [ ] Step 2: member chat (WhatsApp style: members, who is online, sharing thoughts). Brainstorm and design first, in all 28 languages.
- [x] Database reachable from this laptop (18 October 2026) through the session pooler; migrations are run in the Supabase SQL editor.
- [x] The Serv plan did not end (checked 30 December 2026): active, renews by itself on 3 March 2027. Mailboxes and DNS stay there.
- [ ] Optional on Render: set EMAIL_FROM to "Can We Talk? <info@canwetalkvoice.com>" (the code already swaps the old questions@).
- [x] Notifications switched on (18 October 2026): the VAPID keys are read from the private Storage file server-config/server.json (service role only) because Render had none. Owner, when rotating keys: make a new pair (npx web-push generate-vapid-keys), set all three on Render (Render always wins over the file), then delete server-config/server.json. Note: new keys mean devices must turn notifications on again.
- [x] Sign in emails (confirmations, password resets) go through Resend from info@canwetalkvoice.com (owner set SMTP in Supabase on 18 October 2026; a test reset showed delivered). Optional: sender name currently "can we talk voice", could read "Can We Talk?". The Supabase access token is still useful for the dashboard settings card.
- [ ] Owner, when convenient: have the Terms and the short in-site Privacy summary reviewed (the template notes are no longer shown to visitors).
- [x] Password reset works again (17 October 2026; tested end to end on the live site).
- [x] PageSpeed passes on phone and desktop (17 October 2026). Watch the `Speed check` run in GitHub Actions after each deploy; phone Performance should stay at 90 or above.
- [ ] Optional: a B&A site checker (crawler) for every client site, with reports in the owner area. Not started; waiting for the owner's go ahead.
- [x] **Run migration 015** (done by the owner, 17 October 2026) (backend/migrations/015_messages_and_gallery_v2.sql) in the Supabase SQL editor: keeps contact messages for the dashboard and turns on the new gallery fields (documents, book and essay links, optional titles, slideshow choice). Then change the uploaded newspaper to 'Newspaper or letter' in the dashboard gallery list.
- [ ] Confirm which inbox Alpha reads: contact messages go to ADMIN_EMAIL (alpha.jalloh@canwetalkvoice.com), a mailbox on the Serv plan (renews 3 March 2027).
- Decided 16 Oct 2026: the website stays on GitHub Pages, so the repository stays public (GitHub Pages on a free account needs it). The Serv cPanel plan (cpanel.canwetalkvoice.com) is not used for the website.
- [ ] Optional, only if the plan is ever cancelled: move the domain's DNS to Cloudflare (free) so the website stays online without the plan. Ready to do: [DNS_MOVE.md](DNS_MOVE.md) and the import file [dns/canwetalkvoice.com.zone](dns/canwetalkvoice.com.zone). Needs the Serv client area login (to change nameservers) and a Cloudflare account. Also move the mailboxes (for example Zoho Mail) or they stop with the plan. Domain paid until 3 September 2027.
- [x] Speed (16 Oct 2026): stopped the constant repainting on phones (install pulse, flag filter, first view fade). See LOG.
- [x] Speed: pages carry only their own content, the script comes after the first picture (31 December 2026).
- [x] First visit notice tidied and joined with the language choice (31 December 2026).

## Open items
_From [PROGRESS.md](../PROGRESS.md)_

##### Needs the owner

- [ ] Owner: change the project's keys and passwords (still to do; ask B&A for the list).
- [ ] **Verify the Resend domain.** All four DNS records are live and
      verification has been triggered; status was still `pending` at last check.
      See `docs/email-setup.md`. Until it reports `verified`, no site email
      sends at all.
- [ ] Lawyer review of `frontend/privacy.html` before any store submission.
- [ ] Confirm the Resend test email arrived in the `@canwetalkvoice.com`
      mailbox. The domain is verified and a send returned 200.

- [ ] **Run `010_book_metadata.sql`.** The code is deployed and falls back
      safely without it, so the site works either way, but the new author
      fields will not save until the columns exist.

- [ ] **Add the notification keys to Render** (backend, Environment):
      `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` from
      `Desktop/vapid-keys-for-render.json` (not in the repo), and
      `VAPID_SUBJECT=mailto:alpha.jalloh@canwetalkvoice.com`. Then delete that file.
- [ ] Optional: `ELEVENLABS_API_KEY` and `ELEVENLABS_VOICE_ID` for narration in
      Alpha's own voice. Steps in `docs/voice-narration.md`.
- [ ] Paste each book's full text into the dashboard (Books, Edit, reader
      text). Both books have none yet, so Book Club "Read Online" says the book
      is not in the reader yet.
- [ ] Optional: `GITHUB_DEPLOY_TOKEN` in Render (fine grained token, this repo,
      Actions read and write) so a new essay's WhatsApp preview is ready within
      minutes. Without it the share pages refresh every two hours.
- [ ] **Google Play:** follow `Desktop/can-we-talk-android/PLAY-STORE-SUBMISSION.md`.
      The signed bundle, store graphics and screenshots are in that folder.
      **Back up `Desktop/can-we-talk-android/signing/` today.** After the first
      upload, add Play's app signing SHA-256 to `frontend/.well-known/assetlinks.json`.

##### Needs building

- [ ] Decide the Play Billing approach before any Play build.
      See `docs/google-play/08-payments-and-billing.md`.
- [ ] Shipping cost by country. Checkout charges the same regardless of
      destination, which will not survive real international orders.
- [ ] Stock is tracked but never set. `stock_count` is null on every format,
      so nothing decrements and nothing can sell out.
- [x] Narration in Alpha's own voice: built (11 Oct), waits on the ElevenLabs
      keys. Device voices now prefer a male West African English voice.
- [ ] Blocking screenshots needs `FLAG_SECURE` in an Android build. A website
      cannot do it. See `docs/content-protection.md`, including the tradeoff.

---

## Remaining account-side work
_From [CLAUDE_HANDOFF.md](../CLAUDE_HANDOFF.md)_

1. Add production environment variables in Render. Never commit or paste secrets.
2. Use `FRONTEND_URL=https://canwetalkvoice.com` and
   `FRONTEND_APP_URL=https://canwetalkvoice.com`.
3. Run `backend/schema.sql` in Supabase and add the production URL to Supabase Auth
   allowed site URLs.
4. Configure Stripe webhook:
   `https://can-we-talk-backend.onrender.com/api/webhooks/stripe`
5. Use Stripe recurring Price IDs beginning with `price_`, not Product IDs beginning
   with `prod_`.
6. Rotate any Supabase service key, Stripe key/webhook secret, or Resend key that was
   exposed during setup.
