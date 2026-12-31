# LOG: Can We Talk? author site, app and API

What was done, newest first. Every session adds one dated entry at the top: what changed, why, and where it stopped.
Back to the [BRAIN](BRAIN.md) · [ROADMAP](ROADMAP.md)

## 31 December 2026 (webmail on phones)
- **Why:** Alpha could not finish the SMTP step in the Gmail app. The server itself was fine; the name many phones fill in for sending, smtp.canwetalkvoice.com, did not exist, and with any name except mail. the server showed the hosting company's certificate, which phones refuse.
- **Changed (cPanel):** added smtp.canwetalkvoice.com as a subdomain, which gives it a DNS record and its own certificate (renewed by AutoSSL). Do not delete it. It covers alpha.jalloh@, books@ and info@.
- **Checked:** mail. and smtp. answer on 465, 587 and 993 with a valid certificate; automatic setup answers correctly for the three mailboxes; website and foundation forwarding unchanged. Not checked: signing in with a real password, or on a real phone.
- **Sent:** new Gmail app steps to Alpha's Hotmail address, at the owner's request. Sent again from Alvie's own Gmail with laptop steps added, copied to Alpha's webmail and B&A Developers. Steps kept in [EMAIL_ON_PHONES.md](EMAIL_ON_PHONES.md).
- **Alpha's answer:** the phone says "Couldn't open connection to server". Tested again: ports 993 and 465 answer from most of about 35 test points abroad, full certificate chain, TLS 1.2 and 1.3. Nothing found wrong on the server; canwetalkvoice.com without mail. gives no connection, which fits the message.
- **New mailboxes (owner's request):** naomi.moraa@, blair.macharia@, alvie.quill@, fetaru.faith@ (1 GB each). No password was set by the assistant; cPanel sent the four links to set one to the owner's Gmail, and he also got one ready to forward set up guide per person (laptop, Android, iPhone).
- **books@ on the owner's phone:** same message as Alpha. The mailbox opens from cPanel, has no restriction, and the server answers from the owner's own network, so the cause is on the phone's server page or the phone's connection. Offered Thunderbird for Android, which needs no server typing.
- **Stopped at:** waiting for a photo of Alpha's server screen and whether webmail opens on the same phone.

## 31 December 2026, afternoon (LIVE: team roles)
- **Team and roles** in the dashboard (it was "Team and backup"). The Director gives a person one or several roles, and creates, changes and deletes roles himself. Eight are ready: Events Manager, Social Media and Publications, Secretariat, Website and IT, Sales Manager, Books and Articles Editor, Finance, Readers and Community. Guide: [TEAM_ROLES.md](TEAM_ROLES.md).
- **How it works:** a role is a name and a list of permissions (16 in all: articles, prices, orders, messages and so on). Roles of one person add up. The API checks the permission at every address; the dashboard shows only what it allows. Each team member sees "What you can do here" in plain words. Before this, orders, prices and settings were for the Director only.
- **Database:** migration 022 applied in the Supabase SQL editor and checked: 8 roles, visitors cannot read or write them, browsers cannot write to profiles. Nobody held an old role, so nobody lost access.
- **A book without a price** now says "Not on sale yet" instead of loading for ever (one person can add a book and another set its price).
- **Developer** page is now Website health and also holds the content backup; sign in settings there stay with the Director and the developer.
- **Stripe:** the webhook now also sends `charge.refunded`, `checkout.session.async_payment_failed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired` and `invoice.payment_failed`, so refunds and failed payments reach the orders. A second endpoint ("thin", pointing at the website itself) does nothing and can be deleted.
- **Supabase "28 January":** the free plan does not end. That is the day the monthly allowance starts again. Only the downloads are over (5.6 of 5 GB), all from our own testing on 30 December; nothing since.
- **Google Search Console:** verified under the project's Google account; the proof file `frontend/google98d562deea58fa3f.html` must stay online. Sitemap sent again and read by Google the same day; /books and /foundation are in its priority queue. Before this Google listed 3 pages; the sitemap has 23.
- `/api/health` now also says which commit the server runs.
- **Checked:** 76 API tests (every address with every permission) and the script tests; the dashboard in a browser as each role, two merged roles, developer, Director and reader at 1280, 390 and 320.
- **Way back:** tag `before-team-roles-2026-12-31`. The database change only adds and can stay.
- **Stopped at:** finished. Alpha gives the first roles.

## 31 December 2026 (LIVE: choose the Book Store or the Foundation, an address for every page, language welcome)
- **Home:** under the banner a visitor chooses The Book Store or The Foundation. Each front page (/books and /foundation) shows all its options as the visitor scrolls, with a bar of options that stays in reach and marks where you are, going down and coming back up.
- **First visit:** the site asks for the language first, in the visitor's own language. All 28 are published. Words we are not sure of stay in English. Unfinished languages (Fula, Mende, Temne, and the drafts) show a friendly note: send us better words, or skip and read on. Suggestions go to `POST /api/contact/words`; a person checks them before anything changes on the site.
- **Motion:** sections rise when scrolling down and settle when scrolling up; buttons answer to touch and mouse. Nothing moves for people who ask their device for less motion.
- **An address for every page** (canwetalkvoice.com/books, /essays, /events and so on), each a real page with its own title, description, main heading and data for search engines. Old # links still work. `scripts/build-pages.mjs` writes them all (it replaces split-app, build-og-pages and build-sitemap). Look at a build on this laptop with `node scripts/preview.mjs dist 5600`.
- **The faults left on 30 December are fixed:** a refunded chapter locks again, one Book Club payment page at a time, the last seats of an event cannot be taken twice (migration 021, applied). Visit counts only take real page names.
- **Speed, live, middle of three runs:** phone home 95, books 99, Foundation 95; computer 100. Accessibility, best practices and search 100 on all. A single phone run can dip into the 80s: the test machine varies. The page paints first and the script starts after the top picture.
- **Found just before publishing:** because the script now starts late, the offline worker was no longer registered for new visitors. Fixed, with a test. Anything in app.html that waits for the `load` event must also check `document.readyState`.
- **Checked:** 62 API tests, 39 script tests; every address at 390 and 1440 on the live site: no errors, no sideways scroll; buying, signed copies, Book Club, sign in with code, sign out, hostile text and links, offline use of a page never opened before.
- **Way back:** tag `before-store-front-2026-12-31`.
- **Stopped at:** finished and live. What is left needs Alpha or a native speaker: top of ROADMAP.

## 30 December 2026, evening (LIVE: two places on one website, full audit)
- **The Foundation as its own entity.** One website, two places. "Can We Talk?" is Alpha's books, essays, audio and Book Club: midnight blue header, its own name, order emails signed "Can We Talk?". "The Misfit Voice Foundation" is the institution: green header, logo, front page `#foundation`, own address canwetalkvoice.com/foundation with its own share picture. A strip above every inner page switches between them. Which page belongs where: the `PLACE` list near the top of the main script in app.html. Alpha still has to confirm the sentence "Buying a book is an order for the book, not a donation to the Foundation."
- **Home page:** right under the banner a visitor chooses: buy a book, or go to the Foundation. No separate gate page.
- **Own copies of files.** Supabase's free plan allows 5 GB of downloads a month and showed 103%, mostly from our own testing. One film is 20 to 40 MB, so visitors would have used it up too. `scripts/keep-files.mjs` now copies every published picture, film and sound into the site (/files) at each publishing; Supabase is only asked for uploads newer than the last publishing. In tests, block `/storage/v1/`.
- **Audit by area (API, website security, buying, look, code review).** Main faults, all fixed: shared book links broke the page; staff-typed text could run as code; one visitor could use up everybody's request limit; paid orders told nobody; newsletter readers never got anything; Buy Now counted twice; members could not cancel; a waiting list place said "registered"; Arabic page titles sat on the wrong side.
- **New:** content security policy on every page (`scripts/add-policy.mjs`), libraries served from the site, `POST /api/bookclub/cancel`, clearer cart and order messages, order status in words in the account.
- **Database:** migrations 019 and 020 applied in the Supabase SQL editor and checked.
- **Checked:** 57 API tests, 33 script tests; all pages at 390 and 1440 and the main ones at 320, 768, 844x390 and 1366: no sideways scroll, no errors; Arabic, German and French; buying, paying, payment return, membership join and cancel against a copy of the API; dashboard and security scripts.
- **Request limits:** 300 requests in 15 minutes per address is about 20 people opening a page, and people on one mobile network or event wifi share an address. Found on the live site right after publishing. Now 5,000 for reading and 1,000 for changes; emails, registrations and payments have their own smaller limits.
- **Publishing was delayed** about two and a half hours by a GitHub Actions outage (30 December, 20:05 UTC), not by the site. `before-two-places-2026-12-30` marks the version before.
- **Speed measured live:** phone 87 to 92, computer 99; accessibility, best practices and search 100 on both.
- **Known, small, left:** refunding a chapter does not close it; two Book Club payments opened at once can both charge; the last seats of an event can be taken twice in the same second; visit counts accept made up page names.
- **Stopped at:** see the top of ROADMAP.

## 30 December 2026 (LIVE: the Foundation site, 24 languages, home page motion, short address)
- **Live:** Alpha approved. `redesign/foundation` merged into `main`; site and API published. Migration 018 applied in the Supabase SQL editor.
- **Way back:** tag `pre-foundation-2026-12-30`; Desktop/can-we-talk-backup-2026-12-30 holds the code and, in `database/`, all 23 tables as JSON with the schema.
- **Languages:** the new wording is in 24 languages. Fula, Mende and Temne show the new phrases in English: they need a native speaker, not a guess. Old phrases in those three are still translated.
- **Home banner:** one opening moment, once per visit: the sun warms, its light runs along the gold ribbon from the drum to the pen, and the motto is written as it passes (about 2 seconds, CSS only). Reduced motion shows the finished banner. Arabic writes from the right. Phones have their own picture, `art/banner-phone-v1.webp`, made from the same art; before, two cropped halves showed with a gap.
- **Scroll motion:** sections no longer slide in from alternating sides and hide again. Only the book covers and gallery photos rise, once. This also fixed cards reacting up to half a second late to the mouse, and buttons staying lifted after a tap on phones.
- **Menu:** wraps to two rows for longer languages; larger arrows for easier tapping.
- **Short address:** foundation.canwetalkvoice.com (cPanel subdomain, A record 27.50.84.57, valid certificate) forwards to canwetalkvoice.com. Decision: the Foundation stays the main site; a second site would split visitors, search results and work.
- **Measured live after the last deploy:** phone 92 to 97, computer 100; accessibility, best practices and search 100 on both. Five main pages at 390 and 1440: no errors, no sideways scroll.
- **Not done:** no real event registration or email was sent, and the live dashboard was not opened (needs Alpha's sign in).
- **Stopped at:** finished and live. What is left is at the top of ROADMAP.

## 30 December 2026 (The Misfit Voice Foundation: new design, on a branch, not live)
- **Why:** people read the site as a Sierra Leone site. Alpha's brief makes it worldwide and puts The Misfit Voice Foundation at the head of it. His brief also says: nothing goes live before he approves the home page and the dashboard.
- **Where:** branch `redesign/foundation`. `main` and the live site are unchanged. Tag `pre-foundation-2026-12-30` marks the state before; a full copy of the code history is in Desktop/can-we-talk-backup-2026-12-30.
- **Site:** Foundation banner (Alpha's picture, lettering redone as real text), his palette (forest, gold, ivory, terracotta, midnight), Alegreya headings, eleven sections with menus, new pages Human Rights, Peacebuilding, Arts and Culture, Media Centre, Support Us (donations stated as not open), a rebuilt About, International Events with registration, sections inside The Misfit Voice. Flag colours and the "from Freetown" wording are gone; book subtitles and one line on Alpha's profile still name Sierra Leone. Every old address (#essays, #book-..., /book/, /essay/) still works.
- **Dashboard:** grouped menu, visits chart, events and registrations, programmes and press, newsletter list, team roles (editor, events, communications), activity list, content backup, drafts and scheduled articles.
- **API:** migration 018_foundation.sql (**not applied yet**), routes posts, events, staff, `lib/scheduler.js`, `can(permission)` in middleware/auth.js. Without the migration the site falls back to the built in New York event.
- **Checked:** 27 script tests, 37 API tests; 18 pages at 320 and 390 wide and the main ones at 1440, no sideways scroll; dashboard, scheduling, roles and registration driven in a browser with sample data. Not yet run against a real database with 018 applied.
- **Known gap found:** migrations 004 and 005 use public.media_coverage, which no file in the repo creates, so the repo alone cannot rebuild the database.
- **Domain and mail (Registry Australia, cPanel):** the hosting plan did not end. It is active, renews by itself, next on 3 March 2027; the domain on 3 September 2027. Three mailboxes, 97 MB of 10 GB used, Email Deliverability valid, certificates cover every name. Added to DNS so phones can find the mail server: A records `imap` and `pop`, SRV `_imaps._tcp` (993), `_submissions._tcp` (465), `_submission._tcp` (587). `smtp.` was added and removed again: the server has no certificate for that name when sending. Phone steps: [EMAIL_ON_PHONES.md](EMAIL_ON_PHONES.md).
- **Stopped at:** waiting for Alpha's approval. Go live steps are at the top of ROADMAP.

## 21 December 2026 (Play Store readiness)
- Pushed the six commits from 11 December (API crash fix and the rest) after the backend tests (27) and the translation tests (27) passed. The Pages deploy succeeded; site and API health answer.
- Play readiness checked: the signed bundle in Desktop/can-we-talk-android targets API 36 and is signed with the key whose fingerprint is live in assetlinks.json; the Play build hides eBook, audiobook and Book Club purchases; privacy and account deletion pages load. Checklist updated (docs/google-play/06-release-checklist.md).
- The Android project is now on GitHub too (private: bandadevelopers2026-sys/can-we-talk-android), without its signing key.
- Stopped at: waiting on the Play Console account holder (create app, closed test, then add the Play app signing fingerprint here).

## 11 December 2026 (error check of the whole project)
- **One bad request could stop the API.** Express 4 does not catch errors in async routes, so Node stopped. backend/lib/asyncRoutes.js now sends them to the error handler (answer 500, logged). Reproduced locally with an /api/auth/welcome request whose email was a list; that route also checks its input now.
- **Book Club subscriptions were not saved.** The webhook used an upsert on stripe_subscription_id, whose unique index is partial (migration 001); Postgres refuses ON CONFLICT on it and the error was ignored. Without the row, cancelling never ends a membership and deleting an account cannot stop the billing. Now a plain insert; any failure answers 500 so Stripe sends the event again. Found by reading the code and the migrations; the live table was not checked.
- Deleting an account stops, with a message, when the membership cannot be checked or an active member has no saved subscription.
- Postage rates could not be saved in the dashboard (same cause: the index is on upper(country_code)). Now update, then insert.
- **Emails.** The Resend library reads replyTo, not reply_to, so every reply went to info@ (also Alpha's replies to contact messages). The new essay email put all members in one "to" line, showing their addresses to each other; now one email each, 100 per batch. Refused emails are now errors instead of passing silently, and cannot fail the publishing of an essay.
- A payment event that arrives again after an order is shipped no longer sets it back to paid. Newsletter sign up no longer mixes up addresses that differ only where one has an underscore.
- Site: no more sideways scroll on computers (the loading nib ran past the scrollbar, on every page). The service worker also saves the page's scripts, so the site opens offline after one visit.
- Tests: backend/lib/routes.test.js runs the real routes against a fake Supabase, Stripe and Resend.

## 1 November 2026
- Google Search Console verified for https://canwetalkvoice.com (URL prefix property, HTML tag in frontend/app.html: keep it, removing it loses verification). The Domain property needs a TXT record at Serv instead; not used.
- sitemap.xml and robots.txt are written at every publish (scripts/build-sitemap.mjs, step in deploy-pages.yml): home, privacy and account deletion pages.

## 22 October 2026 (languages, step 1 of 2; design and plan from 18 October)
- **Can We Talk? in 28 languages.** English, French, Portuguese, Spanish, Arabic (right to left), German, Italian, Dutch, Russian, Chinese, Hindi, Turkish, Indonesian, Swahili, Hausa, Yoruba, Igbo, Zulu, Afrikaans, and as labelled drafts Nigerian Pidgin, Krio, Temne, Mende, Fula, Wolof, Twi, Amharic, Somali. Design: docs/superpowers/specs/2026-10-18-languages-design.md; plan: docs/superpowers/plans/2026-10-18-languages.md.
- How it works: the site stays English underneath; frontend/i18n/layer.js swaps every visible string from frontend/i18n/<code>.json (keys are the English text) and keeps doing so as the page changes. The language is chosen from the phone, the floating translator button (bottom corner; also inside the first visit privacy banner), the sign up form and the account menu. Signed in readers keep it on every device (profiles.language, migration 016, applied 22 October; the sign up trigger copies it). English visitors load no dictionary; others never see English flash first (the page waits up to 1.5 s for its dictionary).
- Alpha's essay, the book descriptions and the gallery captions are translated too (table content_translations; the API returns them for ?lang=). Translated essays say "Translated from English" with a Read the original button. Book titles stay English. Readers' comments and names are never touched.
- Emails (welcome, order, Book Club, newsletter, new essay) and notifications go out in each reader's language. Translation suggestions ("Suggest a better wording") go to info@ only, never to Alpha.
- Right to left checked at 360 px (no sideways scroll; the bot trap and the reader's measuring box were parked off screen on the scrolling side).
- Tests: node --test "scripts/*.test.mjs" (extractor, coverage, layer in a real browser, the language controls, content loader) and node --test "lib/*.test.js" in backend (languages, contact routing, email builders, notifications).
- New English text: run node scripts/i18n-extract.mjs, then node scripts/i18n-coverage.mjs to see what each language misses.
- Independent review before going live found and fixed: contact reasons were sent translated (translation suggestions would have reached Alpha), the editors could save a translation over Alpha's English, the Arabic account menu ran off screen, English text was mirrored inside Arabic pages, page counters were untranslatable, existing members were pinned to English (migration 017, applied: the language is empty until chosen), and a failed download could overwrite a reader's language. Live tour on canwetalkvoice.com in French, Arabic, Swahili and Krio at 360 px and French at 1440 px: no translatable English left, no errors, no sideways scroll on phones. Alpha's content (essay, book descriptions, gallery) is live in 25 languages (not Temne and Mende, which would have been invented); source files in docs/translations/content.
- Waiting on the owner: Alpha's Google Cloud Translation key, so new posts are translated automatically (steps in CLAUDE_HANDOFF.md). Until then new posts show in English.

## 17 October 2026
- **Contact form fixed.** It used to show "thank you" and keep nothing (a speaking request to Alpha was lost). Now POST /api/contact saves the message (table contact_messages, migration 015), emails Alpha (ADMIN_EMAIL, Reply goes to the sender) and notifies his devices. Dashboard: new Messages tab with unread badge and banner, mark read, replied or new, reply by email, delete. The Speaking page pre selects "Speaking engagement".
- **Gallery v2.** Photos, videos and documents (newspaper articles, letters with several pages). Upload by drag and drop or tap, several files at once, photos shrunk before upload; everything optional (related book or essay, title, note, section, date, outlet, link, slideshow). Public: random photo slideshow, filters, masonry tiles, a full screen viewer (swipe, zoom, keyboard, the phone back button closes it), and on every book page a "Book gallery, articles and newspapers" section with quick buttons near the top; essays show their linked items too. The server works before and after migration 015.
- **Loading.** Books, essays, gallery and settings load with retries, and the last good copy is kept on the device and shown at once, so the site never says "no essays published" while loading or after a passing failure; it retries by itself. Service worker v4 keeps every public photo once seen (shown offline), up to 250.
- B&A credit email corrected to bandadevelopers2026@gmail.com.
- **Password reset fixed.** The emailed link came back as "#password-reset#access_token=..." and the sign in library read only the part after the first "#", so it never got the token: the form showed but saving always said the link had expired. The page now keeps only Supabase's part before the library starts. Also: the privacy banner no longer covers the sign in window on phones (it hid the Save button), the window stays open after saving with "Password updated" and a Continue button, and an expired link opens Forgot password with a clear message. Tested end to end with a temporary account (deleted after).
- **Speed (PageSpeed).** Publishing now moves the 290 KB main script out of the page into a cached app-<hash>.js (scripts/split-app.mjs, run by the Pages workflow; the source is still the one app.html, keep `<script data-main>`), and the sign in library is kept on the site (frontend/vendor, pinned 2.118.0) instead of jsdelivr; both load with defer from the head. Removed a leftover jsdelivr preload (it downloaded the library twice). Author photos now really load lazily (loading was set after src). New workflow `Speed check` runs Lighthouse on Linux after every code deploy and shows the scores as notes on the run. First result: desktop Performance 100, phone 96, Accessibility and SEO 100. Lighthouse run on this Windows laptop reads lower on phone (about 75) because a fresh browser here spends about a second setting up system fonts; trust the GitHub run.
- **Email addresses match the real mailboxes** (info@, books@, alpha.jalloh@canwetalkvoice.com; the owner's cPanel list, 18 October 2026). The site showed questions@, sales@ and essay@, which do not exist (mail to them bounced), and sent from questions@. Now: backend/lib/mailboxes.js; emails are sent from info@ (EMAIL_FROM's questions@ is swapped in code); replies go to info@ (welcome, newsletter, new essay) or books@ (orders, Book Club); contact form messages go to the mailbox for their reason (speaking and press: Alpha; bookstore orders and signed copies: books@; the rest: info@) and always to Alpha as well; contact page, privacy.html and account-deletion.html list only the three real addresses. Resend accepted a test from info@ (sent to the B&A inbox).
- **Reader fixed (essays, books, manuscripts).** The cover page was blank: a later rule (.book-page .bp-text position relative) squeezed the cover to 0 height, so only a sliver showed during page turns; it now fills the first page (phone: the cover, then the text; computer: cover on the left, text on the right), on deep green while the picture loads. Pages no longer turn by themselves: scrolling up or down (mouse wheel, vertical swipe) used to turn pages, which also jumped to the end and popped the rating card; now only Next and Previous, a sideways swipe or trackpad swipe, and the arrow keys turn pages (Space and Page Down scroll). In essay and book lists a picture opens the essay or book instead of a zoomed photo (zoom stays on a book's own page and in galleries), and the whole essay card opens the essay.
- Notifications tested end to end in real Chrome (normal profile): "Notify me" subscribes and the button reads "Notifications on"; the test subscription was deleted.
- **Notifications switched on.** Render had no VAPID keys, so the API answered "Notifications are not configured yet". Without Render access, the keys (checked to be a matching pair) were put in a private Storage bucket server-config (file server.json, not public, refused to the anon key); backend/lib/serverConfig.js fills only missing VAPID_* values from it at start, and lib/push.js now reads the keys when needed. Render values always win; rotate by setting new keys on Render and deleting the file.
- **Sign in and email settings in the dashboard** (Developer tab, developer accounts only, second factor enforced where on): allow new accounts, require email confirmation, email and password sign in, two step sign in, secure email change, shortest password, how long email links last, site address and return addresses, the mail server (one click: send sign in emails through Resend, using RESEND_API_KEY and EMAIL_FROM on the server, 100 an hour), the confirmation and reset email wording, and Google sign in. Backend: backend/routes/authSettings.js under /api/dev/auth-settings, using the Supabase Management API with SUPABASE_ACCESS_TOKEN (a personal access token, server only). Only listed fields can change, types are checked, secrets are write only (the browser only sees whether they are set), risky switches ask first, and every change is written to app_error_logs (level info, source auth-settings) without secret values. Until the token is added the card shows the three steps. Tested with a simulated server (nothing real changed).
- **Pen loading animation** (the owner found the bar too loud): a fine ink line writes itself under the header with a small gold nib while anything loads; when slow, a little pen stitches a broken line back together ("Slow connection. Mending the line…"); offline, the pen waits; back online, "Connection mended." The same pen replaces the spinning ring on gallery placeholders, video buffering and the full screen viewer (PEN_LOADER in app.html).
- **Search covers everything:** reader comments (new public GET /api/search: visible comments with the name shown on the page, and audiobook chapter titles; no emails, no hidden comments, no paid audio), every heading and its text on every public page (the page opens at that spot, briefly highlighted), book formats and video titles, and help for comments and reviews, samples and signing out.
- **Account menu and Sign out:** the name (computer) or initials (phone) open a menu with the reader's name and email, Your account and library, Book Club, Dashboard (staff) and Sign out; the phone menu shows "Signed in as …" with Your account and Sign out. Phone header fits from 360 px on inner pages (smaller name and back arrow on narrow phones, Sign in becomes 👤 under 395 px, an empty cart icon steps aside under 350 px).
- **No bare pages:** empty cart shows the books with covers and prices plus Browse and Listen; the account page for a visitor shows Sign in, Create a free account, what an account gives, and Forgot password (it used to say Loading forever with a Sign out button); Speaking has topic descriptions, formats, three booking steps and a slideshow of event pictures; book pages hide the "No media coverage added yet" section when empty.
- **Email confirmation:** confirmation is on in Supabase (mailer_autoconfirm false). Tested end to end with a temporary account (admin link, nothing sent): signing in before confirming now opens "Check your email" with Send the email again (one a minute); signing up shows that panel instead of an alert; the link from the email signs the reader in, clears the token and says "Your email is confirmed"; an expired link explains what to do.
- Removed the visible "This is a starter template, not legal advice" notes from the Privacy and Terms pages (owner, 18 October 2026); the in-site Privacy page now links to the full policy (/privacy.html) and account deletion, Terms links to both. Confirmation emails go through Supabase's own mailer unless custom SMTP is set in Supabase Auth settings (its free mailer allows only a few emails an hour); setting SMTP to Resend (already used for the other emails) is recommended.
- **Sign in and Join, easy to find.** Phone header: a Sign in button (the reader's initials once signed in, opening the account); the phone menu starts with Sign in and Create account (hidden once signed in); computers: Sign in and Join free in the header. Any element with data-auth-open="signin|signup|forgot" opens that panel (one delegated handler, so it survives sign out).
- **Search everything.** One search (header 🔍 or Search pill, a bar on the home page, the phone menu, the / key or Ctrl+K) over books (with descriptions), essays (with summaries, opening the essay itself), newspapers, photos, videos and events, every page, and help (sign in, create an account, forgot password, buy a book, invite Alpha to speak, get the app, notifications). Case, accents and small typos do not matter; with no exact match the closest are offered. Grouped results with covers, highlighted words, arrow keys and Enter, recent and popular searches; full screen on phones and the back button closes it. The old search only matched book and essay titles and sent essays to the list.
- Header on mid size screens (901 to 1240 px): labels never wrap; search becomes an icon and the duplicate Shop Books button hides there.
- **Loading animation.** A thin flag coloured bar slides under the header whenever anything takes more than a quarter second (fetch is wrapped once, so every request counts); a pill says "Slow connection. Still loading…" after 6 seconds and "You are offline…" when offline; gallery placeholders show a ring and "Loading the gallery…"; pictures shimmer then fade in; a ring in the flag colours shows while a video buffers.
- **Videos.** Every gallery video has a picture (taken in the browser from the sharpest of a few moments, never a dark or blurred frame; done automatically on upload, and done for the three videos already uploaded). Tiles show the picture at once, so a fast scroll never shows an empty box; the most visible video plays muted while on screen and pauses when it leaves; nothing downloads until a video comes near the screen; no autoplay on Data Saver, 2G or 3G, or with reduced motion. Book page videos do the same. The editor can change a video's picture.
- **Slideshows everywhere.** One component (createSlideshow) for the gallery page (photos and newspapers, random order), the home news section, and the newspapers and book gallery tabs on book and essay pages, whenever there are two or more. Each change uses a different transition (newspapers: page turn, wipe, rise, fade; photos: fade, slide, zoom, wipe, iris, rise), newspapers and upright photos show whole over a blurred copy, a progress line drives the timing and pauses on touch, hover, off screen or a hidden tab. Newspapers with several pages turn them on their tile.
- **Changes show everywhere at once.** The API keeps when the gallery, books, essays and settings last changed (backend/lib/changes.js, GET /api/changes, outside the rate limit); open pages check every 25 seconds while visible and at once when they come back, and reload only what changed. Gallery answers are no longer cached by browsers (no-cache) and the page always revalidates API reads, so the author's own edits show immediately. Deleting a gallery item deletes its files in Storage too (photo, pages, video, video picture), and replacing one deletes the old file; files still used by another item are kept; only the gallery/ and gallery-video/ folders are ever touched.
- **Gallery items are fully editable after upload.** Dashboard list: a short summary per item with Edit and Delete. Edit opens every field (type, section, related book or essay, title, newspaper or sender, date, note, link, slideshow), replaces a photo, adds, reorders and removes the pages of a newspaper or letter, and changes a video link or file. A background refresh never wipes an open editor. Tested in a sandbox (saves and uploads intercepted).
- Migration 015 was run by the owner (checked: contact_messages and the new gallery columns exist). The uploaded newspaper was turned into a "Newspaper or letter" (section In the media, out of the photo slideshow). The reader showed a page twice when the cover was also in the page list; fixed.

## 16 October 2026 (night): phone speed
- Found why phones stayed busy: the Download the App button pulsed by animating its shadow, which repainted it on
  every frame from 1.2 s to 9.6 s (the whole time Google measures), and the waving flag is an SVG filter redrawn on
  every frame by the main processor. After loading, a simulated slow phone's main thread was busy 73% of the time.
- Fixes in frontend/app.html: the pulse is now an opacity ring (done by the graphics chip); the flag waves only on
  screens wider than 900 px, starts 1.5 s after load and pauses while off screen (phones show it still); the first
  screen no longer fades in from transparent (other views still animate: showView adds html.view-switched); the
  reading progress bar scales instead of changing width (no layout while scrolling); the author photo's canvas blur
  runs only when the photo is about to scroll into view.
- Measured on this laptop (4x slower CPU, same live API): main thread work in the first 8 s went from 10.4 s to
  5.6 s; idle time busy from 73% to 4%; rendering time per load from about 0.6 to 1.3 s down to about 0.25 to 0.4 s.
  No console errors; desktop flag still waves; page transitions still animate.
- Left: the main script is one block of about 450 to 550 ms on a slow phone (Google counts most of it as blocking);
  splitting the dashboard and reader code out of the page is still the next step. Google PageSpeed quota was used up
  for the day, so the official score should be re-checked tomorrow.

## 16 October 2026
- Added BRAIN.md (project hub), LOG.md (this file) and ROADMAP.md, and linked them from CLAUDE.md and AGENTS.md.
- Website stays on GitHub Pages (owner decision). Prepared the move of the domain's DNS from Serv to Cloudflare so the site stays online when the Serv plan ends in December: docs/DNS_MOVE.md and docs/dns/canwetalkvoice.com.zone (copied from the live records). The B&A owner area now checks the site daily and sends renewal reminders.

## Earlier work (rebuilt from the git history on 16 October 2026)

### 15 October 2026
- Notes: speed results and what is left (24b1d43)
- Book Club read links get real addresses (45c0dda)
- Essay, share, install and notification links get real addresses (1010cce)
- Links search engines can follow (books, essays, sign in); release card headings in order (ce9a1d4)
- Speed: fonts served from the site, author photo keeps its own shape (f3c9d32)
- Speed: no reload on first visit, resized WebP images, non blocking fonts, lighter motion (c8ed45a)

### 12 October 2026
- Notes for AI assistants: continue from the notes on any computer, push before stopping (23188df)
- Forward browser error reports to Sentry when SENTRY_DSN is set (capped per hour) (a01c8a3)

### 11 October 2026
- Progress: Play bundle built and signed, release checklist status (afc4f5a)
- Download offer on the first visit only, then a footer link; app signing fingerprint in assetlinks (06180ba)
- Share links for every essay and book, manuscript upload, free opening, watermark, desktop footer (0457c0e)
- Describe each book format instead of repeating its name; store listing copy (adbf46e)
- Play Store build mode: printed books only, digital purchases hidden in the Play app (e225e9d)
- Live events, articles and press on Events, Gallery and home; 50 MB upload check (f83f396)
- Show the whole head in round author avatars, uncropped author strip photo (2f82ad9)
- Phone tab bar, Listen page, gallery, notifications, owner access and reader fixes (8c5d85b)

### 9 October 2026
- Fix the squeezed footer and the last edge to edge layers (90b4655)
- Give the dashboard a sidebar on laptops, chips on phones (1e4164f)
- Fix dashboard tabs crushed onto one line, make grids responsive (68b26b3)

### 7 October 2026
- Repeating scroll motion, covers in the admin table, styled scrollbar (896280d)
- Save the free sample length when a book is created (899ebdc)
- Fix broken cover uploads, read essays as books, add sign off (69966dc)

### 6 October 2026
- Rebuild mobile navigation, reorganise the dashboard (4850c74)
- Vary motion per view, fix mobile overlap, split bio and photo saves (f49ed24)
- Fix settings save, rebuild scroll reveal, close remaining gaps (4133fec)
- Add reading progress, newsletter, shipping, samples, author photo (d2b7b87)
- Update progress log (52f00d1)
- Add welcome animation, consent notice, developer contact card (2ac815f)
- Add narration, format setup on new books, protection docs (5ce6820)
- Update progress log for metadata, motion and icon versioning (d3972e1)
- Add book metadata, motion layer, versioned icons, download button (65f2449)
- Remove fabricated reviews, purge all dashes, add progress log (28bd087)

### 5 October 2026
- Apply flag icon, add comment moderation, document payments (ba5bdb3)
- Add 2FA, account settings, app history, and the Play Store package (ac28c69)
- Add password reset, harden sign in, credit B&A Developers (3a3714f)
- Add developer diagnostics, audiobook uploads and video support (3f70e76)
- Remove dashes, add PWA, book reader, analytics and security fixes (8f8ff55)

### 4 September 2026
- Sync author prices with checkout (ab14e65)
- Redeploy production Stripe configuration (42e2718)
- Fix Stripe Checkout payment methods (247c3db)
- Expand payments uploads and monitoring (f784a45)
- Measure reader pages to fit A4 layout (9247551)
- Add paged readers and production operations (b9c92cf)
- Harden production checkout and ebook access (ab3e78c)
- Document production environment configuration (0abbb4e)
- Update official contact emails (d1a980f)
- Store edited book prices in formats (f094ad4)
- Document deployment handoff (1a12156)
- Allow production frontend origins (48a2682)
- Configure GitHub Pages custom domain (a7f4d9e)
- Add API root status endpoint (bb3f38b)

### 3 September 2026
- Flatten project structure again (1179c01)
- Restore original project directory layout (e3e1bf5)
- Connect frontend to deployed API (565f6f1)
- Deploy frontend to GitHub Pages (89f723f)
- Flatten project directory structure (5a9aa41)
- Initial backend (cf97bf1)
