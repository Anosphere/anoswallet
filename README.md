# wallet

The anoPod wallet: one Angular 22 app (Angular Material, standalone components, signals) with a small Express proxy in front of it. In it a person creates an anoPod, gets vouched, gives the birth record, sets up, fills the two security buckets, makes anos accounts, sends anos, chats, trades, follows sites, pays on them, saves photos and videos as keepers, shares them with circles of people, has small apps of their own made, the anoTools, uses some of them together with other members, the anoCloudTools, has videos edited in anoCut, and talks to Joy. The same app runs in five editions, each at an address of its own: wallet, moderator, attestor, business and analytics. The analytics edition is one page and no other page of the wallet: the analytics page, which shows numbers about the wallet's use to the anoPods that the masterpod's settings name.

The browser talks to one address only, the proxy's. The proxy passes each call on to the masterpod, a validator, a keyholder or a signing server. Everything secret lives in the page's memory and dies with the tab; the part "What the browser keeps" names what is written down, and how.

How the public ledger id is made from a birth record is told in `docs/public-ledger-id.md`, which is kept up with the code.

## Running it on this machine

Everything else first: the masterpod on 3100, the five validators on 3001 to 3005, the five keyholders on 3201 to 3205, the signing server on 3300. Then

```bash
npm install
npm run server      # the proxy on 4300 (server/), no env file needed locally
npm start           # ng serve on 4200; proxy.conf.json sends /api, /stickers, /site-pictures, /video-play and /anocut-play to 4300
```

Open <http://localhost:4200>. The passkey ceremonies happen on that origin, which is the masterpod's `WEB_ORIGIN` and `RP_ID` (localhost). A business pod's passkeys are tied to a second name, the masterpod's `BUSINESS_RP_ID`, which is localhost too on this machine while that line is not set.

For a production-like check, `npm run build` then `npm run server` serves the build from 4300 as well.

The files of the tools of the anoStore come from a second start of the same proxy, in its edition `anostore`: `EDITION=anostore PORT=4305 npm run server`. A tool is then at `http://<the folder's name>.anostore.localhost:4305/`, which is the default of `ANOSTORE_URL`; a browser takes a name that ends in `.localhost` for this machine. That start sends `anostore.js` from the build, so `npm run build` comes first. Without it the wallet shows no tool of the anoStore and no tool's picture.

## The proxy

`server/` is the one origin the browser talks to: `index.js` starts it, `app.js` builds it, and `config.js` reads its settings. Why each header is set, and each limit, is in the comments of `server/app.js`.

A call under `/api` is forwarded with its prefix cut and its body streamed: the proxy reads no body, so a large bucket request passes untouched. Out to a backend go three of the browser's headers, the body's type, its length and the Origin, and no other. Back come the backend's status, its body and the body's length: the proxy writes the content type itself, JSON or plain text, and sends three headers of its own with every answer under `/api` (a content security policy that allows nothing, `nosniff` and `no-store`), so a backend's answer is never drawn as a page under the wallet's address. An answer that is no JSON goes on as plain text with its bytes untouched: the encrypted photo of a chat, which the masterpod answers to `/get-chat-photo`, reaches the wallet's code so. A backend has 120 seconds to answer (`proxyTimeoutMs` in `server/config.js`); one that does not answer is `502 { error: "<who> unavailable" }` and a line in the log, and nothing else is logged. The connections to the validators stay open between calls: the proxy closes one that sat unused for 10 seconds and keeps at most 32 unused ones per validator (`validatorIdleMs` and `validatorIdleConnections`), while the masterpod, the keyholders and the signing servers get a new connection for every call. In its edition `anostore` the proxy keeps its connections to the masterpod open too (below).

Three answers under `/api` go to the browser as a stream and with a type of their own: the masterpod's answer to `POST /api/masterpod/ask-joy`, a message to Joy, the wallet's AI; its answer to `POST /api/masterpod/press-anotool-button` when the pressed button of an anoTool asks an AI model or has an AI model write a layout for the tool's documents; and its answer to `POST /api/masterpod/ask-tool-maker`, a message of a member in the tool maker, where Joy makes an anoTool. The proxy hands such an answer on line by line as the masterpod writes it, as `application/x-ndjson`, with `X-Accel-Buffering: no`, which tells nginx on the wallet servers not to collect the answer first, so the browser shows the answer while it is being written. Every other answer on those three paths, a refusal and the answer to a press that asks no model and makes no layout among them, goes on as JSON or plain text, as every answer under `/api` does.

Two addresses outside `/api` are asked of the masterpod too. Each is a read with no login, and none of the browser's headers goes with the ask. `GET /stickers/<set>/<number>` is the picture of a sticker, which a person sends in a chat or as a comment under a post of a site: the proxy asks the masterpod for `/sticker-picture/<set>/<number>` and hands the picture to the browser as `image/webp`, marked to be kept for a year (`Cache-Control: public, max-age=31536000, immutable`). `GET /site-pictures/<post id>/<number>` is one picture of a post on a site: the proxy asks the masterpod for `/site-post-picture/<post id>/<number>` and hands the picture on under its own type, marked to be kept for thirty days (`Cache-Control: public, max-age=2592000, immutable`). A picture of a post on a personal site comes encrypted, as `application/octet-stream`: the proxy hands it on under that type beside the three picture types, marked to be kept for the same thirty days, and the page fetches the bytes with its own code and opens them. Under both addresses an answer that is no picture goes on marked `no-store`, and anything else is a 404: an address of another form, another method and, under `/site-pictures`, a request that brings a body.

A third address outside `/api` is a play of a video. `GET /video-play/<a play's id>` is what the browser's own player asks while a member watches a video keeper, their own or one that another member shares with them, a post's video or a video in a chat, with a `Range` header and no signature: the play's id, 64 hex characters that the masterpod made when the wallet started the play, is what lets a request in. The proxy asks the masterpod for `/video-play` with the id in the header `X-Video-Play`, so that the id stands in no request log on the way, and with the `Range` header, and hands the masterpod's `206` on as `video/mp4` with its range and its length, each piece as it arrives (`X-Accel-Buffering: no`). When the masterpod hands no range out, because the play is not there, its time is over or a server did not answer, the proxy answers with the status and no body ten seconds later: Safari's player asks such an address again at once, about 280 times a second, and tells its page nothing. Nothing under `/video-play` is kept by a browser, and nginx writes no line of its access log for it (`deploy/nginx/wallet.conf`).

