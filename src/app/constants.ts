/**
 * The wallet's local constants (wallet spec sections 7 and 8).
 */

/** The PRF salt label: SHA-256 of it is the 32-byte prf.eval.first at every passkey ceremony. Public; it only labels the key. */
export const PRF_SALT_LABEL = 'masterpod/prf-salt/v1';

/** The wallet's two documents, the Terms of Service and the Privacy Policy. They are no pages of the wallet: they are two pages of the public site, anocloud.com, which the wallet's servers hand out as plain files. The sign-up's first box links to them, and so do the first page and the Help page (agree-ticks.component.ts, legal-links.component.ts). */
export const TERMS_URL = 'https://anocloud.com/terms/';
export const PRIVACY_URL = 'https://anocloud.com/privacy/';

/** The polls: notifications (and the status with them), chat messages, an account waiting for the ledger and every other look at an account that is made again and again (the Wallet page, the account page, the escrow trade page, the assisted transfer page, the pinned card of a marketplace chat, the wait after a new account, the wait for a license payment and the wait for a payment on a business's site), the seed's Vouch requests page (it re-reads its list this often while open). */
export const NOTIFICATIONS_POLL_MS = 5_000;
export const MESSAGES_POLL_MS = 3_000;
export const ACCOUNT_POLL_MS = 5_000;
export const VOUCH_REQUESTS_POLL_MS = 5_000;

/** How often the analytics page asks the masterpod for its numbers while it is open, in milliseconds (pages/analytics.page.ts). */
export const ANALYTICS_POLL_MS = 60_000;

/** The first read of the notifications after a login brings this many of the newest rows, and so does a filter's first read and each tap on "Show older" of the Notifications page (wallet spec 4.22; 2026-11-25). */
export const NOTIFICATIONS_PAGE = 30;

/** The update check (wallet spec 8.1; 2026-11-22): how often the wallet asks its own server for the page again, while the page is on the screen, to see whether a newer build is there. It also asks when it starts and each time it comes back to the front. */
export const UPDATE_CHECK_MS = 300_000;

/** How long the wallet's own server has to answer before the update check or a refresh gives up (wallet spec 8.1; 2026-11-22). The page is loaded again only after the server has answered, so a phone with no connection keeps the page it has. */
export const REFRESH_WAIT_MS = 5_000;

/** The profile cache keeps at most this many /get-anopod-profile reads in flight, so a page with many faces gets them a few at a time (wallet spec 8.3). */
export const PROFILE_READS_AT_ONCE = 5;

/** A conversation opens with this many of its newest messages and loads older ones by as many (wallet spec 8.2, Chat). Since 2026-11-25 a room that the browser keeps a copy of does not open that way: its copy is drawn and the rows after it are read (room-copies.service; wallet spec 8.2, Chat). A room without a copy, and one whose copy was dropped, still opens with this many, and older ones still load by as many. */
export const MESSAGES_PAGE = 50;

/** The Members list of a conversation draws this many people at first, and as many more each time the reader comes near its end (wallet spec 8.2, Chat; 2026-11-22). */
export const MEMBERS_PAGE = 50;

/** Find public rooms reads this many rooms at a time, and Show more as many again (wallet spec 8.2, Chat; 2026-11-22). */
export const PUBLIC_ROOMS_PAGE = 50;

/** The search box over the public rooms and the name box of New public room read the masterpod this long after the last key (wallet spec 8.2, Chat; 2026-11-22). Since the business sites the search box of the Sites page does too (wallet spec 16.1), and since the personal sites the search box of its tab People (wallet spec 19.1). The search for a person does too (person-search.component). */
export const ROOM_SEARCH_DEBOUNCE_MS = 400;

/** The search for a person by a part of their name or of their username (person-search.component) reads this many people at a time, and "Show more" as many again. */
export const PEOPLE_PAGE = 20;

/** That search asks the masterpod once its box holds this many characters: one character is held by nearly every name, and two are enough for a short Thai name. */
export const PEOPLE_SEARCH_MIN_CHARS = 2;

/** New public room shows at most this many rooms whose name holds the typed one (wallet spec 8.2, Chat; 2026-11-22). */
export const LIKE_NAMED_ROOMS = 5;

/** A public room's picture goes out as the middle of the picked picture, a square of at most this many pixels, a JPEG at this factor: the public selfie's numbers (wallet spec 8.2, Chat; 2026-11-22). */
export const ROOM_PICTURE_SIDE = 320;
export const ROOM_PICTURE_JPEG = 0.8;

