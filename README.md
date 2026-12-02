# wallet

The anoPod wallet: one Angular 22 app (Angular Material, standalone
components, signals) with a small Express proxy, doing everything the three
test apps did in one flow: create an anoPod, get vouched, give the identity
record, set up, fill the security buckets, make anos accounts, send anos,
chat, trade. The spec is `docs/schemas.md`; the public ledger id is
`docs/public-ledger-id.md`; `docs/build-plan.md` is how it was built.

## Running it on this machine

Everything else first: the masterpod on 3100, the five validators on 3001
to 3005, the five keyholders on 3201 to 3205, the signing server on 3300
(`~/Desktop/Z/signingserver`, `npm start`). Then

```bash
npm install
npm run server      # the proxy on 4300 (server/), no env file needed locally
npm start           # ng serve on 4200; proxy.conf.json sends /api to 4300
```

Open <http://localhost:4200>. The passkey ceremonies happen on that origin,
which is the masterpod's `WEB_ORIGIN` and `RP_ID` (localhost). A business
pod's passkeys are tied to a second name, the masterpod's
`BUSINESS_RP_ID`, which is localhost too on this machine while that line
is not set (spec 14.1, 14.5).

For a production-like check, `npm run build` then `npm run server` serves
the build from 4300 as well.

## The proxy (server/)