A fourth address outside `/api` is a play of the video that anoCut, the wallet's video editor, made for a member. `GET /anocut-play/<a play's id>` goes the way of `/video-play`: the proxy asks the masterpod for `/anocut-play` with the id in the header `X-Anocut-Play` and with the `Range` header, hands the masterpod's `206` on as `video/mp4`, each piece as it arrives, and answers with the status and no body ten seconds later when the masterpod hands no range out. The browser's own player asks it while the member watches the video, and the wallet's own code asks it, range after range, when the member downloads the video. Nothing under `/anocut-play` is kept by a browser, and nginx writes no line of its access log for it.

One address the proxy answers itself, in front of the build's files: `GET /anotool-frame.html`, the file that the frame of an anoTool loads. It is the build's file of that name with the build's `anotool-kit.js` put into it, the wallet's own code that makes a tool's page work, so that a browser fetches one file and keeps it (`Cache-Control: no-cache`, with a mark worked out from the file's bytes). It comes with a content security policy of its own, which makes the page in the frame belong to no address (`sandbox allow-scripts`), names the kit by the hash of its text, lets a tool's one script run from a `blob:` address, and names no address for a request, a picture, a form, a further frame or a worker. A build without the two files is a 404. A kit that could not stand inside the file as it is, is a 404 too, and one line in the log.

The files under `/anotool-libraries/` are the build's own: the ready-made libraries that an anoTool's script can use ("Where things are" says which). The proxy hands each out with `Cache-Control: public, max-age=31536000, immutable`, so a browser fetches a library once and keeps it for a year without asking: a file never changes under its name, which holds the library's version. `LICENSES.txt`, the licences of the libraries, lies in the same folder and is handed out with `no-store`, because its name holds no version. A wallet page fetches the libraries that a tool names and hands their texts into the tool's frame, so the frame itself asks for nothing. Anything else under that address is a 404 that a browser does not keep, and never the wallet's page.

The files of the tools of the anoStore are not served under an address of the wallet. Such a tool is one folder of files that an approved maker made, which the masterpod holds in its database; a member adds it in the wallet, and its maker can update it. Each tool has a host name of its own, its folder's name in front of the anoStore's own domain name (`ANOSTORE_URL`), and with it an origin of its own, which is never the wallet's. The proxy serves those names when it is started with `EDITION=anostore`, and then it serves nothing else: no page of the wallet and nothing under `/api`. It reads the folder's name from the request's `Host` header, which it checks itself against `ANOSTORE_URL`, and asks the masterpod for `/anostore-file/<the folder's name>/<path>`, a read with no login, with three of the browser's headers and no other: `Range`, `If-None-Match` and `If-Range`. It hands the bytes on as they arrive, under the type that it writes itself by the file's ending (`ANOSTORE_TYPES` in `server/app.js`, and `application/octet-stream` for any other ending), with the length and the range as the masterpod said them. A file goes out with `Cache-Control: no-cache` and with its `ETag`, which is the SHA-256 of its bytes as the masterpod says it: a browser keeps the file and asks at each use whether it has changed, and for a file that has not the answer is `304` with no body. A tool's file is no page of the wallet. It goes out without `X-Frame-Options`, with `Access-Control-Allow-Origin: *`, and with a content security policy whose one rule is `sandbox`, with the values of the iframe in which a wallet page shows an added tool, `allow-same-origin` among them. So the page of a tool has the origin of its own URL, also when somebody opens a file's URL in a tab of its own, and it may load, run and reach anything of its own; the browser's same-origin policy keeps it away from the wallet's page and from what the browser keeps for the wallet. For the path `anostore.js` the proxy sends the build's own file of that name, the same for every tool, whatever file of that name the folder holds, marked `no-cache`, with an `ETag` that it works out from the file's bytes: it changes with a build of the wallet. A file that the masterpod does not have is a 404, a range that the file has not is a 416, and anything else is a 404 with no body that a browser does not keep: a host name that is no tool's, a path of another form, another method, a request that brings a body. An answer that is no file goes out without `Access-Control-Allow-Origin`. In this edition the connections to the masterpod stay open, because a tool's page asks for each of its files at every opening: the proxy keeps at most 32 and closes one that sat unused for 10 seconds (`STORE_CONNECTIONS` and `STORE_IDLE_MS` in `server/app.js`). Started as an edition of the app, the proxy answers every address under `/anostore` with a 404, so that no file of a tool can have the wallet's origin.

Everything else is the Angular build (`dist/wallet/browser`), with `index.html` for the router's deep links. In the analytics edition every address that would hand out that page leads to `/analytics`, the edition's one page. Every answer of the proxy, the build's files and the answers under `/api` alike, carries three safety headers: `X-Content-Type-Options: nosniff` (the browser does not guess a file's type), `X-Frame-Options: DENY` (no other site can show the wallet inside its own page) and `Referrer-Policy: no-referrer` (no other site is told which wallet page a person came from). Two kinds of answer go out without `X-Frame-Options`: the file of an anoTool's frame, which the wallet's own page shows in a frame and no other site can, and a file of a tool of the anoStore, which the proxy serves in its edition `anostore` alone and which any page can show in a frame. The page and the build's files also carry the page's content security policy, which lets scripts run from the proxy's own files only, so the production build writes no script into the page (`"inlineCritical": false` in `angular.json`); for frames it names the proxy's own address and the URL of the tools of the anoStore (`ANOSTORE_URL`), so a frame in a wallet page can show a file of the proxy's own address or a page of a tool of the anoStore, and nothing else; for pictures it names that URL too, for a tool's `icon.png`. For the requests of the wallet's own code the policy names the proxy's own address and, when `LIVEKIT_URL` is set, one more: the media server's, which a page reaches directly during a video call and during a live stream of a site. It stands there twice, once as it is set, for the connection that stays open meanwhile, and once with `https` in the place of `wss`, for the plain requests that the library of the two sends there when that connection fails.