/** The room picture cache keeps at most this many /get-chat-room-picture reads in flight (wallet spec 8.3; 2026-11-22). */
export const ROOM_PICTURE_READS_AT_ONCE = 5;

/** A room picture read that failed is forgotten this long afterwards, and only then asked again (wallet spec 8.3; 2026-11-22). */
export const ROOM_PICTURE_RETRY_MS = 30_000;

/** The Sites page reads this many sites at a time, and Show more as many again (wallet spec 16.1; masterpod spec 41). */
export const SITES_PAGE = 50;

/** A site's page reads this many posts at a time, and Show older as many again (wallet spec 16.2). */
export const SITE_POSTS_PAGE = 20;

/** A picture of a post goes out redrawn (redrawImage in images.ts; wallet spec 16.3): its longer side at most this many pixels, a fresh JPEG at this factor. The masterpod takes a picture of at most as many pixels wide and high (its spec, section 41). */
export const POST_PICTURE_SIDE = 720;
export const POST_PICTURE_JPEG = 0.85;

/** A photo that a member sends into a chat goes out redrawn, as a post's picture does (redrawImage in images.ts; the plan is forclaude/chat-photos-plan-1.md): its longer side at most this many pixels, a fresh JPEG at this factor. The masterpod takes a JPEG of at most as many pixels wide and high and of at most CHAT_PHOTO_MAX_BYTES bytes. A drawing that comes out heavier than that is drawn again at each of CHAT_PHOTO_LOWER_JPEG in turn, until one is light enough. */
export const CHAT_PHOTO_SIDE = 720;
export const CHAT_PHOTO_JPEG = 0.85;
export const CHAT_PHOTO_MAX_BYTES = 600_000;
export const CHAT_PHOTO_LOWER_JPEG = [0.7, 0.5, 0.3];
/** How long the wallet waits for the masterpod's answer to a photo that it sends into a chat, the photo's way up and the picture check included, and to the request for a photo of a chat. */
export const CHAT_PHOTO_SEND_MS = 120_000;
export const CHAT_PHOTO_GET_MS = 60_000;
/** The box of a photo that got no answer asks again after this long, as the box of a video does. */
export const CHAT_PHOTO_AGAIN_MS = 5_000;
/** A photo's box asks for its photo when its place comes within this many pixels of the part of the conversation that is on the screen, and lets its picture go when its place is further away than that. */
export const CHAT_PHOTO_NEAR_PX = 800;
/** The page's memory holds the photos of the chats that it has fetched or sent, decrypted, up to this many bytes in all: past it the photos that no conversation shows at that moment are let go, the ones that were shown longest ago first, and such a photo is fetched again when its place comes near the screen again. */
export const CHAT_PHOTOS_HELD_BYTES = 40_000_000;

/** What the masterpod takes for a site (its spec, section 41): at most this many pictures in a post, and at most this many characters in a post's text, in the few lines about a business, or about a person on a personal site (wallet spec 19.1), and in a report's words. The pages count with these numbers, so a person sees a limit before the masterpod refuses. */
export const POST_MAX_PICTURES = 4;
export const POST_MAX_CHARS = 5000;
export const SITE_ABOUT_MAX_CHARS = 1000;
export const REPORT_MAX_CHARS = 2000;

/** The followers page of a personal site reads this many of the site's followers at a time, and Show more as many again. */
export const SITE_FOLLOWERS_PAGE = 20;

/** A comment under a post of a site has at most this many characters, as the masterpod takes it (its spec, section 44), and the comments of a post are read this many at a time, with Show older comments as many again (wallet spec 20). */
export const COMMENT_MAX_CHARS = 1000;
export const SITE_COMMENTS_PAGE = 20;

/** How long the masterpod has to answer a read of a post's comments (wallet spec 20): past it the read counts as not answered, its line shows with the button Retry, and the reads of comments that wait behind it get their turn. Without a limit one read on a stalled connection could hold them for the proxy's two minutes. */
export const SITE_COMMENTS_READ_TIMEOUT_MS = 15_000;

/** The anoBox page reads this many posts at a time, of the anoBox or of a folder, and Show older as many again (wallet spec 17.2; masterpod spec 42). */
export const ANOBOX_PAGE = 20;

/** The masterpod counts the new posts of an anoBox to this at the most (its spec, section 42): from here on the menu's number reads one less with a plus sign, "99+". */
export const ANOBOX_NEW_MAX = 100;

/** A folder's name has at most this many characters (masterpod spec 42). The page's boxes take no more, so a person sees the limit before the masterpod refuses. */
export const ANOBOX_FOLDER_NAME_MAX_CHARS = 40;

