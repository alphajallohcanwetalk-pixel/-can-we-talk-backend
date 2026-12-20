# Release checklist

Status 21 December 2026: ticked items were checked again (code, live site and the signed
bundle); unticked ones need a person, a phone or the Play Console account.
Status 11 October 2026: everything up to "Play Console" is done. Option A
(printed books only in the Play app) is built in. The signed bundle, store
graphics and a step by step guide are in `Desktop/can-we-talk-android/`
(`PLAY-STORE-SUBMISSION.md`), outside this repository on purpose.

Work top to bottom. Anything marked BLOCKER will fail review or break the app.

## Before building

- [x] **BLOCKER** Decide on the Play Billing approach (`00-READ-THIS-FIRST.md`)
- [x] **BLOCKER** If Option A, hide digital purchases in the app build (`05-policy-compliance.md`)
- [ ] **BLOCKER** Have the privacy policy reviewed by a lawyer
- [ ] Add comment reporting and moderation (`05-policy-compliance.md`, item 7). Reporting is built (`POST /api/comments/:id/report`); moderation not rechecked
- [ ] Replace or remove the placeholder endorsements on the book pages
- [ ] Choose the final app icon (`07-app-icon.md`)
- [x] Confirm `https://canwetalkvoice.com/privacy.html` loads
- [x] Confirm `https://canwetalkvoice.com/account-deletion.html` loads

## Build

- [ ] Create the signing key and **back it up off the build machine**
- [x] `bubblewrap init` then `bubblewrap build`
- [x] Put the real SHA256 fingerprint in `frontend/.well-known/assetlinks.json`
- [x] Push, then confirm `https://canwetalkvoice.com/.well-known/assetlinks.json` serves
- [ ] Install the APK on a real phone

- [ ] After the first Play upload: add the Play **App signing key** SHA-256 (Play Console, App integrity) to `frontend/.well-known/assetlinks.json` next to the upload key. Without it the Play version shows an address bar.

## Test on the device

- [ ] No browser address bar anywhere
- [ ] System back gesture moves back a screen rather than closing the app
- [ ] Sign in, sign out, password reset
- [ ] Buy a printed book end to end
- [ ] Reader opens and pages turn
- [ ] Aeroplane mode: previously opened pages still load
- [ ] Account deletion works

## Play Console

- [ ] App created with the final application ID
- [ ] Store listing filled (`02-store-listing.md`)
- [ ] Icon, feature graphic, and at least 2 phone screenshots uploaded
- [ ] Data safety completed (`03-data-safety.md`)
- [ ] Content rating completed (`04-content-rating.md`)
- [ ] Data deletion URL set
- [ ] Privacy policy URL set
- [ ] Countries selected, and you can actually post books to them
- [ ] Internal testing track first, with real testers, before production

## After launch

- [ ] Watch the Play Console crash and ANR reports for the first week
- [ ] Site changes deploy to the app automatically, no rebuild needed
- [ ] Rebuild only for icon, name, permission or target SDK changes, and bump
      `appVersion` each time