### Routes

One row for each route: its path, who may call it, one sentence. A row with no method takes every method. The proxy checks no caller: the backend behind a forward checks who is asking, by the signature that the wallet's code made. `<n>` is a backend's number in its list, from 1: a number that the list does not have is a 404, and so is any other path under `/api`.

| Route | Who may call it | What it does |
| --- | --- | --- |
| `GET /api/config` | anybody | Tells the browser how many validators, keyholders and signing servers there are, the edition, the passkeys' name, some numbers, and the anoStore's URL. |
| `GET /api/health` | anybody | Answers that the proxy runs: the balancer's check. It asks no backend. |
| `/api/masterpod/<path>` | anybody | Forwards the call to the masterpod as `/<path>`; a message for Joy, a message in the tool maker and some presses of a tool's button are answered as a stream. |
| `/api/anos/<n>/<path>` | anybody | Forwards the call to validator `<n>` as `/<path>`, on a connection that is kept open. |
| `/api/keyholder/<n>/<path>` | anybody | Forwards the call to keyholder `<n>` as `/<path>`. |
| `GET /api/sign/<n>/public-keys` | anybody | Forwards to signing server `<n>` as `GET /public-keys`: the public keys of a wallet pair for a new account. |
| `POST /api/sign/<n>` | anybody | Forwards to signing server `<n>` as `POST /sign`: the wallet pair's two signatures on what the browser signed. |
| `GET /stickers/<set>/<number>` | anybody | One sticker's picture, asked of the masterpod and handed on for the browser to keep for a year. |
| `GET /site-pictures/<post id>/<number>` | anybody | One picture of a post on a site, asked of the masterpod and handed on to be kept for thirty days; a personal site's is encrypted. |
| `GET /video-play/<play id>` | whoever names a play that is under way | A range of the video of that play, asked of the masterpod and handed on as it comes; nothing of it is kept. |
| `GET /anocut-play/<play id>` | whoever names a play that is under way | A range of the video that anoCut made, asked of the masterpod and handed on as it comes; nothing of it is kept. |
| `GET /anotool-frame.html` | anybody | The file that an anoTool's frame loads: the build's file with the wallet's kit in it, under a policy of its own. It asks no backend. |
| `GET /anotool-libraries/<file>` | anybody | A library that an anoTool's script can use, kept by the browser for a year, or `LICENSES.txt`, their licences: files of the build. It asks no backend. |
| `GET /<path>` | anybody, in the edition `anostore` | A file of the tool of the anoStore that the request's host name names, asked of the masterpod; `anostore.js` is the build's own file. |

### Settings

`server/config.js` reads every setting once at the start. Each has a default for this machine, so no env file is needed here. These stop the start: a number that is no positive whole number, a percent above 100, an `EDITION` that is not one of its six values, an `ANOSTORE_URL` that is not in its form, an empty `RP_ID`, a `DEFAULT_VALIDATOR` above the number of validators, and a list with no signing server. An address is not checked. On the wallet servers the settings come from `network/wallet.env` and from the units (the part "The wallet servers").

| Setting | Default | What it sets |
| --- | --- | --- |
| `PORT` | `4300` | The port that the proxy listens on. |
| `EDITION` | `wallet` | Which edition of the app this proxy serves: `wallet`, `moderator`, `attestor`, `business` or `analytics`; or `anostore`: the files of the anoStore's tools alone. |
| `ANOSTORE_URL` | `http://*.anostore.localhost:4305` | The URL of a tool of the anoStore, with a star for the folder's name: where a page finds a tool, and what the edition `anostore` serves. |
| `RP_ID` | `localhost` | The name that the browser makes and uses passkeys under: the masterpod's `RP_ID`, and in the business edition its `BUSINESS_RP_ID`. |
| `MASTERPOD_URL` | `http://localhost:3100` | Where the masterpod is. |
| `LIVEKIT_URL` | none: no media server | The media server's address, as the masterpod has it: the one address beyond the proxy's own that a wallet page may connect to, for a call or a live stream. |
| `VALIDATOR_URLS` | `http://localhost:3001` to `3005` | The validators, with commas between, in the validators' order; the browser is told only how many. |
| `KEYHOLDER_URLS` | `http://localhost:3201` to `3205` | The keyholders, with commas between, in the keyholders' order; the browser is told only how many. |
| `SIGNING_SERVER_URLS` | `http://localhost:3300` | The signing servers, with commas between; at least one. |
| `SHARE_THRESHOLD` | `3` | How many shares rebuild a secret that the wallet deposits with the keyholders. |
| `DEPOSIT_FLOOR_PERCENT` | `80` | The percent of the keyholders that must store a share for a deposit to go through; the browser rounds up and never goes below `SHARE_THRESHOLD`. |
| `DEFAULT_VALIDATOR` | `1` | Answered in `/api/config` and read by no code of the wallet: the browser picks a validator for each session by chance. Not above the number of validators. |
| `GUARDED_LOCK_MINUTES` | `1` | The time lock on a guarded account's transfer, in minutes: the validators' number, which the browser dates a transfer by. |
| `VAULT_LOCK_MINUTES` | `2` | The time lock on a vault account's transfer, in minutes: the validators' number. |
| `LOCK_OFFSET_MINUTES` | `1` | The validators' offset, in minutes, which the browser adds to a lock when it dates a transfer. |
| `SPENDING_REMINDER_ANOS` | `5000` | The limit of the spending account reminder, in whole anos: at a login the wallet tells a person when their spending accounts hold more than this. |
| `DIST_DIR` | `dist/wallet/browser` | The folder of the Angular build that the proxy serves. |

## Pages

One row for each address of `src/app/app.routes.ts`, in that file's order: the address, who sees it, one sentence. What a page shows, reads and sends is told in the comment at the top of its file in `src/app/pages/`. An address that is not in the list leads to `/`, and in the analytics edition to `/analytics`.

Who sees a page:

- everybody: no login is needed.
- a pod with a session: an anoPod that is logged in in this tab. Anybody else is sent to `/`. Which of these pages the menu offers follows the pod's status: vouched or not, setup finished or not, a seed, a business pod.
- a business pod: a session of a business pod. For a personal anoPod the address is no page.
- the site's owner: a session of the pod whose site the address names. Anybody else with a session is led on to that site's own page.
- a moderator, an attestor: a session in the moderator edition or in the attestor edition. Whether the pod is a moderator or an attestor is the masterpod's call, and the page says so when it is not.
- a recovery session: a person who opened or continued a recovery case in this tab. Anybody else is sent to `/recover`.
- everybody, in the analytics edition: the address is a page in that edition alone, where it is the only page. In the four other editions it is no page.

| Address | Who sees it | What it is |
| --- | --- | --- |
| `/` | everybody | The first page: Log in with a passkey, Create account and Recover account. Under them, the links to the Terms of Service and the Privacy Policy on the public site. |
| `/recover` | everybody | Two cards: "I'm locked out" starts a recovery, and "Continue a recovery" logs in to a recovery case with the passkey made for it. |
| `/recover/open` | everybody | The locked-out walk: find your passkey first, then the birth record, a contact email and phone, a new passkey, and the case is opened. |
| `/recover/case` | a recovery session | The person's recovery: the case's status and timeline and, once enough shares are in, the finish that gets them back in and moves their money. |
| `/create` | everybody | Create an anoPod: the names, a username, a selfie, two ticks and a passkey. In the business edition: the business's facts, a username, a picture, two ticks and a passkey. |
| `/vouching` | a pod with a session | Until vouched: find a seed and ask for a vouch. A business pod asks the moderators here and sees where its request stands. |
| `/identity` | a pod with a session | The birth record: nine answers that make the public ledger id and the lookup id on the device; the answers are sent nowhere. |
| `/setup` | a pod with a session | Setup: deposits the backup code with the keyholders and stores the pod's keys and blobs on the masterpod. |
| `/account` | a pod with a session | The Account list: Account recovery, Passkeys, Public ledger id, the sound's switch, Security alerts, Reminders and the pod's level of anoScore. |
| `/account/recovery` | a pod with a session | The way back to the recovery walkthrough: Recovery selfie and Recovery details, each with how many are on file. |
| `/account/recovery/selfie` | a pod with a session | The account recovery walkthrough, opened at the selfie, which goes to security bucket one. |
| `/account/recovery/details` | a pod with a session | The same walkthrough, opened at the ID: the ID, an email, a phone, a contact and more, which go to security bucket two. |
| `/account/protect` | a pod with a session | Protect your passkey, for someone on an Android phone who skipped it at setup. |
| `/account/passkeys` | a pod with a session | The pod's passkeys by name, and the three taps that add one. |
| `/account/ledger-id` | a pod with a session | The person types the birth record again and sees whether it gives their pod's public ledger id; nothing is sent. |
| `/account/alerts` | a pod with a session | Security alerts: the emails and phones told when a transfer starts to wait, a recovery starts or this list changes; the phones also when an event begins. |
| `/account/reminders` | a pod with a session | Reminders: a tick box for each thing the wallet reminds a person of; for now the spending account reminder. |
| `/security/bucket-one` | a pod with a session | An old address: it forwards to the walkthrough at the selfie. |
| `/security/bucket-two` | a pod with a session | An old address: it forwards to the walkthrough at the ID. |
| `/home` | a pod with a session | Home, where a login lands once setup is complete: things to do, three short lists of what is new, the tiles and, at a login, the spending account reminder's box. |
| `/wallet` | a pod with a session | The Wallet: the balance card, the anos accounts as cards, and Open a new account, with a line on each account type. |
| `/anopod` | a pod with a session | The anoPod page, for a personal anoPod: three icons, Keepers, anoTools and anoShare, each of which opens a page of its own. |
| `/anopod/keepers-home` | a pod with a session | The keepers' page: what a keeper is, a photo or a video that a person keeps for a long time, with the buttons Upload keepers and Your keepers. |
| `/anopod/upload` | a pod with a session | Upload keepers: a person picks photos, or one video and its thumbnail's moment, adds tags and saves them; the page shows the upload until its end. |
| `/anopod/keepers` | a pod with a session | Your keepers: the pod's keepers as small pictures, 30 at a time, the newest first, and the search by a sentence. |
| `/anopod/keepers/:keeperId` | a pod with a session | One keeper: the photo at 720 pixels, its day, its tags, Download and Share; a video keeper plays in the browser's own player. |
| `/anopod/share` | a pod with a session | anoShare: the members who share keepers with this person, their invitations, and the person's own anoCircles, the lists of people they share with. |
| `/anopod/share/circles/:circleId` | a pod with a session | One anoCircle of the person's own: who is in it and who is invited; its owner adds and removes people, and renames or deletes it. |
| `/anopod/share/people/:anopodId` | a pod with a session | What one member shares with this person: the shared keepers as small pictures, the one shared last first, 30 at a time. |
| `/anopod/share/keepers/:sharedId` | a pod with a session | One shared keeper: the photo at 720 pixels or the video's player, who shares it, its likes and comments, and Download for a photo. |
| `/anopod/tools` | a pod with a session | anoTools: the pod's small apps and the anoCloudTools that it is in, as icons, the invitations to some, a round "+" for a new one, and the anoStore's icon. |
| `/anopod/tools/new` | a pod with a session | The tool maker for a new anoTool: a chat in which Joy makes it. The member tries it on the whole screen (`?try=1`) and keeps it or throws it away. |
| `/anopod/tools/new/anocloudtool` | a pod with a session | The same tool maker for a new anoCloudTool, an anoTool that its owner uses together with the members whom they invite. |
| `/anopod/tools/maker` | a pod with a session | No page of its own: it leads on to the tool maker for what the pod's last message there was about. A notification leads to it. |
| `/anopod/tools/:toolId` | a pod with a session | One tool on the whole screen: an anoTool in its frame, or a tool added from the anoStore in its iframe. The pill in the corner closes it. |
| `/anopod/tools/:toolId/change` | a pod with a session | The tool maker for a change of a kept anoTool: Joy changes it in a chat, and the member tries the change and keeps it or not. |
| `/anopod/tools/:toolId/people` | a pod with a session | Who is in an anoCloudTool. Its owner invites members there, takes an invitation back and takes a person out. |
| `/anopod/tools/:toolId/saves` | a pod with a session | Earlier saves: the kept saves of a tool that was added from the anoStore, each with its day and time. Its owner has one of them restored. |
| `/anopod/store` | a pod with a session | The anoStore: the tools that approved makers made, the newest first, each with its picture, its title and one sentence. |
| `/anopod/store/:storeToolId` | a pod with a session | One tool of the anoStore: its picture, what its maker wrote about it, and Add, which asks who the tool is for when it is cloud enabled. |
| `/license` | a business pod | The License page: whether the business is active and until when, what a month costs, and the payment of the license. |
| `/payments` | a business pod | The Payments page: the account that receives, the pay buttons, and who paid on the business's site. |
| `/wallet/notes` | a pod with a session | Noted transactions: the pod's notes over every account, with the totals per currency and a download as CSV. |
| `/wallet/:accountId` | a pod with a session | One account: its balance and facts, Send, what is pending, its escrow trades and its assisted or locked transfer. |
| `/wallet/:accountId/escrow/:transactionId` | a pod with a session | One escrow trade: where it stands, and Release, Dispute or Cancel for this side. |
| `/wallet/:accountId/assisted/:transactionId` | a pod with a session | One assisted transfer: its stage, the attestations, its case, and Cancel transfer. |
| `/wallet/:accountId/history` | a pod with a session | The account's transaction history by day, with a date range and a note on a row. |
| `/chat` | a pod with a session | The chat list in two parts, Chats and Marketplace; on a desktop the open conversation stands beside it. |
| `/chat/requests` | a pod with a session | The invites to this pod and the requests to join its rooms. |
| `/chat/new` | a pod with a session | New chat: message someone, find a public room, or make one. |
| `/chat/:chatRoomId` | a pod with a session | One conversation; a marketplace chat has its trade's pinned card and takes no message once its listing is closed; an event's creator begins it here. |
| `/call/:chatRoomId` | a pod with a session | A video call in a chat, a group chat or an event room: the page before the call, with the person's own picture, then the call on the whole screen. |
| `/anobox` | a pod with a session | The anoBox: where the posts of the sites that a pod follows arrive, with the pod's own folders. |
| `/sites` | a pod with a session | Sites: the businesses' sites, the personal sites and the ones this pod follows; a personal anoPod makes its own site here. |
| `/sites/personal/:anopodId` | a pod with a session | One personal site: whose it is and, for its owner and its followers, its posts; its owner has the buttons to the two pages below. |
| `/sites/personal/:anopodId/followers` | the site's owner | A person's own site: who asks to follow, each with Approve and Decline, and the followers, 20 at a time, each with Remove. |
| `/sites/personal/:anopodId/about` | the site's owner | About, for a person's own site: what the site is and the few lines about the person, which the owner changes here. |
| `/sites/personal/:anopodId/live` | the site's owner | The streamer's page of a live stream on a person's own site: the page before it, then the live stream on the whole screen. |
| `/sites/:anopodId` | a pod with a session | One business's site: what the business is, its posts, Follow, Report business and its pay buttons; the business writes its posts here. |
| `/sites/:anopodId/about` | the site's owner | About, for a business's own site: what the site is and the few lines about the business, which it changes here while its license is paid. |
| `/sites/:anopodId/live` | the site's owner | The streamer's page of a live stream on a business's own site: the page before it, then the live stream on the whole screen. |
| `/sites/:anopodId/pay` | a pod with a session | The payment screen for an amount of the payer's own: whom they pay and as whom, Pay, and where the payment stands. |
| `/sites/:anopodId/pay/:buttonId` | a pod with a session | The payment screen for one of the business's pay buttons: the payer picks how many. |
| `/events` | a pod with a session | Events: the events that members make, the ones that are happening now first, with All and Yours, three orders and New event. |
| `/events/new` | a pod with a session | New event: a name, what the event is about, its date and time, and a picture. |
| `/events/:eventId` | a pod with a session | One event: what it is about, when it begins, who made it and how many are coming, with I'm coming and, for its creator, Edit and Cancel the event. |
| `/events/:eventId/edit` | a pod with a session | Edit event: the same form, for the event's creator, until the event has begun. |
| `/joy` | a pod with a session | The Joy screen: two icons, anoCut and joyChat, each of which opens a page of its own. |
| `/joy/chat` | a pod with a session | The chat with Joy, the wallet's AI. |
| `/joy/memory` | a pod with a session | Joy's memory file: the member reads it, changes it or deletes all of it. |
| `/joy/anocut` | a pod with a session | anoCut, the video editor: a member picks up to five videos, taps what to do with them, and gets one edited video back. |
| `/marketplace` | a pod with a session | Browse: the open listings as cards, by side, country, currency and ranges. |
| `/marketplace/new` | a pod with a session | New listing: selling or buying, the quantity, the price, the currency and the country. |
| `/marketplace/mine` | a pod with a session | Your listings, each with the people who connected, and Close. |
| `/marketplace/:listingId` | a pod with a session | One listing: Connect opens a chat with its owner; the owner sees who connected and closes it. |
| `/dao` | a pod with a session | The DAO: the proposals in three tabs, Open votes, Pending and Decided. |
| `/dao/new` | a pod with a session | New proposal: a title and a text. |
| `/dao/guardians` | a pod with a session | Guardians: the pod's guardian accounts, and the fund proposals, open and decided. |
| `/dao/guardians/new` | a pod with a session | New fund proposal: the payouts, proposed by one of the pod's guardian accounts. |
| `/dao/guardians/:transactionId` | a pod with a session | One fund proposal: its payouts and the votes, and the vote of each guardian account of the pod. |
| `/dao/:proposalId` | a pod with a session | One proposal: its text and its numbers, and Support, or For and Against. |
| `/notifications` | a pod with a session | The notifications, with six filters; opening the page marks everything read. |
| `/seed` | a pod with a session | The open vouch requests to this pod, each with Approve and Decline; for a seed. |
| `/moderation` | a moderator | The recovery cases, by status. |
| `/moderation/:caseId` | a moderator | One recovery case: the person, the timeline, Schedule, the two buckets, Sign off, Dismiss and the banker packet. |
| `/business-pods` | a moderator | The business pods that ask to be approved, each with Approve and Decline, and the open reports about a business. |
| `/help-requests` | a moderator | The members who ask for help: the pending and the current help requests, with Start chat, Join chat and End chat. |
| `/help` | a pod with a session | Help: a member asks the moderators for help and sees where the help request stands; a moderator then starts a chat. Its foot links to the terms and privacy policy. |
| `/attesting` | an attestor | Attesting: the trades, the disputes and the recoveries that wait for attestors, each with its case. |
| `/attesting/trade/:caseId` | an attestor | One case on an assisted trade: the person, the trade, the two buckets, Attest and Send to the validators. |
| `/attesting/dispute/:caseId` | an attestor | One case on a disputed escrow: both parties, the evidence, Verdict and Send to the validators. |
| `/attesting/recovery/:caseId` | an attestor | One recovery whose money is moved: the person, the moves, the two buckets and Sign all attestations. |
| `/cases` | a pod with a session | The cases in which this pod is a party: trades, disputes and its own recovery cases. |
| `/cases/recovery/:caseId` | a pod with a session | The person's side of their recovery case: the status, the video call, the chat with the attestor and the accounts being moved. |
| `/cases/:caseId` | a pod with a session | The person's side of a trade case or a dispute case: the timeline, and Share my lookup id or Evidence. |
| `/log` | a pod with a session | The activity log: the newest 40 calls of this tab. |
| `/analytics` | everybody, in the analytics edition | The analytics page: Log in, for the anoPods that the masterpod's settings name and no other, then the active daily users of three UTC days. |