/** A mark of the anoBox that got no answer is sent again this many times at the most, each time after the shell has read the status (wallet spec 17.2). */
export const ANOBOX_MARK_RESENDS = 3;

/** The size at which the camera is read for a live stream of a site (the plan is forclaude/live-streams-plan-1.md): at most 1,280 by 720, which is 720 by 1,280 from a phone that is held upright. The library sends it in three sizes, and the media server hands each viewer the size that fits their screen and their connection. */
export const LIVE_CAMERA = { width: 1280, height: 720 } as const;

/** After "Start the live stream" the streamer's wallet asks the masterpod to write the live stream's post, again every LIVE_ANNOUNCE_EVERY_MS for LIVE_ANNOUNCE_FOR_MS at the most: the masterpod writes it once the media server says that the streamer's picture or sound is there. */
export const LIVE_ANNOUNCE_EVERY_MS = 1_000;
export const LIVE_ANNOUNCE_FOR_MS = 15_000;

/** The place of a live picture has to be in sight for this long before the wallet connects to the media server: a member who scrolls past sends nothing and is not counted as a viewer. */
export const LIVE_START_AFTER_MS = 1_000;

/** How much of the place of a live picture has to be on the screen for it to count as in sight: half of it. */
export const LIVE_PLACE_IN_SIGHT = 0.5;

/** A live picture that could not be shown is tried again after this long, for as long as its post is in sight. */
export const LIVE_RETRY_MS = 30_000;

/** A live picture whose sound is off stops after this long without a touch on the page: its place then shows a play button, and the wallet leaves the live stream. */
export const LIVE_IDLE_MS = 300_000;

/** How often a wallet that is connected to a live stream reads the media server's number of people in it, which the media server sends to every connected wallet by itself. */
export const LIVE_COUNT_EVERY_MS = 1_000;

/** The streamer's screen shows this many of the newest comments, and so does the whole-screen view of a live picture. */
export const LIVE_STREAMER_COMMENTS = 3;

/** The status request names at most this many live streams whose posts are on the screen: the masterpod looks at that many. */
export const LIVE_STATUS_MAX = 50;
/** A page reads its newest posts by itself at most this many times for one live stream whose post is not on its screen, and no sooner than LIVE_READ_APART_MS after the read before: a read that failed, or that came a moment before the post, is made again, and a post that never comes is not asked for at every status answer. */
export const LIVE_READS = 3;
export const LIVE_READ_APART_MS = 4000;
/** A tap on the live picture counts for nothing this long after the whole-screen view has opened: the second of two quick taps on the button for the whole screen lands on the picture, where it would turn the sound off again. */
export const LIVE_WHOLE_TAP_MS = 500;

/** The chat panel on the screen of a video call (the plan is forclaude/call-and-live-additions-plan-1.md) shows this many of the chat's newest messages. It reads the chat's newest MESSAGES_PAGE rows for them, of which some are edits and deletes. */
export const CALL_CHAT_MESSAGES = 30;
/** What the screen of a video call says in one line, as that the person in charge turned a microphone off or that a person could not be taken out, stays this long. The streamer's screen keeps its line on a screen that could not be shared for as long. */
export const CALL_NOTICE_MS = 6_000;
/** How the browser is asked for the sound of a shared screen, in a video call and in a live stream. Chrome and Edge are asked to leave out what the wallet's own page plays, which in a call is the voices of the other people: they would otherwise hear themselves. A browser that does not know the word passes it over, and one that shares no sound hands none over. The library's own type for the sound has no such word, so the value is handed over as the type that it takes. */
export const SCREEN_SOUND = { restrictOwnAudio: true } as unknown as boolean;

/** Each of Home's three lists, the anoBox, Chat and Notifications, shows this many lines at the most (wallet spec 18). It is also the `limit` of Home's read of /list-anobox. */
export const HOME_LIST_LINES = 3;

/** Home draws its three lists and its tiles together, once the lists have what they first draw, and this long after it was opened at the latest (wallet spec 18.1): so nothing moves under a finger while the lists fill right after a login. */
export const HOME_LISTS_WAIT_MS = 1_500;

/** Home's read of the anoBox's lines that got no answer, or an error of a server, is made again this many times in a row at the most, each time after the shell has read the status (wallet spec 18.2). */
export const HOME_LIST_RETRIES = 3;

/** The spending account reminder comes at most once in this long for an anoPod, on all its devices together: a wallet reads the balances for it only when the time of the last such read, which the wallet settings hold, is this old or older, or missing (spending-reminder.service). */
export const SPENDING_REMINDER_EVERY_MS = 86_400_000;

