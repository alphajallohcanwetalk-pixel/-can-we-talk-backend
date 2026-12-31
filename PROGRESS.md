# Progress log

Running state of the project. **Update this at the end of every working
session** so the next one can pick up without re-deriving anything.

Last updated: 11 October 2026

---

## Live URLs

| What | Where |
|---|---|
| Website | https://canwetalkvoice.com |
| API | https://can-we-talk-backend.onrender.com |
| Repo | https://github.com/alphajallohcanwetalk-pixel/-can-we-talk-backend |
| Database | Supabase project `ppojnjgzrolzjmtblgwf` |

Frontend deploys from `main` via GitHub Pages. Backend deploys from `main` via
Render. Database migrations are **run by hand** in the Supabase SQL editor.

---

## Open items

### Needs the owner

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

### Needs building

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

## Migrations

Applied in order, by hand, in the Supabase SQL editor.

| File | Applied | What it does |
|---|---|---|
| `001` to `003` | yes | Original schema, storage, format availability |
| `004_rls_and_grants_hardening.sql` | yes | RLS on every table, revoked anon grants, pinned `search_path`, fixed storage policies, foreign key indexes |
| `005_content_cleanup.sql` | yes | Removed test content. Left only the two real books |
| `006_media_buckets_and_video.sql` | yes | Private `audiobook` bucket, public `media` bucket, `video_urls` columns |
| `007_developer_role_and_error_log.sql` | yes | `is_developer` flag, `app_error_logs` table |
| `008_rls_policy_performance.sql` | yes | Wrapped `auth.uid()` in a select inside policies |
| `009_comment_moderation.sql` | yes | `is_hidden` on comments, `comment_reports` table |
| `010_book_metadata.sql` | yes | ISBN, publisher, publication date, pages, language, genre, edition |
| `011` to `013` | yes | Reading progress, newsletter, shipping, samples, essay progress, storage author check |
| `014_audio_essays_gallery_push.sql` | yes (11 Oct) | `essays.audio_url`, `gallery_items`, `push_subscriptions`, audio allowed in `media` bucket |
| `015` to `017` | yes (Oct) | Contact messages, gallery fields, languages |
| `018_foundation.sql` | yes (30 Dec) | Events and registrations, posts, team roles, scheduled essays |
| `019_audit_hardening.sql`, `020_staff_activity_update.sql` | yes (30 Dec) | Storage: staff can only add files; sold chapters cannot be deleted; no negative prices; a newsletter goes out once |
| `021`, `022_team_roles.sql` | yes (31 Dec) | Event seats cannot be oversold; team roles with permissions (docs/TEAM_ROLES.md) |

---

## 11 October 2026 session

Fixed: essay covers were uploaded but never saved (API dropped the field);
dashboard tables showed "No essays yet" before data arrived, which looked like
a published essay had vanished; refresh and Stripe returns always landed on
home; phones had no back button; essay categories were a long list (now a chip
row that jumps to results); Book Club library and home essays were hand typed
placeholders; a stale "Audiobook $16.99" and old prices showed before live
prices loaded; choosing a format on a book page did not select it, so every
order went in as the first format; plans, contact form and essay column ran
off the side of a phone.

Added: phone tab bar (Home, Books, Essays, Listen, More); Listen page for
audiobooks and audio essays with save for offline; working player progress and
seeking; New releases on home; reader pages end on full sentences; cover as the
first page; read along narration that follows page turns; scroll and swipe to
turn pages; rating prompt at the end; owner entitlements (author gets every
paid feature, eBook not offered to him); "Your library" on the account page;
payment returns wait for Stripe and open what was bought; gallery of events,
articles and media with photos and videos (dashboard tab "Gallery and press");
app notifications for new books and essays; audio upload for essays; optional
ElevenLabs narration; author photo shown whole instead of a tight crop.

Verified with a headless browser on phone (390 px) and laptop (1366 px) across
22 pages: no script errors, nothing off screen, every reader page ends on a
sentence. Owner access verified against the API as the author account.

## 11 October 2026, later the same day

- Essay cover for "REALITY HATES ME" recovered from storage and attached.
- Round author avatars show the whole head; author strip photo uncropped.
- Every upload path tested live as the author and cleaned up: covers, gallery
  photos, essay audio, gallery video, private chapter audio. Real limit is
  50 MB per file (storage plan); the dashboard now says so before uploading.
- Events page, Gallery and a home "Latest events, articles and news" section
  are fed from the dashboard's Gallery and press tab, newest first.
- Share links: `/essay/<id>.html` and `/book/<id>.html` carry title and cover
  for WhatsApp; share buttons in the reader, on essay cards and book pages.
  Unbuilt links fall through 404.html to the right essay or book.
- Manuscripts: Word, EPUB, text and PDF import with paragraphs; editing a book
  no longer wipes its manuscript; the dash clean up no longer flattens
  paragraphs (it did for any text containing a dash); book routes take up to
  5 MB. Visitors read the front matter plus the first page of Chapter One;
  buyers, members and the author read everything.
- Watermark: reader's name and email, faint, behind the text.
- Play build mode (`/?src=play`): eBook, chapter and Book Club purchases
  hidden. Privacy policy and Data safety updated.
- Download offer appears during the first visit only; afterwards a footer link.
- Desktop footer columns restored (an invalid grid rule had collapsed them).

## Current data

Two books, both live: *Monopoly of Happiness* and *Mr. President, Can We Talk?*
Zero essays, zero audiobook chapters, zero orders, one real comment.

All test content is gone, including the book called "repositor".

---

## 15 October 2026: speed (B&A Developers)

Lighthouse before: mobile performance 34, desktop 61 (FCP 6.5 s, 7.6 MB, TBT 2 s).