## Where things are

```
server/
  index.js           starts the proxy and shuts it down cleanly
  app.js             builds the proxy: its own two routes, the forwards, the two picture addresses, the file of an anoTool's frame, the anoTools' libraries, the build's files, and every header; and the edition that serves the files of the tools of the anoStore
  config.js          the settings, read and checked once at the start
src/
  index.html, main.ts              the page that the build starts from
  anotool-kit.js                   the kit: the wallet's code that runs inside an anoTool's frame, in plain JavaScript; the build writes it as a file of its own
  styles.css, material-theme.scss  the style rules of the whole app
  app/
    app.ts, app.html, app.css      the shell: the top bar, the menu, the 5-second read of what is new, the Update button
    app.routes.ts                  the pages' addresses; the four guards, business.match.ts and analytics.match.ts say who gets to each
    the other files of app/        what pages share and what needs no service, such as amounts.ts, sites.ts and unlock.ts, and the constants
    call-e2ee.worker.ts            the worker in which the picture and the sound of a video call, and of a personal site's live stream, are encrypted and decrypted; the build writes it as a file of its own
    pages/           one file for each page of the list above
    components/      what more than one page draws, and a page's large piece: from the avatar to the pinned card of a marketplace chat
    services/        what lives longer than a page: the session, the calls to each backend, everything the wallet computes
    i18n/            the words of each language, en.ts and th.ts: one group for each page, the same keys in both
public/              plain files that the build copies beside index.html: the manifest, the icons, the notification worker, the file of an anoTool's frame, the anoTools' libraries, the anoStore's script, the pictures of the Joy screen's icons
joy/                 Joy's three files, wallet.md, anosphere.md and anotools.md, which the masterpod's script joy-files puts into its database
network/
  wallet.env         the wallet servers' settings; nothing in it is secret
deploy/              the five units, the nginx site and the closed page of the wallet servers
scripts/
  install-system-files.sh   puts the files of deploy/ in place on a wallet server and restarts the five units
docs/                public-ledger-id.md, the one spec of the public ledger id, kept up with the code; and the old papers, frozen: see the last part
proxy.conf.json      ng serve forwards /api, /stickers, /site-pictures, /video-play and /anocut-play to the proxy
angular.json         the build's settings; "scripts" names the kit, which is built beside the app and put into no page
tsconfig.worker.json how the build compiles the worker of a video call
```