/** The transaction history opens with this many of the newest rows and Show more loads as many (wallet spec 8.2, Transaction history). */
export const HISTORY_PAGE = 20;

/** The pinned listing card reads a chat's messages for their account ids this many at a time, the most /list-messages answers (wallet spec 8.2, Chat, and 8.7). */
export const CARD_MESSAGES_PAGE = 200;

/** The pinned listing card reads an account's transactions since the chat was made this many at a time, the most /list-transactions answers (wallet spec 8.2, Chat). */
export const CARD_TRANSACTIONS_PAGE = 200;

/** The attesting lists, the three attestor case pages, My case and My recovery case refresh this often while open (wallet spec 13.3). Since 2026-11-12 work-badge.service also reads the lists behind the numbers on the Attesting and the Moderation entries this often, in that edition, on every page but the entry's own (wallet spec 8.1, 8.3). The moderators' page Business pods reads its list this often while open, and the work badge service reads it for that entry's number the same way (wallet spec 14.3). Since the business sites that page has a second list, the open reports about a business, which both read this often too (wallet spec 16.5). */
export const CASES_POLL_MS = 15_000;

/** The help requests. The member's Help page and the moderators' Help requests page each read the masterpod this often while the page is on the screen. The Help requests page asks for this many help requests of each of its two lists, the pending and the current, and for this many more at each tap on Show more, up to the most that the masterpod hands out: HELP_LIST_MAX is the masterpod's own LIST_MAX_LIMIT (its src/help/help.service.js), which answers a larger number with 400 invalid limit. */
export const HELP_POLL_MS = 5_000;
export const HELP_LIST_STEP = 20;
export const HELP_LIST_MAX = 100;

/** How long one keyholder has to answer a deposit call, the receiving-key fetch or the share (wallet spec 6), and since 2026-11-08 the owner lookup of a locked-out person (12.3): a stopped VM otherwise holds the deposit for the proxy's two minutes. */
export const KEYHOLDER_DEPOSIT_TIMEOUT_MS = 15_000;

/** How long a validator has to answer a read (wallet spec 8.3; decision 7 of forclaude/wallet-round-robin-plan-1.md): past it the read counts as not answered and is asked again on the next validator. Without a limit a read could be held for the proxy's two minutes before the wallet moves on. Since 2026-11-11 the proxy itself answers 502 after 10 seconds for a validator whose machine cannot be reached (validatorIdleMs in server/config.js); a call that is under way still has the two minutes. A submission has no limit. */
export const VALIDATOR_READ_TIMEOUT_MS = 10_000;

/** How long a signing server has to answer, the public keys or a signature (wallet spec 8.3; decision 18 of forclaude/signing-server-plan-1.md): past it the call counts as not answered and is made again on the other signing server. Without a limit a call could be held for the proxy's two minutes before the wallet moves on. */
export const SIGNING_TIMEOUT_MS = 15_000;

/** The username check while typing. */
export const USERNAME_DEBOUNCE_MS = 400;

/** The confirmation box's own button (Send, Stake, Create anos account, "Yes, cancel the transfer" and, since 2026-11-17, the second button of the escrow trade's five boxes: "Yes, release the anos", "Yes, dispute", "Yes, I have paid", "Something is wrong: dispute" and "Yes, cancel the trade") cannot be pressed for this long after the box opens, so the second click of a double click on the page's button never lands on it (wallet spec 8.9). */
export const CONFIRM_ARM_MS = 500;

/** The activity log keeps the newest calls, polls excepted. */
export const LOG_MAX_ENTRIES = 40;

/** Strings longer than this are cut in the log, so a selfie does not fill the page. */
export const LOG_STRING_MAX = 120;

/** Google's Advanced Protection page, opened in a new tab by the Protect your passkey pane and page (wallet spec 8.2). */
export const ADVANCED_PROTECTION_URL = 'https://landing.google.com/advancedprotection/';

/** What a payment on a business's site is for has at most this many characters (wallet spec 21): a pay button's words, and what a payer types with the open Pay. The masterpod's limit (its spec, section 45). */
export const PAY_WHAT_MAX_CHARS = 100;

/** A business has at most this many pay buttons (wallet spec 21): the masterpod's limit. */
export const PAY_BUTTONS_MAX = 20;

/** A payer picks at most this many of what a pay button names (wallet spec 21): the masterpod's limit. */
export const PAY_QUANTITY_MAX = 99;

/** A business's Payments page reads this many payments at a time (wallet spec 21). */
export const SITE_PAYMENTS_PAGE = 20;