- First visits loaded the site twice: the new service worker claimed the page and the
  `controllerchange` handler reloaded it, which also cancelled the data requests ("Failed to
  fetch" errors). It now reloads only when an older worker is replaced.
- Images from Supabase Storage go through `sized(url, width)`, which uses the render endpoint
  (resized, WebP when the browser accepts it). Book covers went from 5.4 MB and 1.6 MB to about
  100 KB. Use `sized()` for every new place that shows a Storage image.
- Fonts are served from the site (`frontend/fonts`, latin only, copied by the Pages workflow);
  Inter and Alegreya are preloaded. supabase.js is preloaded. To change fonts, download new woff2
  files there and update the @font-face rules at the top of the stylesheet.
- Reveal animations no longer animate `filter: blur` and the sticky header has no backdrop blur
  (both cost a lot on phones; opacity and movement are unchanged). The install arrow nudges 3 times.
- Book links point to the share pages (`/book/<id>`), essay "Read" links to `/essay/<id>`, sign in
  links to `#account`; their click handlers call `preventDefault()` and open in the page as before.
- Menu links have real `href="#view"` addresses (crawlable); footer headings are h3; B&A credit
  button label matches its text; small text contrast raised.
- Measured with the real site and data: 8.5 MB down to about 1.1 MB on a phone, one page load.
- Lighthouse after (live, this laptop, two runs each): mobile performance 74 to 79, desktop 81 to 90;
  accessibility, best practices and SEO 100 on both. Page weight 656 KB on mobile.
- What is left for speed: the page is one 500 KB file whose script runs in full on load (sometimes
  about 0.5 s of blocking on a slow phone), and GitHub Pages caches files for only 10 minutes. Splitting
  the dashboard and reader code into files loaded on demand would be the next step.

## 16 October 2026: phone speed, part two (B&A Developers)

- Do not animate box-shadow, width, filters or SVG filters on anything visible during page load: they repaint on the
  main thread every frame. Animate opacity and transform only.
- The hero flag (`#flagWave`) starts with `begin="indefinite"` and is started from script on screens wider than
  900 px after load, paused while off screen. Phones keep it still.
- The first view never animates in; `showView()` adds `html.view-switched`, after which views animate as before.
- Main thread work in the first 8 s on a 4x slower CPU: 10.4 s before, 5.6 s after; idle busy 73% to 4%.

## Conventions that must not regress

**No dashes anywhere in published copy.** No em dash, en dash, figure dash,
horizontal bar, minus sign or the Unicode hyphen variants. This applies to the
site, the backend, the docs, **and the database**.

Two layers keep it that way:

1. `stripDashes()` in `backend/lib/validate.js` runs on every author write path
   (books, essays, media, settings, audiobook chapters), so text pasted from
   Word, Google Docs or an AI tool is cleaned on the way in.
2. The check below, which should be run before any commit.

```bash
# Source files
python -c "
import io,glob
t=0
for f in glob.glob('frontend/*.html')+glob.glob('backend/**/*.js',recursive=True)+glob.glob('**/*.md',recursive=True):
    if 'node_modules' in f: continue
    s=io.open(f,encoding='utf-8').read()
    n=sum(s.count(c) for c in '\u2012\u2013\u2014\u2015\u2212\u2010\u2011')
    if n: print(f,n); t+=n
print('total',t)"
```

Database text is checked by reading the tables through the REST API with the
service role key and scanning every string column for the same characters.

**Icons are versioned, never overwritten.** Replacing an image at the same URL
leaves browsers, the service worker and Android's launcher serving the old file.
Add a new filename (`icon-192-v3.png`), update the page, the manifest and the
service worker shell list, and bump `VERSION` in `sw.js`.

**All motion lives in one layer** near the top of the stylesheet, with shared
easing and duration tokens, and is disabled wholesale under
`prefers-reduced-motion`. Do not scatter transitions through the file.

**Other standing rules**

- Never hardcode a credential in the frontend. Roles are flags on `profiles`,
  checked server side.
- Never log request bodies, headers or tokens into `app_error_logs`.
- Orders are never deleted on account deletion, only detached and redacted.
- The website and the app installed from it keep **every** feature. Play Store
  billing restrictions apply only to a build uploaded to Google.

---

## How to verify the system quickly

Database security, using the real public key. Every line must say blocked:

```bash
# from backend/, with the anon key
# each table must return 401 for both select and insert
```

Application health, as the developer account:

```
GET https://can-we-talk-backend.onrender.com/api/dev/health
GET https://can-we-talk-backend.onrender.com/api/dev/errors
```

`ok: true` and an empty error list is the expected state. `SENTRY_DSN` is the
one check allowed to fail; it is optional.

---

## Notes for whoever works on this next

- Supabase's database host is **IPv6 only** and the project has no IPv4 pooler.
  If your network has no IPv6 route you cannot connect with `psql` or `pg`. Use
  the REST API with the service role key, or the SQL editor in the dashboard.
- The site is edited as one file, `frontend/app.html`. Publishing (`scripts/build-pages.mjs`, run by the Pages workflow) writes a page for every address in its `ADDRESS` list, each with only its own view, and moves the main script, `<script data-main>`, with all the other views into a cached `app-<hash>.js` and the styles, `<style data-site>`, into `site-<hash>.css`. It loads the script and the sign in library (`frontend/vendor/supabase-js-2.118.0.js`, kept on the site) with defer from the head. Keep `data-main` on that script, `data-site` on that style and the `#views-end` mark after the last view.
- Pagination in the reader measures against the real page element, so the
  reader view must be visible before `paginateText` runs.
- `showView` pushes browser history. Without it the Android back gesture closes
  the whole app.