What a file is for, what it refuses and its limits are in the comment at its top. A page is one file, with its template in it. A page builds no address and no envelope: every call under `/api` is a method of `masterpod-api.service.ts`, `anos-api.service.ts`, `keyholder-api.service.ts` or `signing.service.ts`, one method for each route or for each form of a route's request, and each of them goes through `log.service.ts`, which keeps the newest 40 for the Log page. Two fetches go to no address under `/api` and through none of these: the encrypted picture of a personal site's post (`components/locked-picture.component.ts`) and the update check's read of the page itself (`services/update.service.ts`). The Download of the video that anoCut made is a fetch of the wallet's own code too: it reads the address of a play, `/anocut-play/<the play's id>`, range after range (`services/anocut.service.ts`). One thing more reaches an address that is not the proxy's: during a video call the call's library, `livekit-client`, which `services/call.service.ts` loads when the page of a call opens, connects to the media server, and picture and sound travel between the browser and that server. The library encrypts them in its worker with a key that `crypto.service.ts` derives. No page touches a crypto library: everything the wallet computes is in `crypto.service.ts`, with the public ledger id beside it in `public-ledger-id.ts`. The wallet uses one validator and one signing server for each load of the page in a tab, picked by chance, and moves to the next one when its own does not answer.

The files of `public/`: the manifest says that the wallet is an app once it is added to a phone's Home Screen, named anoPod and with no address bar; `alerts-worker.js` is the notification worker, which the browser starts when the masterpod sends this phone a security alert or tells it that an event has begun; `anotool-frame.html` is the file that an anoTool's frame loads, an empty page with one tag for the kit, which the proxy sends with the kit's text in that tag's place. An anoTool is shown in a frame that belongs to no address, because a tool can hold a script that Joy wrote for a member: `src/app/anotool-frame.ts` is the wallet's side of that frame, and its head says what passes between the two and what the wallet's page checks. `anostore.js` is the anoStore's own script, which the proxy sends for the path `anostore.js` of every tool of the anoStore: it gives a tool's page the object `anoStore`, through which the tool reads and writes its data store and gets a file of its own folder as a `Blob`. A tool of the anoStore is code of its maker, so its page stands in an iframe whose origin is the tool's own and never the wallet's, with the `index.html` under the tool's own host name as its `src`: `src/app/anostore-frame.ts` is the wallet's side of that iframe, and its head says what passes between the two and what the wallet's page checks. `joy-icons/` holds the pictures of the Joy screen's icons, `anocut.png` and `joychat.png`, each 512 by 512 pixels: a new picture takes a file's place there under the same name.