/** How long the masterpod may take to answer the start of a payment on a site, in milliseconds (wallet spec 21). Past it the payment screen says that the wallet got no answer, and that nothing was sent to a validator; the masterpod may have written the payment down all the same. */
export const SITE_PAYMENT_START_TIMEOUT_MS = 30_000;

/** How long the question whether a payment on a site is complete may take, in milliseconds (wallet spec 21): the masterpod asks three validators within eight seconds. Past it the wait for the payment takes the question for unanswered and asks again at its next look. */
export const SITE_PAYMENT_CONFIRM_TIMEOUT_MS = 15_000;

/** How long the masterpod may take to answer that the anos of a marketplace chat's trade were released, in milliseconds: it asks three validators within eight seconds. Past it the pinned card takes the question for unanswered and asks again at its next check. */
export const CHAT_TRADE_CONFIRM_TIMEOUT_MS = 15_000;

/** Millionths of an anos in one anos: every amount on the wire is millionths as a decimal string. */
export const MILLIONTHS_PER_ANOS = 1_000_000n;

/** A guardian stake goes in whole multiples of this many anos (wallet spec 8.2, Account; 2026-11-12): it is the validators' GUARDIAN_VOTE_ANOS, the anos staked for one guardian vote. */
export const GUARDIAN_STAKE_STEP_ANOS = 1000;

/** What one message to Joy may carry at most (wallet spec 4.18; 2026-11-24): the masterpod's own limits for /ask-joy (its spec, section 30). A conversation is sent as its newest messages, at most this many of them. */
export const JOY_MAX_MESSAGES = 200;

/** The texts of the messages that are sent to Joy have at most this many bytes of UTF-8 together (wallet spec 4.18): the masterpod's limit for /ask-joy. */
export const JOY_MAX_CONVERSATION_BYTES = 120_000;

/** The memory file Joy keeps for a member has at most this many bytes of UTF-8 (wallet spec 4.18): the masterpod's limit. */
export const JOY_MEMORY_MAX_BYTES = 10_240;

/** How long Joy's answer may bring nothing before the wallet gives it up as cut off (wallet spec 4.18). The masterpod sends an empty line every 10 seconds while an answer is under way, so this long with nothing at all means that the connection is dead. The time runs from the request's start, so since 2026-11-26 (wallet spec 4.23) the way up of a picture that goes with the message is inside it: a picture of 590 KB goes up in 16 seconds at 384 kbit a second. */
export const JOY_SILENCE_MS = 60_000;

/** A picture that a member sends Joy with a message goes out redrawn (wallet spec 4.23; 2026-11-26): its longer side at most this many pixels, a fresh JPEG at this factor (redrawImage in images.ts). The masterpod takes a picture of at most as many pixels wide and high (its spec, section 37). */
export const JOY_UPLOAD_SIDE = 1568;
export const JOY_UPLOAD_JPEG = 0.85;

/** The picture that the wallet still draws for a photo that an anoTool keeps (redrawImage in images.ts): the photo of an entry of a tool that keeps small pictures, and a picture of a tool's own, each with its longer side at most this many pixels, a fresh JPEG at this factor. It travels as bytes, and the masterpod has both kept sizes, 320 and 720 pixels, drawn anew from it. (A photo that goes with a question to a model is the wallet's other drawing for a tool, at JOY_UPLOAD_SIDE pixels.) The number is the middle one of a keeper's three sizes, 320, 720 and at most 4,096 pixels, which the masterpod has drawn from a keeper's file and from the file of a tool that keeps the full photo; the wallet draws none of those. */
export const KEEPER_MEDIUM_SIDE = 720;
export const KEEPER_MEDIUM_JPEG = 0.85;

/** The list of events (the plan is forclaude/events-plan-1.md) reads this many events at a time, as the marketplace reads its listings; Show more reads the next ones. */
export const EVENTS_PAGE = 200;
/** While the list of events or the page of an event is on the screen, it reads again this often, so that a new event, a changed time, the number of people coming and "Happening now" show with no tap. */
export const EVENTS_READ_MS = 60_000;
/** From this long before an event that this pod made or is coming to, the menu's entry Events and Home's tile carry a dot, and Home has the event's line under Things to do. */
export const EVENT_SOON_MS = 3_600_000;
/** An event that its creator never began is over this long after its moment. The masterpod holds the same number (LATE_HOURS in its src/events/events.queries.js). */
export const EVENT_LATE_MS = 7_200_000;
/** An event's name has this many characters at the most, and its description this many. The masterpod holds the same numbers. */
export const EVENT_NAME_CHARS = 100;
export const EVENT_DESCRIPTION_CHARS = 2000;