The one origin the browser talks to. `GET /api/config` tells the browser
how many validators, keyholders and signing servers there are and the
three lock numbers; `/api/masterpod/<path>`, `/api/anos/<n>/<path>`,
`/api/keyholder/<n>/<path>`, `POST /api/sign/<n>` and
`GET /api/sign/<n>/public-keys` are forwarded with the prefix cut and
bodies streamed. Out to a backend go three of the browser's headers, the
body's type, its length and the Origin, and no other. Back come the
backend's status, its body and the body's length: the proxy writes the
content type itself, JSON or plain text, and sends three headers of its
own with every answer under `/api` (a content security policy that
allows nothing, `nosniff` and `no-store`), so a backend's answer is never
drawn as a page under the wallet's address. A backend that does not
answer is `502 { error: "<who>
unavailable" }`. The connections to the validators stay open between
calls: the proxy closes one that sat unused for 10 seconds and keeps at
most 32 unused ones per validator (`validatorIdleMs` and
`validatorIdleConnections` in `server/config.js`), while the masterpod,
the keyholders and the signing servers get a new connection for every
call. One address outside `/api` is asked of a backend too, since
2026-11-23: `GET /stickers/<set>/<number>`, the picture of a sticker
of the wallet's chat or, since 2026-12-01, of a comment under a post of
a site (the spec's 20.4). The proxy asks the masterpod for it
(`/sticker-picture/<set>/<number>`, a read with no login) and hands it
to the browser as `image/webp`, marked to be kept for a year
(`Cache-Control: public, max-age=31536000, immutable`). An answer that
is no picture, a sticker that is not there among them, goes on marked
`no-store`, and anything else under `/stickers` is a 404 (the spec's
4.16). A second address outside `/api` is asked of the masterpod since
2026-11-30: `GET /site-pictures/<post id>/<number>`, one picture of a
post on a business pod's site. The proxy asks the masterpod for it
(`/site-post-picture/<post id>/<number>`, a read with no login) and
hands it to the browser under its own type, marked to be kept for
thirty days (`Cache-Control: public, max-age=2592000, immutable`). An
answer that is no picture goes on marked `no-store`, and anything else
under `/site-pictures` is a 404, a request that brings a body among
them (the spec's 4.27).
Since 2026-12-01 the same address also brings a picture of a post on a
personal site. The masterpod answers that one encrypted, as
`application/octet-stream`; the proxy hands it on under that type beside
the three picture types, marked to be kept for the same thirty days, and
the page fetches the bytes with its own code and opens them (the spec's
19.3 and 19.5).
One answer under `/api` goes to the browser as a stream and with
a type of its own, since 2026-11-24: the masterpod's answer to
`POST /api/masterpod/ask-joy`, a message to Joy, the wallet's AI. The
proxy hands it on line by line as the masterpod writes it, as
`application/x-ndjson`, with `X-Accel-Buffering: no`, which tells nginx
on the wallet servers not to collect the answer first, so the browser
shows Joy's answer while it is being written (the spec's 4.18).
Everything else is the Angular build (`dist/wallet/browser`),
with `index.html` for the router's deep links. Every answer of the
proxy, the build's files and the answers under `/api` alike, carries
three safety headers: `X-Content-Type-Options: nosniff` (the browser
does not guess a file's type), `X-Frame-Options: DENY` (no other site
can show the wallet inside its own page) and
`Referrer-Policy: no-referrer` (no other site is told which wallet page
a person came from). The page and the build's files also carry the
page's content security policy (the spec's section 2), which lets
scripts run from the proxy's own files only, so the production build
writes no script into the page (`"inlineCritical": false` in
`angular.json`). Variables, each with a local default
(`server/config.js`): `PORT` 4300, `MASTERPOD_URL`,
`VALIDATOR_URLS`, `KEYHOLDER_URLS`, `SIGNING_SERVER_URLS`, `SHARE_THRESHOLD`
3, `DEPOSIT_FLOOR_PERCENT` 80, `DEFAULT_VALIDATOR` 1 (it no longer picks
the validator: the browser picks one per session, at random, and moves to
the next one when it does not answer; the variable stays for tabs loaded
before that change), `DIST_DIR`, `RP_ID` localhost (on the wallet servers
the business edition's unit sets its own, spec 14.1), `EDITION` wallet
(`wallet`, `moderator`, `attestor` or `business`: spec 12.1, 13.1, 14.1),
`GUARDED_LOCK_MINUTES` 1, `VAULT_LOCK_MINUTES` 2, `LOCK_OFFSET_MINUTES` 1
(the validators' lock numbers, answered in `/api/config`).

## Layout

```
server/
  index.js                 boots the proxy on PORT
  app.js                   createApp(config): /api/config, the forwarders, the answer to a message for Joy as a stream, the stickers' pictures under /stickers, the pictures of the posts on business pods' sites under /site-pictures and, since 2026-12-01, the encrypted pictures of the posts on personal sites under the same address (spec 19.5), the build
  config.js                the variables with their local defaults
src/app/
  app.ts, app.html         the shell: toolbar, side navigation by status, the notification poll and its sound; since 2026-11-22 the Update button, the box "You are logged out" and the load of the page after them and after Lock (spec 8.1); since 2026-11-25 the poll's read of the notifications asks the masterpod only for what is new, where it got the newest 100 whole every 5 seconds (spec 4.22)
  app.routes.ts            the routes of spec 8.1; session.guard.ts sends anyone without a session to /
  constants.ts             the PRF salt label, the polling intervals; since 2026-12-01 also a comment's 1,000 characters, the twenty comments of one read, and the 15 seconds that a read of a post's comments may take (spec 20.2)
  amounts.ts               anos <-> millionths
  countries.ts             the ISO 3166-1 alpha-2 codes for the identity form
  escrow-boxes.ts          the five boxes of an escrow trade for the confirmation box: Release, Dispute, the question before a cancel, "Do not cancel this trade" and Cancel; and the Start box, the question before the seller puts the anos in escrow from the marketplace chat's pinned card (spec 8.7, 8.9)
  trade-messages.ts        the three messages the pinned card posts into a marketplace chat, known by their words in every language, so the chat can draw them as grey lines (spec 8.2, 8.7)
  stickers.ts              the stickers of the chat: a sticker message's code, [sticker:<set>/<number>], the address of its picture, the reading of the masterpod's list of sets, the stickers sent lately from this phone, and the suggestions for a typed word; since 2026-12-01 a comment under a post of a site can be a sticker in the same way, and what stands under a post uses this file as a conversation does, without the suggestions (spec 4.16, 8.2, 8.3, 20.4)
  sites.ts                 the sites of business pods: the address of a post's picture, /site-pictures/<post id>/<number>, the sentence for a picture of a post that the masterpod refused, and the masterpod's own words of a refusal (spec 4.27, 16.2, 16.7); since 2026-12-01 also where a site's own page is, siteLink, for a business's site and for a personal site, whose page and whose pictures' component take the address and the words from here too; since the likes and comments (2026-12-01) what stands under a post takes the masterpod's own words of a refusal from here as well (spec 19.1, 19.3, 20.2)
  notifications.ts         the notifications (since 2026-11-30): the five groups of the notification kinds, each group's icon and the words for a row's time, which the Notifications page and Home's list of the newest notifications share (spec 4.22, 18.3)
  i18n/en.ts, th.ts        the words of each language, one section per page (spec 8.8)
  unlock.ts                the unlock flow, shared by the landing page, setup, the finish of a recovery and the walk-through of the locked-out page; at its end a login stores the first key blob, pair one alone, of each anos account that has none yet (spec 4.11)
  passkey-check.ts         the passkey check before the wallet signs with an account's key: the device is asked for the passkey that opened the session. Two functions: askSigningPasskey, for everything a signing server signs but a new account, asks for exactly what was built, and its answer goes to the signing server with the request; checkSessionPasskey, the wallet's own check, is left for the box before a new anos account and a moderator's Sign (spec 8.9)
  components/camera.component.ts   the camera: live preview, Take photo, a file input as the fallback; with `pick` set the file input offers the pictures a phone holds as well as its camera, for a business pod's picture (spec 14.3)
  components/note-form.component.ts   the note form under a history row: the kind, the money and the currency, the memo (spec 8.2)
  components/confirm-dialog.component.ts   the confirmation box before a send, before a new anos account, before the cancel of a locked transfer, before a release, a dispute and a cancel on the escrow trade page and before the start and the release of a trade in the marketplace chat's pinned card (the Start box and the Release box), with the passkey asked before every send and stake, before a new anos account, before the cancel of a locked transfer, in the escrow trade's Release, Dispute and Cancel boxes and in the card's Start box, with `approve`, the caller's own step that the second button runs to build what is signed and ask the passkey for it, and `ready`, what that button waits for under a moving bar (the read of the account's latest transaction id, in the Send box and the Start box), and a red button for the cancel of a locked transfer and for a dispute, and askConfirm and askChoice; since 2026-11-22 also a box with one button (`single`), the shell's "You are logged out"; since 2026-11-24 also three boxes that ask no passkey, before a new chat with Joy, before Delete all on the page of Joy's memory and before the delete of a person's own chat message, the last two with a red button; since 2026-11-29 also the box before a business pod's license payment, on the License page, with the passkey, `approve` and `ready`; since 2026-11-30 also four boxes that ask no passkey, before the delete of a post and before a moderator's take-down on a site's page, and before Uphold and before Dismiss of a report on the moderators' page Business pods, three of the four with a red button; since the anoBox (2026-11-30) also three boxes that ask no passkey, each with a red button: before a post is deleted from the anoBox and before a folder is deleted, on the anoBox page, and before an unfollow, on the anoBox page and on a site's page; since the personal sites (2026-12-01) also four boxes that ask no passkey: before Create your site, on the Sites page, and on a personal site's page before the owner deletes a post, before the owner removes a follower and before a follower's unfollow, the last three with a red button; since the likes and comments (2026-12-01) also two boxes under a post that ask no passkey, each with a red button: before the delete of a comment, and before a moderator's take-down of a comment on a business's site; since paying on a business site (2026-12-01) also two boxes: before a payment on a business's site, on its payment screen, with the passkey, `approve` and `ready`, and before the delete of a pay button, on a business pod's Payments page, which asks no passkey and has a red button (spec 8.9, 15.2, 16.3 to 16.5, 17.3, 17.4, 19.1, 19.3, 20.1, 21.2, 21.4)
  components/escrow-strip.component.ts   the status box of an escrow trade: whether the anos are in escrow, the step of the four, and what to do and not to do, in green, amber or grey (spec 8.7)
  components/case-chat-start.component.ts   the attestor's Start chat button for the person on a case page: Start chat, Open chat, Invite again (spec 8.7, 13.3)
  components/case-chat-list.component.ts   the person's chats with the attestors of a case, on My case and My recovery case: Accept, Decline, Open chat (spec 8.7, 13.3)
  components/find-passkey.component.ts   the walk-through in front of the locked-out stepper, "Find your passkey first": five screens that name where a passkey may be and ask about each, with the start page's Log in on the first (spec 12.3)
  components/room-picture.component.ts   a room's round mark on the chat pages and, since 2026-11-30, in the rows of Home's Chat list: the picture of a public room when it has one, else the grey disc with the icon of the room's kind (spec 8.6, 18.3)
  components/locked-picture.component.ts   one picture of a post on a personal site (since 2026-12-01): it keeps the picture's place, fetches the encrypted bytes by the picture's address when the place comes near the screen, has site-keys.service open them and shows the opened picture; one line of words for bytes that did not come, another for a picture that this wallet cannot open (spec 19.3)
  components/post-feedback.component.ts   the likes and the comments under one post (since 2026-12-01), on a business's site, on a personal site and on the anoBox page: Like, a thumb with the number of likes, and the comments button; and, once the comments are open, the box for a new comment with the chat's stickers button, the comments with the site's replies under them, Show older comments, Reply, Delete, and a moderator's Take down on a business's site; it reads the comments at a tap and never on a timer, each read with a time limit, and on a personal site it encrypts a comment before it sends it and opens the ones it reads (spec 20)
  pages/                   one file per route: landing, create, recover, vouching, identity, setup,
                           wallet, noted-transactions, account, account-home, account-recovery-home, account-recovery, account-protect, account-passkeys, account-ledger-id, account-alerts, chat, joy, joy-memory, marketplace, notifications, seed, log; and for the business pods (spec 14.3) business-create, Create at the business address, business-vouching, a business pod's page of the approval, and business-pods, the moderators' page of the requests and, since 2026-11-30, of the reports about a business (spec 16.5); and for a business pod's license (spec 15.1) license, the License page, where a business pod pays its license; and for the business sites (spec 16) sites, the Sites page, where every anoPod finds the sites of the business pods and the ones it follows, and site, one site: the business, its few lines and its posts with their pictures, Follow, Report business, the boxes of the site's own business, and a moderator's Take down; and for the anoBox (spec 17) anobox, the anoBox page, where the posts of the sites an anoPod follows arrive: the anoBox itself and the pod's own folders as a row of chips, the posts with "New" and "Earlier", and under each post Move to a folder, Back to the anoBox, Delete and Unfollow; and for the personal sites (spec 19) personal-site, one personal site, at /sites/personal/<the personal anoPod's id>: whose it is, its few lines and how many follow, Ask to follow, and for a follower its posts with their pictures and Unfollow, and for its owner who asks to follow, with Approve and Decline, the box of a new post, the box of the few lines, the followers, each with Remove, and Edit and Delete on its posts; since 2026-12-01 the Sites page has three tabs, Businesses, People, where every anoPod finds the personal sites, and Following, and for a personal anoPod the part "Your site" with Create your site; and since the likes and comments (2026-12-01, spec 20) site, personal-site and anobox each draw Like and the comments under a post (components/post-feedback.component.ts), and a moderator's Take down stands on a comment of a business's site too; and for paying on a business site (2026-12-01, spec 21) site-pay, the payment screen of a business's site, at /sites/<the business pod's id>/pay for an amount of the payer's own and at /sites/<the business pod's id>/pay/<a pay button's id> for one of the business's pay buttons: whom the person pays and as whom, what for, how many, the amount and the spending account, Pay with the confirmation box, and where the payment stands until it is complete; and payments, a business pod's Payments page, at /payments: the account that receives, the pay buttons, and the payments with who paid, what for and how much; and site draws a business's pay buttons under its Follow row
  pages/notifications.page.ts   the notifications, with a new look since 2026-11-25: a round icon for a row's group, the sentence whole and the time under it ("5 min ago"), the whole row as the link, six filters (All, Security, Chat, Cases, Vouching, which reads Approval in a business pod's wallet, and, since 2026-11-30, Sites), "Show older" under the list, and everything marked read when the page opens, with no button (spec 4.22, 8.2, 16.6)
  pages/my-recovery-case.page.ts   the person's recovery case, /cases/recovery/:caseId: the status, the video call with its time and its link, the chat with the attestor, the accounts being moved, the timeline (spec 13.3)
  services/
    config.service.ts      GET /api/config once
    language.service.ts    the language on screen: Thai when the browser's first language is Thai,
                           else English; the words, the locale tag, the dates
    session.service.ts     the pod, its keys and ids in RAM, the status, the next-step rule, sign()
    masterpod-api.service.ts, keyholder-api.service.ts, anos-api.service.ts, signing.service.ts
                           one method per route of each backend, through the proxy; since 2026-12-01 three routes of the masterpod have more than one, a method for each form of the request: /list-sites three, /create-site-post and /edit-site-post two each (spec 19.1, 19.3)
    crypto.service.ts      every derivation, blob, builder and signature; public-ledger-id.ts beside it, which also makes a business pod's two ids (docs/public-ledger-id.md section 9)
    passkey.service.ts     the two WebAuthn ceremonies with the PRF extension; the exclude list of an add and of a recovery case's opening; the one-passkey assert of an add and of the passkey check, whose answer goes to the signing server with everything it signs but a new account
    shares.service.ts      the deposit rule of spec section 6: deposit(secret, shareType)
    log.service.ts         the activity log, and the HTTP plumbing every call goes through
    notes.service.ts      the noted transactions: the last list read, the blobs opened on the phone, add, update, remove (spec 8.2)
    settings.service.ts   the wallet settings on the masterpod, one encrypted object: the Protect your passkey answer and the names of the added passkeys (spec 8.2)
    chat.service.ts       what the chat pages share: the room keys, a room's title, from the reader's own side for a listing chat, and the chats about an attestor case: the room, the invites, Start chat, Invite again (spec 8.3); since 2026-11-25 a whole chat list that arrives also takes away the copy the browser keeps of every room that is not in it (room-copies.service.ts); since 2026-11-30 also a room's newest message as one line, which the rows of the Chat page and of Home's list of the chats with unread messages draw, and the first read of the chat list for Home, right after a login (spec 18.3)
    work-badge.service.ts the numbers on the Attesting and Moderation menu entries: the things on each page that this device has not seen yet, read every 15 seconds in that edition, the seen ids kept on the device (spec 8.1, 8.3); and the number on the moderators' entry Business pods, which counts the requests of business pods and, since 2026-11-30, the open reports about a business (spec 14.4, 16.5)
    escrow-actions.service.ts   a release, a cancel or a dispute of an escrow trade, in two steps: approve, which the box's Yes runs, builds the follow-up with pair one and asks the passkey for it, and send has it signed and posts it to /escrow-signature; and the validator's refusal in plain words (spec 8.3)
    sound.service.ts       the wallet's one sound, two short notes, and its switch, kept on the device (spec 8.1, 8.3)
    alerts.service.ts      the security alerts: the pod's list of emails and phones that are told when a transfer starts to wait, and the phone's own part: whether the wallet was opened from the Home Screen, the kind of device, and turnOn, which asks the phone for its permission and switches the worker on (spec 8.2, 8.3)
    room-picture-cache.service.ts   the pictures of public rooms: one read per room and picture for the tab's life (it ends at a load of the page, which a Lock is since 2026-11-22), five at a time; a read that failed is asked again half a minute later at the earliest (spec 8.3)
    room-copies.service.ts   the chat rooms' copies: for every room a person has opened, a copy of the room's thread, whole in the page's memory and, as its newest 200 messages, encrypted in the browser's own database (IndexedDB), so that a way back into a room shows its messages at once and the masterpod is asked only for what is new; the code that opens that database is in this file (spec 8.2, 8.3)
    stickers.service.ts    the stickers' list: every set the masterpod has, asked for once after each login, when a conversation or, since 2026-12-01, the comments under a post are first opened, whichever comes first, and kept until the login ends; no timer (spec 4.16, 8.3, 20.4)
    update.service.ts      the update check and the refresh: whether the wallet's server holds a newer build than this page runs, which shows the Update button, and the load of the page after that button, after Lock and after the box "You are logged out", made only once the server has answered (spec 8.1, 8.3)
    joy.service.ts         Joy, the wallet's AI: the one chat with her, sent to the masterpod with every message and kept encrypted in the browser's own database (IndexedDB) so that a reload does not lose it, and the member's memory file, a blob on the masterpod that only the anoPod encryption key opens (spec 4.18, 8.3); since 2026-11-24 also whether Joy is searching the web, and the web pages she cited for an answer, which are kept with the chat and checked by the wallet when they come and when a kept chat is opened (spec 4.20); since 2026-11-25 also the pictures that Joy has made: the words while one is made, the check of a picture's line, each picture kept as an encrypted entry of its own in the same database, Download, and the note that goes back to Joy in the place of a picture (spec 4.21); since 2026-11-26 also the one picture that a member sends Joy with a message: the picked picture redrawn as a JPEG of at most 1,568 pixels a side, sent on that one message and on no later one, kept as an encrypted entry of its own in the same database, and the note that goes to Joy in its place with every later message (spec 4.23)
    license.service.ts     a business pod's license: the masterpod's last answer of /check-business-license, which the License page shows, and the wait for a license payment that is on its way, which goes on while the person is on another page of the wallet (spec 15.1, 15.3)
    site-payments.service.ts   the wait for a payment on a business's site (since 2026-12-01): once the payment screen has told the masterpod and sent the transfer, it looks at the paying account two seconds later and then at every fifth second of the wait, asks the masterpod whether the payment is complete once the account's history lists the transfer, or after a minute of looks that find the transfer in neither of the account's lists, and keeps the end of the wait, and the sentence of a send that came to nothing, until a payment screen has drawn them; it goes on while the person is on another page of the wallet, waits for one payment at a time, and keeps nothing beyond the session (spec 21.3)
    site-keys.service.ts   the keys of personal sites (since 2026-12-01): the one place that holds a site's opened secret, in the page's memory alone, for the pod that is logged in, zeroed when the session ends; it opens a wrapped copy with the tab's chat keys, hands back the posts of a list with their texts opened, as copies, opens a picture, seals a text, makes the keys of a new site and wraps the secret for a pod that the owner approves (spec 19.2)
public/                    plain files that the build copies beside index.html as they are
  manifest.webmanifest     says the wallet is an app once it is added to a phone's Home Screen: the name anoPod, no address bar (spec 2)
  icon-192.png, icon-512.png   the manifest's two pictures of the logo, 192 and 512 pixels a side
  apple-touch-icon.png     the logo an iPhone puts on its Home Screen, 180 pixels a side
  alerts-worker.js         the notification worker: the browser starts it when the masterpod sends this phone a security alert; it shows the alert and opens the wallet at a tap; it keeps no copy of the wallet (spec 8.3)
docs/                      schemas.md (the spec, build notes in section 11), public-ledger-id.md, build-plan.md
proxy.conf.json            ng serve forwards /api, since 2026-11-23 /stickers, and since 2026-11-30 /site-pictures, to the proxy
```

The app speaks English and Thai (spec 8.8). The language follows the
browser's first language, English unless it is Thai, and the landing
card offers Switch to English for the tab while the app is in Thai;
nothing is stored. Since 2026-11-22 a refresh (Lock, the Update button,
the box "You are logged out") loads the page again, and the wallet then
follows the browser again.

Everything secret lives in RAM and dies with the tab: no key, no blob
and no session is written to browser storage. A new tab unlocks again.
What the wallet does keep in the browser's own storage (`localStorage`)
is five small things that are no secret, each under a name that begins
with `anopod-wallet.`: how far this device has read each chat
(`chat-seen.<anopodId>`), which things on the Attesting and Moderation
pages this device has seen (`work-seen.<anopodId>`), the country and
the currency picked last in the marketplace (`marketplace-filters`),
the sound's switch (`sound`) and, since 2026-11-23, the stickers sent
lately from this phone (`stickers-sent`). Where the browser refuses its
storage, the wallet works without them. On a phone where the security
alerts were turned on, the browser also keeps the notification worker
(`public/alerts-worker.js`) and that phone's delivery address. Since
2026-11-24 the first sentence of this paragraph has one exception: one
blob is written to browser storage, the chat with Joy that is under
way. It is encrypted with the anoPod encryption key and kept in the
browser's own database (IndexedDB, the database `anopod-wallet`), under
the anoPod's id, so that a reload of the page does not lose it. No key
is kept with it, so nothing opens it without the passkey (the spec's
4.18). Since 2026-11-25 there is a second exception: for each chat room
a person has opened, the room's newest 200 messages are written to
browser storage too, one blob for each room, encrypted with the anoPod
encryption key, in a database of the rooms' own (IndexedDB, the
database `anopod-wallet-chat`, under the anoPod's id and the room's
id). A room then shows its messages at once after a reload, and the
masterpod is asked only for what is new. No key is kept with these
blobs either. A room's blob is deleted when the person is no longer in
the room, and it stays after Lock (the spec's 8.2, Chat, and 8.3).
Since 2026-11-25 there is a third: each picture that Joy had made for
the chat that is under way is written to browser storage as a blob of
its own, encrypted with the anoPod encryption key, in a second place of
the database `anopod-wallet` (`joy-pictures`, under the anoPod's id and
an id that the wallet makes up). The chat's own blob holds only that id
and the description that Joy wrote. No key is kept with these blobs
either. New chat deletes a chat's pictures with the chat, and they stay
after Lock (the spec's 4.21). Since 2026-11-26 a picture that the
member sent Joy in that chat is kept the same way, in the same place of
the same database, and the member's message in the chat's own blob
holds only the picture's id. The picture itself went to the masterpod
once, with the message it came with (the spec's 4.23).

## The wallet servers

On the testnet the wallet runs on two Hetzner servers, wallet1 and
wallet2, behind the balancer wallet-lb1, which passes TCP with the PROXY
protocol. The plan is `forclaude/wallet-deploy-plan-1.md` beside the
repos; the operator runs it paste by paste, and nothing runs against the
servers from a chat. On each server:

- The code is the clone of this repository at `/opt/wallet/web_app`,
  owned by the system user `wallet`, home `/opt/wallet`. The Angular build
  is made there with `npx ng build`; `dist/` stays out of git.
- Four units from `deploy/`: `wallet.service` (EDITION wallet, port
  4300), `wallet-attestor.service` (attestor, 4301),
  `wallet-moderator.service` (moderator, 4302) and
  `wallet-business.service` (business, 4303). Each runs
  `node --env-file=network/wallet.env server/index.js` as `wallet`.
- The environment is the committed `network/wallet.env`: the masterpod,
  the validators and the keyholders in registry order, the signing
  servers, the threshold, the default validator, RP_ID and the three lock
  numbers, equal to the validators'. Nothing in it is secret and both
  servers hold it byte for byte; EDITION and PORT come from the unit. The
  business unit sets RP_ID too, `business.wallet.anocloud.com`: a
  business pod's passkeys are tied to that address's own name, and a
  variable of the unit wins over the same line of the file (spec 14.1).
  No `.env` exists on the servers.
- nginx ends TLS for https://wallet.anocloud.com,
  https://attestor.wallet.anocloud.com,
  https://moderator.wallet.anocloud.com and
  https://business.wallet.anocloud.com with the site
  `deploy/nginx/wallet.conf`, each name to its edition's port on
  loopback. The certificate is the operator's, at
  `/etc/wallet/tls/fullchain.pem` and `/etc/wallet/tls/key.pem`, with a
  renewal hook that ends in `systemctl reload nginx`. The site adds
  `Strict-Transport-Security: max-age=31536000` to every answer under
  the four names: a browser that has seen it uses https only for that
  name for a year, and shows an error with no way past it if the
  certificate ever runs out.
- The site sends the build's script and style files gzip-compressed to a
  browser that asks for it, so the 2.1 MB script travels as about 0.5 MB.
  HTML is compressed already, by nginx's own default. The answers under
  `/api` are not compressed.
- The closed page, `deploy/nginx/closed.html`: nginx shows it in place of
  the wallet, on all four names, while the file `/etc/wallet/closed`
  exists, and whenever the wallet proxy does not answer. The four units
  keep running behind it and the balancer's `/api/health` check is let
  through, so both servers stay in the rotation. Closing the wallet is
  `touch /etc/wallet/closed` as root on each server, opening it is
  `rm /etc/wallet/closed`; neither needs a restart or a reload. The page
  asks every two minutes whether the wallet is open, every 15 seconds
  once the launch hour has passed, and loads the wallet as soon as it
  answers, so a phone left on it shows the wallet once it opens. In its
  last five minutes before the launch hour the page plays a show, by
  `forclaude/launch-show-plan-1.md` beside the repos. Its pictures and
  its music are the one thing nginx serves while the wallet is closed,
  from `/var/www/wallet/launch` under `/launch/` on all four names.
  The folder is copied onto each server by hand, is removed after the
  launch, and is in no repository.
- `scripts/install-system-files.sh`, run as root from the repo root, puts
  the deploy files in place (the TLS folder, the nginx site, the closed
  page, the four units) and restarts the four units. It runs twice at setup: before the
  certificate exists it skips the site, after it installs the site; and
  again after any pull that touched `deploy/` or `server/` (its restart of
  the units is what starts a changed `server/app.js`).

Updating, wallet1 first, then wallet2 minutes later (the plan, section
10): the pull as `wallet`, `npm ci` when the pull names
`package-lock.json`, the build after every pull, then the install script,
which restarts the four units.

    sudo -iu wallet git -C /opt/wallet/web_app pull --ff-only
    sudo -iu wallet bash -c 'cd /opt/wallet/web_app && npm ci'
    sudo -iu wallet bash -c 'cd /opt/wallet/web_app && npx ng build'
    sh /opt/wallet/web_app/scripts/install-system-files.sh

A change to `network/wallet.env` alone, a new validator or another
threshold, is the pull and then
`systemctl restart wallet wallet-attestor wallet-moderator wallet-business`.