`public/anotool-libraries/` holds the ready-made libraries that an anoTool's script can use, each as one file whose name holds its version, and `LICENSES.txt`, the licences under which they are handed on. A tool names a library by its name in the masterpod's list (`LIBRARIES` in its `src/anotools/anotools.check.js`), `LIBRARY_FILES` in `src/app/anotool-frame.ts` says which file belongs to a name, and Joy's guide, `joy/anotools.md`, tells her each library: the three are changed together. A new version of a library is a new file under a new name, and a file is never changed, because a browser keeps it for a year without asking. Five of the six files are a file of the library's npm package as it is. The file of three.js is made from the package's two module files, which belong together, with `esbuild build/three.module.js --bundle --format=iife --global-name=THREE --minify --legal-comments=none` and the package's notice as the file's first lines.

| The file | The npm package, and its file | SHA-256 |
| --- | --- | --- |
| `three-0.188.0.js` | `three@0.188.0`, `build/three.module.js` and `build/three.core.js` as one file | `28b023aedda18614a6497d7b788d20c96b00a3828f940c2b04aabece3632902e` |
| `chart-4.6.3.js` | `chart.js@4.6.3`, `dist/chart.umd.min.js` | `aa7281a46b2bee72d57d87f710ff7d4e085b6c44681b0eb79556dd2513c96ea8` |
| `matter-0.20.0.js` | `matter-js@0.20.0`, `build/matter.min.js` | `72d30be0f579eb02ce1e0b6f9d359a4f392e6837e5a26ba8be5dbee7f88e24ae` |
| `tone-15.1.22.js` | `tone@15.1.22`, `build/Tone.js` | `e290952fa43d9a7a780182a83c6fccf44d79cb7ae2cba102ef1f2b9d98124e22` |
| `lucide-1.94.0.js` | `lucide@1.94.0`, `dist/umd/lucide.min.js` | `d45fe1b5878ed67d6dd4aa434c4426b72d82d329f00f0dc029eb64efe63e8ca9` |
| `confetti-1.9.4.js` | `canvas-confetti@1.9.4`, `dist/confetti.browser.js` | `49f4bcbc56e7ceb5c3d25d13db1d0da965b6cd1c8a54a707bb055be0685b0a95` | Joy reads the three files of `joy/`: two to answer about the wallet and about the anoSphere, and the third, her guide to anoTools, before she makes or changes an anoTool. Nothing in this program reads them.

The app speaks English and Thai. The language follows the browser's first language, English unless it is Thai, and the first page offers Switch to English for the tab while the app is in Thai; nothing is stored. A refresh (Lock, the Update button, the box "You are logged out") loads the page again, and the wallet then follows the browser again. The analytics edition is English alone: its page sets English when it is made.

## What the browser keeps

Everything secret lives in RAM and dies with the tab: no key and no session is written to browser storage. A new tab unlocks again. A chat's photos live there too: the wallet holds them decrypted in the page's memory alone, 40 megabytes of them at the most, and writes nothing of a photo to the browser's storage. So does the video that anoCut made, once a member has downloaded it: the page holds the file until the edit is started anew or deleted, or the login ends, and writes nothing of it to the browser's storage.

In the browser's own storage (`localStorage`) the wallet keeps five small things that are no secret, each under a name that begins with `anopod-wallet.`: the country and the currency picked last in the marketplace (`marketplace-filters`), the sound's switch (`sound`), the stickers sent lately from this phone (`stickers-sent`), which anoTool with a script is open and in front at this moment (`anotool-open`: the tool's id and a short hash of its script), and the anoTools whose script stopped the wallet on this device (`anotool-stopped`), which open without their script until Joy has changed it or the member has it run again. Where the browser refuses its storage, the wallet works without them. On a phone where the security alerts were turned on, the browser also keeps the notification worker (`public/alerts-worker.js`) and that phone's delivery address. A video call writes nothing into the browser's storage; the Log page shows its two requests and their answers, as it shows every request, until the page is loaded again.

In the browser's own database (IndexedDB) the wallet keeps four kinds of blob. Each is encrypted with the anoPod encryption key, and no key is kept with it, so nothing opens it without the passkey.

- The chat with Joy that is under way: one blob in the database `anopod-wallet`, under the anoPod's id, so that a reload of the page does not lose it.
- Each picture of that chat, one that Joy had made or one that the member sent her: a blob of its own in a second place of the same database (`joy-pictures`, under the anoPod's id and an id that the wallet makes up). The chat's own blob holds only that id and, for a picture of Joy's, the description that she wrote. A picture that the member sent went to the masterpod once, with the message it came with. New chat deletes a chat's pictures with the chat, and they stay after Lock.
- The chat of the tool maker that is under way: one blob more in the database `anopod-wallet`, beside the chat with Joy, under the anoPod's id and the words `tool-maker`. It holds the messages' words and their ids, whether the chat is about a new anoTool, a new anoCloudTool or a change of a kept tool, and the id of the tool that waits in the tool maker; it holds no picture. It is deleted when that tool is kept or thrown away, when the tool maker opens for another thing, and when the masterpod no longer has the tool that the chat names. It stays after Lock.
- For each chat room a person has opened, the room's newest 200 messages: one blob for each room, in a database of the rooms' own (`anopod-wallet-chat`, under the anoPod's id and the room's id). A room then shows its messages at once after a reload, and the masterpod is asked only for what is new. A photo's message is in the blob as its text, with nothing of the photo. A room's blob is deleted when the person is no longer in the room, and it stays after Lock.

A tool of the anoStore is no part of this. Its page has an origin of its own, under the anoStore's domain name: the browser keeps the tool's files in its cache for that origin and asks at each opening whether a file has changed, and what a tool's own code writes into the browser's storage lies there too. The wallet's page cannot read it, and a tool cannot read what the browser keeps for the wallet.

## The wallet servers

The wallet runs on two Hetzner servers, wallet1 and wallet2, behind the balancer wallet-lb1, which passes TCP with the PROXY protocol. The plan is `forclaude/wallet-deploy-plan-1.md` beside the repos; the operator runs it paste by paste, and nothing runs against the servers from a chat. On each server:

- The code is the clone of this repository at `/opt/wallet/web_app`, owned by the system user `wallet`, home `/opt/wallet`. The Angular build is made there with `npx ng build`; `dist/` stays out of git.
- Six units from `deploy/`: `wallet.service` (EDITION wallet, port 4300), `wallet-attestor.service` (attestor, 4301), `wallet-moderator.service` (moderator, 4302), `wallet-business.service` (business, 4303), `wallet-analytics.service` (analytics, 4304) and `wallet-anostore.service` (anostore, 4305), which serves the files of the tools of the anoStore and is no edition of the app. Each runs `node --env-file=network/wallet.env server/index.js` as `wallet`.
- The environment is the committed `network/wallet.env`: the masterpod, the media server of the video calls, the validators and the keyholders in registry order, the signing servers, the threshold, the default validator, RP_ID, the three lock numbers, equal to the validators', the limit of the spending account reminder, and `ANOSTORE_URL`, the URL of the tools of the anoStore; while the file has no such line, the program's default for a development machine holds, and no tool of the anoStore opens. Nothing in it is secret and both servers hold it byte for byte; EDITION and PORT come from the unit. The business unit sets RP_ID too, `business.wallet.anocloud.com`: a business pod's passkeys are tied to that address's own name, and a variable of the unit wins over the same line of the file. No `.env` exists on the servers.
- nginx ends TLS for https://wallet.anocloud.com, https://attestor.wallet.anocloud.com, https://moderator.wallet.anocloud.com, https://business.wallet.anocloud.com and https://analytics.wallet.anocloud.com with the site `deploy/nginx/wallet.conf`, each name to its edition's port on loopback. The certificate is the operator's, at `/etc/wallet/tls/fullchain.pem` and `/etc/wallet/tls/key.pem`, with a renewal hook that ends in `systemctl reload nginx`. The site adds `Strict-Transport-Security: max-age=31536000` to every answer under the five names: a browser that has seen it uses https only for that name for a year, and shows an error with no way past it if the certificate ever runs out.
- A second site, `deploy/nginx/anostore.conf`, ends TLS for every name under the anoStore's own domain name and hands each to port 4305. Its certificate is another one, for every name under that domain name, at `/etc/anostore/tls/fullchain.pem` and `/etc/anostore/tls/key.pem`, renewed in the same way. The domain name stands in two places, which have to say the same: the `server_name` line of that file and `ANOSTORE_URL` in `network/wallet.env`. It is a domain with a registration of its own and never a name under `wallet.anocloud.com`, the name that the wallet's passkeys are tied to. The site has no closed page, and it writes every request for a tool's file into `/var/log/nginx/anostore-access.log`, with the address that the request came from.
- The site sends the build's script and style files gzip-compressed to a browser that asks for it, so the script of close to 3 MB travels as about 0.5 MB. HTML is compressed already, by nginx's own default. The answers under `/api` are not compressed.
- The closed page, `deploy/nginx/closed.html`: nginx shows it in place of the wallet, on all five names, while the file `/etc/wallet/closed` exists, and whenever the wallet proxy does not answer. The five units keep running behind it and the balancer's `/api/health` check is let through, so both servers stay in the rotation. Closing the wallet is `touch /etc/wallet/closed` as root on each server, opening it is `rm /etc/wallet/closed`; neither needs a restart or a reload. The page asks every two minutes whether the wallet is open, every 15 seconds once the launch hour has passed, and loads the wallet as soon as it answers, so a phone left on it shows the wallet once it opens. In its last five minutes before the launch hour the page plays a show, by `forclaude/launch-show-plan-1.md` beside the repos. Its pictures and its music are the one thing nginx serves while the wallet is closed, from `/var/www/wallet/launch` under `/launch/` on all five names. The folder is copied onto each server by hand, is removed after the launch, and is in no repository.
- `scripts/install-system-files.sh`, run as root from the repo root, puts the deploy files in place (the two TLS folders, the two nginx sites, the closed page, the six units) and restarts the six units. It runs twice at setup: before the certificate exists it skips the site, after it installs the site; and again after any pull that touched `deploy/` or `server/` (its restart of the units is what starts a changed `server/app.js`). It installs the anoStore's site only once that site's own certificate exists. If nginx refuses the settings with that site in them, the script takes the site out again, goes on with the wallet, and ends with the code 1.

Updating, wallet1 first, then wallet2 minutes later: the pull as `wallet`, `npm ci` when the pull names `package-lock.json`, the build after every pull, then the install script, which restarts the six units.

    sudo -iu wallet git -C /opt/wallet/web_app pull --ff-only
    sudo -iu wallet bash -c 'cd /opt/wallet/web_app && npm ci'
    sudo -iu wallet bash -c 'cd /opt/wallet/web_app && npx ng build'
    sh /opt/wallet/web_app/scripts/install-system-files.sh

A change to `network/wallet.env` alone, a new validator or another threshold, is the pull and then `systemctl restart wallet wallet-attestor wallet-moderator wallet-business wallet-analytics wallet-anostore`.

## Old papers

`docs/schemas.md` was the specification until December 2026, and `docs/build-plan.md` tells how the first build went. Both are frozen: nothing is added to them, and where they and the code differ, the code is right.
