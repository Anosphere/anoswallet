import { Injectable, inject } from '@angular/core';
import { CHAT_TRADE_CONFIRM_TIMEOUT_MS, JOY_SILENCE_MS, SITE_COMMENTS_READ_TIMEOUT_MS, SITE_PAYMENT_CONFIRM_TIMEOUT_MS, SITE_PAYMENT_START_TIMEOUT_MS } from '../constants';
import { AttestationPayload, Envelope, EscrowVerdictPayload, FollowUp, HybridPublicKey, SignOffMessage, Signatures, Verdict } from './crypto.service';
import { LanguageService } from './language.service';
import { ApiResponse, LinesRead, LogService } from './log.service';
import { CaseStatus, RecoveryPodAnswer } from './recovery.service';
import { AnosAccountItem, NotificationsAnswer, SessionService, StatusAnswer } from './session.service';

export type { NotificationItem } from './session.service';

/** The proxy's path to the masterpod; the signed path stays the masterpod's own (wallet spec 2). */
const BASE = '/api/masterpod';

export interface Profile {
  anopodId: string;
  username: string;
  firstName: string;
  lastName: string;
  vouched: boolean;
  isSeed: boolean;
  isSuperSeed: boolean;
  selfie?: Image | null;
  /** The level that the pod's anoScore gives it, a whole number from 1 on: only the answer to /get-anopod-profile carries it, and a masterpod of before sends none. The anoScore is a trust score that the masterpod works out for every anoPod; the wallet is handed the level and never the points behind it. */
  level?: number;
}

/** An image on the wire: the content type and the bytes as base64 (plaintext for a selfie and, since 2026-11-22, for a public room's picture; ciphertext in a bucket). */
export interface Image {
  contentType: string;
  image: string;
}

/** The purposes of /challenge: the two of masterpod spec 5, the three recovery ones of 12.4.2 and addPasskey of masterpod spec 19 (2026-11-18), which takes the id of the anoPod the passkey is added to and lives ten minutes. */
export type ChallengePurpose = 'create' | 'unlock' | 'openCase' | 'unlockCase' | 'recover' | 'addPasskey';

export interface ChallengeAnswer {
  challenge: string;
  anopodId?: string;
  /** openCase only (2026-11-08): the username of the pod the anoPod id names, shown as the account found. */
  username?: string;
  /** openCase only (2026-11-18): the credential ids of the pod's passkeys, hex, the main one first; a masterpod of before sends none. */
  credentialIds?: string[];
  expiresAt: string;
}

/** What /open-recovery-case answers (masterpod 12.4.2). */
export interface OpenRecoveryCaseAnswer {
  caseId: string;
  status: 'open';
  ephemeralExpiresAt: string;
}

/** What /unlock-recovery-pod answers (masterpod 12.4.2). */
export interface UnlockRecoveryPodAnswer {
  caseId: string;
  status: string;
  hybridKey: HybridPublicKey;
  hybridKeyBlob: string;
  ephemeralExpiresAt: string;
}

/** What /recover-with-backup-code answers (masterpod 12.4.2): the recovery passkey is the pod's passkey from here. */
export interface RecoverAnswer {
  anopodId: string;
  username: string;
  recovered: boolean;
}

/** What the rotation's proof signs (masterpod 12.4.5): the RFC 8785 canonical JSON of these four, anopodId the caller's, by the CURRENT backup code keys. */
export interface RotationMessage {
  anopodId: string;
  newBackupCodePublicKey: string;
  newBackupCodePublicKeyPq: string;
  newBlob2: string;
}

/** The body of /rotate-backup-code (masterpod 12.4.5): the new code's blob and keys with the proof by the old code. */
export interface RotateBackupCodeBody {
  newBlob2: string;
  newBackupCodePublicKey: string;
  newBackupCodePublicKeyPq: string;
  proof: Signatures;
}

/**
 * An anos account as /list-anos-accounts answers it since recovery build 3
 * (masterpod 12.4.5): the item with its breakGlassBlob, hex, which the
 * recovery's finish stored until 2026-11-08 and the wallet no longer writes
 * (break-glass plan 1, step 4: the recovered seed signs the move and is
 * wiped); null from now on, kept because the masterpod still answers it.
 * The item without it is session.service's AnosAccountItem, which is what
 * the session keeps.
 */
export interface AnosAccountListItem extends AnosAccountItem {
  breakGlassBlob: string | null;
}

/** One move of a break-glass case (masterpod 14.4.1): the old account whose keys were lost, the new account of the same type, the breakGlassTransfer's id, and when the finish filed it. */
export interface BreakGlassMove {
  accountId: string;
  accountIdTo: string;
  transactionId: string;
  accountType: string;
  createdAt: string;
}

/** One move as the recovery's finish files it (masterpod 14.4.1, /file-break-glass-moves): the old account, the new account of the same type, the breakGlassTransfer's id. */
export type BreakGlassMoveToFile = Pick<BreakGlassMove, 'accountId' | 'accountIdTo' | 'transactionId'>;

/** One event of the person's subset on a break-glass case (masterpod 14.4.1): scheduled (at, meetLink), decided ({}), sent ({}) or dismissed (reason only). */
export interface BreakGlassEvent {
  kind: 'scheduled' | 'decided' | 'sent' | 'dismissed' | string;
  details: Record<string, unknown>;
  createdAt: string;
}

/** A break-glass case as /list-my-break-glass-moves answers it (masterpod 14.4.1): the recovery case's id, a trade case's statuses, the count of attestor pods that signed, the moves in account order and the person's events. */
export interface BreakGlassCaseItem {
  caseId: string;
  status: AttestorCaseStatus;
  signOffs: number;
  moves: BreakGlassMove[];
  events: BreakGlassEvent[];
  createdAt: string;
  updatedAt: string;
}

/** The clear part of a note as /add-noted-transaction takes it (wallet spec 4.6): the ledger's facts and the encrypted private part, hex. */
export interface NoteFields {
  transactionId: string;
  accountId: string;
  otherAccountId: string | null;
  position: number;
  transactedAt: string;
  amount: string;
  sent: boolean;
  noteBlob: string;
}

/** One note as /list-noted-transactions answers it. */
export interface NotedTransactionItem extends NoteFields {
  noteId: string;
  createdAt: string;
  updatedAt: string;
}

/** The date range of /list-noted-transactions: ISO 8601, the start of the first day and the start of the day after the last. */
export interface NoteRange {
  from?: string;
  to?: string;
}

/** One message of a conversation with Joy as /ask-joy takes it (masterpod spec 30; 2026-11-24): who wrote it, the member (`user`) or Joy (`assistant`), and its text. Since 2026-11-26 (masterpod spec 37; wallet spec 4.23) the last message of a conversation, the member's new one, may carry `upload`: one picture that goes with it. */
export interface JoyMessage {
  role: 'user' | 'assistant';
  text: string;
  upload?: JoyUpload;
}

/** The picture that a member sends Joy with a message, as /ask-joy takes it on the member's new message (masterpod spec 37; wallet spec 4.23; 2026-11-26): the picture's type and its bytes as base64, the form in which a selfie and a chat room's picture travel. The wallet sends a JPEG that it has redrawn, at most 1,568 pixels wide and high. */
export interface JoyUpload {
  contentType: string;
  image: string;
}

/** How an answer of Joy's ended, as the last line of /ask-joy's answer says it (masterpod spec 30): `end`, an answer that ended by itself; `length`, cut off where the model reached its limit; `refused`, stopped by the safety check of Anthropic, the company whose model writes Joy's answers. Since 2026-11-25 (masterpod spec 36) that company is Anthropic or OpenAI, by a setting of the masterpod, and the wallet reads the three words the same way with either. With OpenAI, `refused` is an answer that OpenAI's filter stopped or that the model itself refused, and `length` is any other answer that was left unfinished. */
export type JoyStop = 'end' | 'length' | 'refused';

/** One web page that Joy used for an answer, as the last line of /ask-joy's answer names it (masterpod spec 32; wallet spec 4.20; 2026-11-24): the page's title, which is an empty text when the page gave none, and its address. */
export interface JoySource {
  title: string;
  url: string;
}

/** A picture that Joy had made for an answer, as one line of /ask-joy's answer brings it (masterpod spec 33; wallet spec 4.21; 2026-11-25): the picture's type (image/jpeg, image/png or image/webp), its bytes as base64, and the description that Joy wrote for it, 1 to 1,000 characters. */
export interface JoyPictureLine {
  type: string;
  data: string;
  description: string;
}


export interface CreateAnswer {
  anopodId: string;
  username: string;
  vouched: boolean;
  ephemeralExpiresAt: string;
  success: boolean;
}

export interface UnlockAnswer {
  anopodId: string;
  username: string;
  vouched: boolean;
  setupComplete: boolean;
  blob1: string | null;
  /** An added passkey's copy of the key blob key; null for the main passkey; an older masterpod sends no field. */
  wrappedKeyBlobKey?: string | null;
  chatPrivateKeyBlob: string | null;
  identityBlob: string | null;
  ephemeralExpiresAt: string;
}

/** One added passkey as /list-passkeys lists it and /add-passkey answers it (masterpod spec 19): the ids hex, createdAt ISO 8601. The wallet keys the passkey's name by passkeyId (settings.service). */
export interface AddedPasskeyItem {
  passkeyId: string;
  credentialId: string;
  createdAt: string;
}

/** What /list-passkeys answers (masterpod spec 19): the main passkey, the one on the anoPod's row, by its credential id alone, and the added ones, oldest first. */
export interface PasskeyList {
  main: { credentialId: string };
  added: AddedPasskeyItem[];
}

/** The body of /add-passkey (masterpod spec 19): the challenge of /challenge addPasskey, the WebAuthn JSON of the fresh tap of a passkey the anoPod has, the WebAuthn JSON of the new passkey's registration, and the new passkey's own copies of the encryption key (blob1) and of the key blob key, hex. */
export interface AddPasskeyBody {
  challenge: string;
  assertion: Record<string, unknown>;
  passkey: Record<string, unknown>;
  blob1: string;
  wrappedKeyBlobKey: string;
}

/** One email of a pod's security alerts as /list-alert-settings lists it (masterpod spec 25): emailId hex, the address in plain text, the language its emails are written in, confirmed once the six-digit code was typed back, createdAt ISO 8601, and removesAt, null or the moment the address comes off the list. */
export interface AlertEmailItem { emailId: string; email: string; language: 'en' | 'th'; confirmed: boolean; createdAt: string; removesAt: string | null }
/** One phone of a pod's security alerts as /list-alert-settings lists it (masterpod spec 25): phoneId hex; endpointHash, the SHA-256 of the phone's delivery address, hex, since the address itself is never answered; label, the kind of device (iphone, ipad, android, computer, other); createdAt ISO 8601; removesAt as for an email. */
export interface AlertPhoneItem { phoneId: string; endpointHash: string; label: string; createdAt: string; removesAt: string | null }
/** What /list-alert-settings answers (masterpod spec 25): the two lists, each oldest first; emailOn, false while the masterpod sends no email; pushPublicKey, the public half of the masterpod's key for the phones' delivery services as base64url, null while it sends no notification; the two limits; and removeMinutes, how long an email or a phone that was taken off still gets every alert. */
export interface AlertSettings { emails: AlertEmailItem[]; phones: AlertPhoneItem[]; emailOn: boolean; pushPublicKey: string | null; emailLimit: number; phoneLimit: number; removeMinutes: number }

export interface VouchRequestItem {
  vouchIdNumber: string;
  from: Profile;
  createdAt: string;
}

/** One thing a business pod can pay now (masterpod spec 40): a number of months, what it costs in millionths, and the date the pod would then be paid until. */
export interface LicenseOffer {
  months: number;
  amount: string;
  until: string;
}

/** One license payment of a business pod as the masterpod counted it (masterpod spec 40): the payment as the chain has it, and what it bought. `months` is 0 and both dates are null for a payment that bought nothing. */
export interface LicensePayment {
  transactionId: string;
  accountId: string;
  amount: string;
  createdAt: string | null;
  months: number;
  from: string | null;
  until: string | null;
}

/** What /check-business-license answers (masterpod spec 40; wallet spec 15). `checked` is false when the masterpod reached no validator in time: the rest is then the pod's row as it was, with no payments, and the page offers no payment. `active` says whether the pod is paid now, and `paidUntil` until when; null for a pod that has bought nothing. `price` is what one month costs today, in millionths, and `nextPrice` the next price of the masterpod's record with its first day, or null. `offers` are what can be paid at this moment, for 1 month, 2 months and so on, as many as fit; empty when none fits. `canAddFrom` is, for a pod to which no month can be added, the moment from which one can. `payments` are the pod's license payments, the newest first, at most 50. */
export interface BusinessLicense {
  checked: boolean;
  active: boolean;
  paidUntil: string | null;
  price: { amount: string; since: string } | null;
  nextPrice: { amount: string; from: string } | null;
  offers: LicenseOffer[];
  canAddFrom: string | null;
  payments: LicensePayment[];
}

/** One open request of /list-business-vouch-requests (masterpod spec 39.5; wallet spec 14.4): the business pod and its facts, when it asked, the personal anoPod it names, the first approval if there is one, and the last decline if there was one. */
export interface BusinessVouchRequestItem {
  anopodId: string;
  username: string;
  name: string;
  kind: 'solo' | 'registered';
  country: string;
  registrationNumber: string | null;
  createdAt: string;
  requestedAt: string;
  person: { anopodId: string; username: string; firstName: string; lastName: string };
  approvedBy: { anopodId: string; username: string; at: string } | null;
  declinedBefore: { username: string; at: string } | null;
}

/** A pay button of a business's site (masterpod spec 45; wallet spec 21): what a payment by it is for, in the business's words, and what one of it costs, millionths of an anos as a decimal string. */
export interface SitePayButton {
  buttonId: string;
  what: string;
  amount: string;
}

/** A payment on a business's site as the business is handed it (masterpod spec 45; wallet spec 21): the id of the payment's transfer, its running number, `state` ("processing" from the moment the payer's wallet told the masterpod, "complete" once three validators said that the transfer is written), the amount, what it is for, how many, whether it was made by a pay button, when it began and when it was complete, and `from`, the pod that paid. `what` is null for a payment by the open Pay whose payer typed nothing, and for one whose payer typed something while it is still processing: the payer's own words come with a payment that went through. */
export interface SitePaymentItem {
  transactionId: string;
  seq: number;
  state: 'processing' | 'complete';
  amount: string;
  what: string | null;
  quantity: number;
  byButton: boolean;
  createdAt: string;
  completedAt: string | null;
  from: { anopodId: string; username: string; firstName: string; lastName: string; business: boolean };
}

/** Everything a business's Payments page shows, as /list-site-payments answers it: the account the business picked to be paid into, or null; its pay buttons; and its payments, the newest first. */
export interface SitePayments {
  payTo: string | null;
  buttons: SitePayButton[];
  payments: SitePaymentItem[];
}

/** What the payer's wallet tells the masterpod before it sends a payment's transfer (/start-site-payment): the business, the transfer's id, the account it leaves, the account it arrives in and its amount, and either the pay button with the quantity and the button's words as the payment screen showed them, or, for the open Pay, the payer's own words, if any. */
export interface SitePaymentStart {
  anopodIdTo: string;
  transactionId: string;
  accountId: string;
  accountIdTo: string;
  amount: string;
  buttonId?: string;
  quantity?: number;
  what?: string;
}

/** A business pod's site as /list-sites and /get-site hand it out (masterpod spec 41.3; wallet spec 4.27; a personal site has a form of its own, PersonalSiteItem below): the business pod's id and username, the business's name, kind and country, when two moderators approved it, `anoCheck` (pending, and checked from `anoCheckedAt` on, which a report that a moderator upheld sets to three months after the moment it was upheld), `active` (whether its license is paid at this moment), the few lines the business wrote about itself, how many pods follow it and whether this pod does. It holds no registration number and no person behind the business. `anoCheckedAt` is null once the business is checked: a site hands that day out only while the business is pending. `approvedAt` and `anoCheck` are null only for a row that was changed by hand. */
export interface SiteItem {
  anopodId: string;
  username: string;
  name: string;
  kind: 'solo' | 'registered';
  country: string;
  approvedAt: string | null;
  anoCheck: 'pending' | 'checked' | null;
  anoCheckedAt: string | null;
  active: boolean;
  about: string;
  followers: number;
  following: boolean;
  /** The anos account that the business picked to be paid into (masterpod spec 45; wallet spec 21), or null while nobody can pay on the site: the business has picked none, or its license is not paid. A masterpod of before sends no such field. */
  payTo?: string | null;
  /** The business's pay buttons, in the order they were made; empty while nobody can pay on the site. A masterpod of before sends no such field. */
  payButtons?: SitePayButton[];
  /** For this pod's own site alone: what its page needs to add a video to a post (VideoLimits), or null while the masterpod has videos off. Nobody else's site has the field. */
  video?: VideoLimits | null;
}

/** A site as a row of /list-sites has it (masterpod spec 41.3): everything of a site but its few lines, which a list's page does not draw, and `video`, which /get-site alone hands out. */
export type SiteRow = Omit<SiteItem, 'about' | 'video'>;

/** A personal site as /get-site hands it out (masterpod spec 43.3; wallet spec 19): the personal anoPod's id and username, the person's own name, the kind, which is always "personal", when the site was made, the few lines its owner wrote, how many pods follow it, whether this pod does, and whether this pod has asked to and has no answer yet. `siteKey` is the site's secret wrapped to this pod's chat key, as hex: for the site's owner and for a follower, and null for everybody else. Only a wallet that opens it can read the site's posts (site-keys.service). */
export interface PersonalSiteItem {
  anopodId: string;
  username: string;
  name: string;
  kind: 'personal';
  createdAt: string;
  about: string;
  followers: number;
  following: boolean;
  requested: boolean;
  siteKey: string | null;
  /** For this pod's own site alone: what its page needs to add a video to a post (VideoLimits), or null while the masterpod has videos off. Nobody else's site has the field. */
  video?: VideoLimits | null;
}

/** A personal site as a row of /list-sites has it (masterpod spec 43.3): without its few lines, without a wrapped copy of its secret and without `video`. */
export type PersonalSiteRow = Omit<PersonalSiteItem, 'about' | 'siteKey' | 'video'>;

/** What /search-anopods is asked: the typed text, how many people and from which one on, and which list: the anoPods that can vouch (`canVouch`), or no business pod (`personal`). */
export interface AnopodsQuery {
  search: string;
  limit: number;
  offset: number;
  canVouch?: boolean;
  personal?: boolean;
}

/** What /list-sites takes (masterpod spec 41.3): a search word for the business's name or username, how many and from where, or `followed` for the sites this pod follows, which takes no search word. Since the personal sites (wallet spec 19.1) the Sites page asks with `followed` through listFollowedSites and with `personal` through listPersonalSites, and through listSites for the plain list of the businesses. */
export interface SitesQuery {
  search?: string;
  limit?: number;
  offset?: number;
  followed?: boolean;
}

/** One post of a site as /list-site-posts hands it out (masterpod spec 41.5): its id, its running number (a later post has a higher one, over all sites), its text, its pictures by their numbers with their sizes in pixels, when it was written and when its text was last changed. The bytes of a picture come by the picture's address (sitePictureSrc in ../sites). `takenDown` is true only in the list of the site's own pod, for a post that a moderator took down: it then has its text and no pictures. A post of a personal site (masterpod spec 43.5) comes with an empty `body` and with `sealed`, its text as ciphertext in base64; the wallet opens it into `body` (site-keys.service), and sets `unreadable` on a post that it could not open. Since the likes and comments (masterpod spec 44; wallet spec 20) a post also comes with `likes` and `comments`, how many like it and how many comments stand under it, replies among them, and with `liked`, whether this pod likes it; a masterpod of before sends none of the three, and a page then draws no likes and no comments. */
export interface SitePostItem {
  postId: string;
  seq: number;
  body: string;
  pictures: { number: number; width: number; height: number }[];
  createdAt: string;
  editedAt: string | null;
  takenDown: boolean;
  likes?: number;
  comments?: number;
  liked?: boolean;
  sealed?: string;
  unreadable?: boolean;
  /** For a post that is a live stream's (LiveStreamItem). */
  liveStream?: LiveStreamItem;
  /** For a post that has a video (PostVideo). Such a post has no pictures. */
  video?: PostVideo;
}

/** The video of a post, as /list-site-posts and /list-anobox hand it out with a post that has one: the video's id, how long it is in thousandths of a second, and its picture's width and height. The still picture comes by /get-video, and the video itself by a play (site-videos.service). */
export interface PostVideo {
  videoId: string;
  milliseconds: number;
  width: number;
  height: number;
}

/** The live stream of a post, as /list-site-posts and /list-anobox hand it out with a post that is a live stream's (the plan is forclaude/live-streams-plan-1.md): its id, when it started, when it ended or null while it runs, how many viewers the masterpod last counted, and how many different members watched, which is null while it runs. */
export interface LiveStreamItem {
  liveStreamId: string;
  startedAt: string;
  endedAt: string | null;
  watching: number;
  watched: number | null;
}

/** A running live stream whose post is in this pod's anoBox, as /check-anopod-status names it: the live stream and the site's pod. */
export interface LiveNow {
  liveStreamId: string;
  anopodId: string;
}

/** What /check-anopod-status answers of a live stream that the request named: when it ended, or null while it runs; how many viewers the masterpod last counted; how many different members watched, null while it runs; how many comments stand under its post, and the running number of the newest one that answers none, or null; and whether it has as many viewers as it takes. */
export interface LiveStreamNews {
  liveStreamId: string;
  endedAt: string | null;
  watching: number;
  watched: number | null;
  comments: number;
  newestComment: number | null;
  full: boolean;
}

/** What /start-live-stream answers: the live stream, its post and its start once it is announced, the media server's address, and the streamer's access token for that one live stream, which is good for about a minute. */
export interface LiveEntry {
  liveStreamId: string;
  postId: string | null;
  startedAt: string | null;
  url: string;
  token: string;
}

/** What /watch-live-stream answers: the live stream and its start, the id under which the streamer is in it, which is the site's pod id, the media server's address, and this pod's access token as a viewer, which is good for about a minute. */
export interface LiveWatchEntry {
  liveStreamId: string;
  startedAt: string;
  streamer: string;
  url: string;
  token: string;
}

/** One pod that asks to follow this pod's personal site, as /list-site-follow-requests hands it out (masterpod spec 43.4): the request's id, when it was sent, and who asks. For a business pod that asks, `firstName` is the business's name and `lastName` is empty. */
export interface SiteFollowRequestItem {
  requestId: string;
  createdAt: string;
  /** `business` says that a business pod asks: the site's followers page then says "Business" under its name. */
  from: { anopodId: string; username: string; firstName: string; lastName: string; business: boolean };
}

/** One follower of this pod's personal site, as /list-site-followers hands it out (masterpod spec 43.4), with the moment the owner approved it. */
export interface SiteFollowerItem {
  anopodId: string;
  username: string;
  firstName: string;
  lastName: string;
  /** True for a business pod that follows, as in a request. */
  business: boolean;
  since: string;
}

/** A personal site's secret as an answer carries it for this pod (masterpod spec 43): the site, and the secret wrapped to this pod's chat key, as hex. */
export interface SiteKeyItem {
  anopodId: string;
  siteKey: string;
}

/** One comment under a post as /list-site-comments hands it out (masterpod spec 44; wallet spec 20): its id, its running number (a later comment has a higher one), the comment it answers (`replyTo`, null for a comment that answers none; only the site's own pod writes a reply), when it was written, and who wrote it, as a profile names a pod: for a business pod `firstName` is the business's name and `lastName` is empty. Its text is `body` on a business's site, as it was typed. On a personal site it is `sealed`, ciphertext in base64 under the site's text key, which the wallet opens (site-keys.service). A sticker is a text that is a sticker's code and nothing else (../stickers). */
export interface SiteCommentItem {
  commentId: string;
  seq: number;
  replyTo: string | null;
  body?: string;
  sealed?: string;
  createdAt: string;
  from: { anopodId: string; username: string; firstName: string; lastName: string; business: boolean };
}

/** One post as /list-anobox hands it out (masterpod spec 42.3; wallet spec 4.28): what a site's own list has of a post (SitePostItem, without `takenDown`: a post that was taken down is in no anoBox), and with it the site the post is on: the business pod's id and username, the business's name, `anoCheck` as a site has it, and `following`, whether this pod follows that site at this moment. `canGoBack` says whether the post stands in this pod's anoBox once it is in no folder: this pod follows its site, and began to before the post was written. Both are true for every post of the anoBox's own list; in a folder's list they are false for a post of a site that this pod no longer follows, and `canGoBack` alone for one of a site it follows anew since after the post. Since the personal sites (masterpod spec 43.6; wallet spec 19) the site can be a person's: it then has `kind`, the one word "personal" (a business's site has no `kind` here), `name` is the person's own and `anoCheck` null. Such a post comes with an empty `body` and with `sealed`, its text as ciphertext, which the wallet opens into `body` (site-keys.service; `unreadable` when it could not). In a folder, a post of a personal site that this pod no longer follows comes with `locked`: without `sealed` and without its pictures. Since the likes and comments (masterpod spec 44; wallet spec 20) a post that this pod can open also comes with `likes`, `comments` and `liked`, as in a site's own list; a locked post has none of the three. */
export interface AnoBoxPostItem {
  postId: string;
  seq: number;
  body: string;
  pictures: { number: number; width: number; height: number }[];
  createdAt: string;
  editedAt: string | null;
  site: { anopodId: string; username: string; name: string; kind?: 'personal'; anoCheck: 'pending' | 'checked' | null; following: boolean };
  canGoBack: boolean;
  likes?: number;
  comments?: number;
  liked?: boolean;
  sealed?: string;
  locked?: boolean;
  unreadable?: boolean;
  /** For a post that is a live stream's and that this pod can open (LiveStreamItem). */
  liveStream?: LiveStreamItem;
  /** For a post that has a video and that this pod can open (PostVideo). */
  video?: PostVideo;
}

/** One folder of this pod's anoBox as /list-anobox-folders hands it out (masterpod spec 42.5): its id, its name, how many posts it holds that stand on their sites, and how many of those cannot go back to the anoBox: they would be gone with the folder. */
export interface AnoBoxFolderItem {
  folderId: string;
  name: string;
  posts: number;
  cannotGoBack: number;
}

/** One open report of /list-business-reports (masterpod spec 41.7; wallet spec 16.5): the report's id, when it was sent and its words; the business it is about, with the facts a moderator is handed (the registration number and the person behind the business among them), where its anoCheck stands, whether its license is paid, and how many reports about it were closed before; and the anoPod that sent it. */
export interface BusinessReportItem {
  reportId: string;
  createdAt: string;
  words: string;
  /** True when this moderator sent the report, or a business pod that this moderator is the person behind did: another moderator has to close it. */
  own: boolean;
  business: {
    anopodId: string;
    username: string;
    name: string;
    kind: 'solo' | 'registered';
    country: string;
    registrationNumber: string | null;
    anoCheck: 'pending' | 'checked' | null;
    anoCheckedAt: string | null;
    active: boolean;
    person: { anopodId: string; username: string; firstName: string; lastName: string } | null;
    earlier: { upheld: number; dismissed: number };
  };
  reporter: { anopodId: string; username: string; firstName: string; lastName: string };
}

/** The eight fields of /complete-setup (wallet spec 4.1). */
export interface SetupFields {
  blob1: string;
  blob2: string;
  backupCodePublicKey: string;
  backupCodePublicKeyPq: string;
  chatPublicKey: string;
  chatPublicKeyPq: string;
  chatPrivateKeyBlob: string;
  identityBlob: string;
}

export interface SecurityRecords {
  images: { imageId: string; type: number; contentType: string; image: string; keyId: string; createdAt: string }[];
  info: { infoId: string; type: number; info: string; keyId: string; createdAt: string }[];
}

export interface RoomMember {
  anopodId: string;
  username: string;
  /** The highest message position this member has seen in the room (2026-11-19, masterpod spec 21). Only an entry of a room's `members` carries it: the invited and a listing's owner do not, and a masterpod of before sends none. Since 2026-11-24 (masterpod spec 29) it is as old as the room's entry in the list, which comes anew only when the room's people or facts change; for the conversation that is open, the page's own read of /list-messages keeps it fresh (SeenItem). */
  seenPosition?: number;
}

/** The listing a room is about, as /list-chat-rooms gives it (2026-11-06): the quantity in millionths and the price per anos, decimal strings; the owner by id and username. */
export interface RoomListing {
  listingId: string;
  side: 'buy' | 'sell';
  quantity: string;
  currency: string;
  country: string;
  price: string;
  status: 'open' | 'closed';
  owner: RoomMember;
}

/** The kind of attestor case a chat room is about, as /list-chat-rooms gives it (2026-11-12): an assisted transfer case, an escrow dispute case or a recovery case. */
export type CaseKind = 'trade' | 'dispute' | 'recovery';

export interface RoomItem {
  chatRoomId: string;
  type: 'private' | 'public' | 'marketplace';
  name: string | null;
  /** When the room's picture was last set, null for a room without one (2026-11-22, masterpod spec 27). A masterpod of before sends no such field: a missing one reads as null. */
  pictureAt?: string | null;
  listingId: string | null;
  /** The listing the room is about (an old marketplace room, or a private room made with a listingId), null for the others. */
  listing: RoomListing | null;
  /** The attestor case the room is about (a private room made with a caseId) and its kind, null for the others (2026-11-12). A masterpod of before sends neither field: a missing one reads as null. */
  caseId: string | null;
  caseKind: CaseKind | null;
  creatorAnopodId: string;
  hpkeKey: string;
  members: RoomMember[];
  /** The people invited who have not answered yet, oldest first. */
  invited: RoomMember[];
  /** The room's newest message, null when it has none. Since 2026-11-24 (masterpod spec 31) it is that message as it stands now, never an edit or a delete (LastMessage). */
  lastMessage: LastMessage | null;
  /** The highest position of any row of the room, 0 for a room with none. Since 2026-11-24 (masterpod spec 31) it is above `lastMessage.position` whenever the room's newest row is an edit or a delete. */
  lastPosition: number;
  createdAt: string;
  /** The escrow trades that the masterpod holds for this chat: their transaction ids, the oldest first, each stored by the chat's seller before its transfer was sent (recordChatTrade). Only a marketplace chat, a private room about a listing, carries it. A missing one reads as none: every other room, and a masterpod of before. The pinned card shows a trade as the chat's only when its id is here, or is named by a message at or below `tradeTextUntil`. */
  trades?: string[];
  /** Up to which message position an id in a message's text still counts as a trade of this chat: the number the masterpod stored once, when it began to keep `trades`. A chat from before that keeps the trade its old messages name; no later message counts. Only a marketplace chat carries it, and it is the same number for all of them. A masterpod of before sends none, and the pinned card then counts every message. */
  tradeTextUntil?: number;
  /** The help request that the room is the help chat of (RoomHelp), null for every other room. A masterpod of before sends no such field: a missing one reads as null. */
  help?: RoomHelp | null;
  /** The video call that is running in the room (RoomCall), null for a room with none. A masterpod of before sends no such field: a missing one reads as null. */
  call?: RoomCall | null;
  /** The event that the room is the event room of (RoomEvent), null for every other room. A masterpod of before sends no such field: a missing one reads as null. */
  event?: RoomEvent | null;
}

/** What /list-chat-rooms hands out with an event room, which is the chat room of the people who are coming to an event: the event's id, its name, the moment for which it is set, and when it was cancelled and when it was over, each null while it is not. The masterpod writes that an event is over when the first video call of its room has ended. */
export interface RoomEvent {
  eventId: string;
  name: string;
  startsAt: string;
  cancelledAt: string | null;
  overAt: string | null;
}

/** An event as /list-events hands it out: its room, its name, the moment for which it is set and when it was made, its creator, how many people are coming, which is the members of its room without the creator, when its picture was last set (null for an event without one), whether its video call is running, whether this pod made it, and whether this pod is coming. */
export interface EventItem {
  eventId: string;
  chatRoomId: string;
  name: string;
  startsAt: string;
  createdAt: string;
  creator: { anopodId: string; username: string };
  coming: number;
  pictureAt: string | null;
  running: boolean;
  yours: boolean;
  youAreComing: boolean;
}

/** An event as /get-event hands it out, for its page: the list's fields, its description, whether its creator cancelled it, whether it is over, and `open`: whether it is on the list, so that a pod can still come. */
export interface EventDetail extends EventItem {
  description: string;
  cancelled: boolean;
  over: boolean;
  open: boolean;
}

/** The orders of the list of events: by the moment, the next one first; by when the event was made, the newest first; by how many people are coming, the most first. */
export type EventOrder = 'soonest' | 'newest' | 'people';

/** What /create-event and /update-event take of an event: its name, its description, and the moment for which it is set, in the form of toISOString. */
export interface EventFields {
  name: string;
  description: string;
  startsAt: string;
}

/** What /list-chat-rooms hands out with a room in which a video call is running: the call's id, the pod that started it and when. The pod that started it is in charge of the call while it runs. The masterpod writes the call when a member starts it and finds out by itself that it has ended, some seconds after the last person left it; it also writes the end when the person in charge ends the call for everybody. */
export interface RoomCall {
  callId: string;
  startedBy: string;
  startedAt: string;
}

/** What /start-chat-call and /join-chat-call answer: the call, the media server's address, and this pod's access token for that one call, which is good for about a minute. */
export interface CallEntry extends RoomCall {
  url: string;
  token: string;
}

/** What /list-chat-rooms hands out with a help chat: the help request that the room is the chat of, where it stands, and the member who asked, who is named here also once they have left the ended chat. `deletedAfter` is null while the help request is current; for an ended one it is the moment before which the masterpod deletes nothing of the chat. */
export interface RoomHelp {
  helpRequestId: string;
  status: 'current' | 'ended';
  member: { anopodId: string; username: string };
  deletedAfter: string | null;
}

/** A member's own help request as /request-help and /get-help-request answer it: pending, and then current, with the moderator who started the chat, the moment and the chat. The three are null while it is pending. An ended help request is not handed out here. */
export interface OwnHelpRequest {
  helpRequestId: string;
  status: 'pending' | 'current';
  askedAt: string;
  startedBy: { anopodId: string; username: string } | null;
  startedAt: string | null;
  chatRoomId: string | null;
}

/** One line of the moderators' list (/list-help-requests): the member who asked and when. A current line also has the moderator who started the chat, the moment, the chat, and `caller`: whether the moderator who reads the list is in the chat (member), has a help invite to it (invited) or neither. */
export interface HelpRequestLine {
  helpRequestId: string;
  anopodId: string;
  username: string;
  firstName: string;
  lastName: string;
  askedAt: string;
  startedBy?: { anopodId: string; username: string };
  startedAt?: string;
  chatRoomId?: string;
  caller?: 'member' | 'invited' | 'neither';
}

/** What /list-help-requests answers: for the pending and for the current help requests how many there are, and the oldest of each by the moment of asking, as many as the request's `limit`. */
export interface HelpRequestsAnswer {
  pending: { count: number; requests: HelpRequestLine[] };
  current: { count: number; requests: HelpRequestLine[] };
}

export interface InviteItem {
  inviteId: string;
  chatRoomId: string;
  type: string;
  name: string | null;
  /** The listing the room is about, null for a room without one (2026-11-06). */
  listingId: string | null;
  listing: RoomListing | null;
  /** The attestor case the room is about and its kind, null for a room without one (2026-11-12). A masterpod of before sends neither field: a missing one reads as null. */
  caseId: string | null;
  caseKind: CaseKind | null;
  from: Profile;
  createdAt: string;
}

export interface JoinRequestItem {
  joinRequestId: string;
  chatRoomId: string;
  from: Profile;
  createdAt: string;
}

/** The chat list as the wallet keeps it in memory (session.chatRooms): every room this pod is in, the invites to this pod and the join requests on its rooms. Until 2026-11-24 it was also the type of /list-chat-rooms' answer; that is RoomsRead now. */
export interface RoomsAnswer {
  rooms: RoomItem[];
  invites: InviteItem[];
  joinRequests: JoinRequestItem[];
}

/** A room of which only the newest message is new, as /list-chat-rooms sends it to a request with `since` (2026-11-24, masterpod spec 29): three fields, where a room that is sent whole is a RoomItem. */
export interface RoomNews {
  chatRoomId: string;
  lastMessage: LastMessage | null;
  lastPosition: number;
}

/**
 * What /list-chat-rooms answers (2026-11-24, masterpod spec 29; wallet spec
 * 4.17). `seq` is the number to send as the next `since`, and `counts` is how
 * many rooms, invites and join requests this pod has now; a masterpod of
 * before sends neither, and its answer is always the whole list. To a request
 * without `since` the three lists are whole. To a request with `since` they
 * hold only what changed after it: a room whole (a RoomItem) when its people
 * or its facts changed or a trade was recorded for it, the three fields (a
 * RoomNews) when only a message came, and the invites and join requests
 * written after it. An answer with the whole list also has `video`: what
 * this wallet has to know before it sends a video into a chat
 * (ChatVideoSettings), or null while the masterpod has videos off. An
 * answer to a request with `since` does not carry it, and neither does a
 * masterpod of before.
 */
export interface RoomsRead {
  seq?: number;
  counts?: { rooms: number; invites: number; joinRequests: number };
  rooms: (RoomItem | RoomNews)[];
  invites: InviteItem[];
  joinRequests: JoinRequestItem[];
  video?: ChatVideoSettings | null;
}

/** What /list-chat-rooms says about a video in a chat, with the whole chat list: `perDay`, how many videos a pod sends into posts and chats in any 24 hours; `maxFileBytes`, the most bytes of the file that the phone hands over for a picked video; and `maxSeconds`, the longest video in seconds. They are settings of the masterpod, the same for every pod. Whether this pod has sent its videos of 24 hours is answered by the start of an upload. */
export interface ChatVideoSettings {
  perDay: number;
  maxFileBytes: number;
  maxSeconds: number;
}

/** What /list-public-chat-rooms takes (2026-11-22, masterpod spec 26): a search word matched anywhere in the name, how many rooms, and from which row on. */
export interface PublicRoomsQuery {
  search?: string;
  limit?: number;
  offset?: number;
}

export interface PublicRoomItem {
  chatRoomId: string;
  name: string;
  /** When the room's picture was last set, null for a room without one (2026-11-22, masterpod spec 27). A masterpod of before sends no such field: a missing one reads as null. */
  pictureAt?: string | null;
  creator: Profile;
  memberCount: number;
  createdAt: string;
}

/**
 * One row of a room as /list-messages hands it out. Until 2026-11-24 every
 * row was a message. Since then (masterpod spec 31; wallet spec 4.19) a
 * row is a message, an edit or a delete: an edit carries a message's new
 * text, a delete carries none, and each names its message in
 * `targetMessageId`. A row comes without its ciphertext, `message` null,
 * once a later row of the room names the same message: a message that
 * was edited or deleted, an edit that a newer edit or a delete followed,
 * and every delete. A masterpod of before sends neither `kind` nor
 * `targetMessageId`, and a missing one reads as null: a message.
 */
export interface MessageItem {
  messageId: string;
  position: number;
  senderAnopodId: string;
  message: string | null;
  createdAt: string;
  kind?: 'edit' | 'delete' | null;
  targetMessageId?: string | null;
}

/**
 * A room's newest message as /list-chat-rooms gives it (2026-11-24,
 * masterpod spec 31; wallet spec 4.19): the message as it stands now,
 * never an edit or a delete. The id, the position, the sender and the time
 * are the message's own, so an edit or a delete moves none of them.
 * `message` is the newest edit's ciphertext for a message that was edited,
 * and null for one that was deleted. `editPosition` is the position of the
 * newest edit, null for a message that was never edited, and it stays what
 * it was when an edited message is deleted. `deleted` is true once a
 * delete names the message; a deleted newest message stays the room's
 * `lastMessage`. A masterpod of before sends neither of the two fields: a
 * missing `editPosition` reads as null and a missing `deleted` as false.
 */
export interface LastMessage {
  messageId: string;
  position: number;
  senderAnopodId: string;
  message: string | null;
  createdAt: string;
  editPosition?: number | null;
  deleted?: boolean;
}

/** The query of /list-messages: the messages after a position, or with `beforePosition` the newest `limit` below it, afterPosition then ignored. With `seenSince` (2026-11-24, masterpod spec 29) the answer also says which members' seen positions changed after that number: 0 asks for every member who has seen anything. */
export interface MessagesQuery {
  afterPosition?: number;
  beforePosition?: number;
  limit?: number;
  seenSince?: number;
}

/** How far one member of a room has read, as /list-messages answers it to a request with `seenSince` (2026-11-24, masterpod spec 29). */
export interface SeenItem {
  anopodId: string;
  seenPosition: number;
}

/** What /list-messages answers. `seen` and `seenSeq` come only to a request with `seenSince` (2026-11-24, masterpod spec 29): the members whose seen position changed after it, and the number to send as the next `seenSince`. A masterpod of before sends neither. */
export interface MessagesAnswer {
  messages: MessageItem[];
  seen?: SeenItem[];
  seenSeq?: number;
}

export interface ChatKeyItem {
  anopodId: string;
  chatPublicKey: string;
  chatPublicKeyPq: string;
}

/** The body of /create-listing: no room key since 2026-11-06, a listing has no room of its own. */
export interface ListingFields {
  side: 'buy' | 'sell';
  quantity: string;
  currency: string;
  country: string;
  price: string;
}

/** The body of /list-listings; `mine` restricts it to the caller's own listings and `status` takes `any` (2026-11-06). */
export interface ListingFilters {
  side?: string;
  currency?: string;
  country?: string;
  status?: 'open' | 'closed' | 'any';
  mine?: boolean;
  sortBy?: string;
  sortDirection?: string;
  limit?: number;
  offset?: number;
}

export interface ListingItem {
  listingId: string;
  /** The old marketplace room of a listing made before 2026-11-06, null since. */
  chatRoomId: string | null;
  owner: Profile;
  side: 'buy' | 'sell';
  quantity: string;
  currency: string;
  country: string;
  price: string;
  status: 'open' | 'closed';
  createdAt: string;
}

/** The body of /create-anos-account (wallet spec 4.4, and 4.11 since 2026-11-20): a new account brings both blobs, keyBlob, the one with both pairs, which the masterpod keeps, and firstKeyBlob, pair one alone, which it hands back to the wallet. */
export interface CreateAnosAccountBody {
  accountId: string;
  accountType: string;
  keyBlob: string;
  /** The account's first key blob, pair one alone (2026-11-20, masterpod spec 22). */
  firstKeyBlob: string;
  creation: { payload: object; signatures: Record<string, string | undefined> };
}

// --- level setup: DAO (masterpod spec 15) -------------------------------------

/** A proposal's status (masterpod 15.5): pending collects support, open takes votes, then accepted or rejected; expired missed its support and is hidden from the lists, its link still answered. */
export type DaoStatus = 'pending' | 'open' | 'accepted' | 'rejected' | 'expired';

/** The three lists of /list-dao-proposals; decided is accepted and rejected together. */
export type DaoListStatus = 'pending' | 'open' | 'decided';

/** The masterpod's dials (masterpod 15.7), answered with every list so the wallet's words carry the numbers: the votes a pod needs to post, the percent of all DAO votes that opens a vote, the percent of the votes cast that passes, the two stages' lengths in minutes. */
export interface DaoSettings {
  proposeMinVotes: number;
  proposalPercent: number;
  passPercent: number;
  pendingMinutes: number;
  voteMinutes: number;
}

/** The body of /list-dao-proposals: the list; a range, ISO 8601, `from` at or after and `to` before, on createdAt for pending and open and on decidedAt for decided; limit 1 to 100 (20); offset 0 or more (0). */
export interface DaoListFilters {
  status: DaoListStatus;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}

/**
 * One proposal as the lists answer it (masterpod 15.4). Weights, totals and
 * sums are votes, whole staked anos, as numbers; the times are ISO 8601, or
 * null until they happen (openedAt and voteClosesAt until the vote opens,
 * decidedAt until it closes or the proposal expires). `for` and `against`
 * are the live sums while open, the stored results once decided, 0 and 0 on
 * expired. `yourWeight` is the caller's votes in the proposal's current
 * snapshot, 0 meaning the pod can neither support nor vote on it.
 */
export interface DaoProposalItem {
  proposalId: string;
  title: string;
  status: DaoStatus;
  /** The username is null when the pod's row is gone. */
  proposer: { anopodId: string; username: string | null };
  createdAt: string;
  pendingUntil: string;
  openedAt: string | null;
  voteClosesAt: string | null;
  decidedAt: string | null;
  snapshotTotal: number;
  needed: number;
  support: number;
  for: number;
  against: number;
  yourWeight: number;
  yourSupport: boolean;
  yourVote: 'for' | 'against' | null;
}

/** What /get-dao-proposal answers: the item with the text. */
export type DaoProposal = DaoProposalItem & { body: string };

/** One row of /list-dao-votes: a support of the pending stage (every vote `for`) or a vote of the official stage; the wallet marks its own row by anopodId. */
export interface DaoVoteItem {
  anopodId: string;
  username: string | null;
  vote: 'for' | 'against';
  weight: number;
  createdAt: string;
}

// --- the moderator level (masterpod 12.4.4) ------------------------------------

/** One row of /list-recovery-cases: the case with its pod's names and the count of distinct approving pods. */
export interface RecoveryCaseItem {
  caseId: string;
  status: CaseStatus;
  lookupId: string;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  contactEmail: string | null;
  /** The contact phone (2026-11-12; masterpod 18). A masterpod of before sends none. */
  contactPhone?: string | null;
  approvals: number;
  createdAt: string;
  updatedAt: string;
}

/** One event as the moderators see it: the acting moderator's username and the details complete (masterpod 12.5). */
export interface CaseEvent {
  eventId: string;
  kind: string;
  anopodId: string | null;
  username: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

/** One share the keyholders posted to the case, without its bytes. */
export interface CaseShare {
  keyholderId: number;
  shareType: string;
  keyId: string;
  receivedAt: string;
}

/** The banker packet (masterpod 12.6): what the bankers' GUI takes to deliver the shares. */
export interface BankerPacket {
  lookupId: string;
  url: string;
  hybridKey: HybridPublicKey | null;
}

/** What a case page is told of a business pod (masterpod spec 39.10; wallet spec 14.3), beside the pod's profile: its kind, its country, its registration number (null for a business that a person runs as themselves), and `person`, the personal anoPod that two moderators approved for it (null while the pod is not approved). */
export interface BusinessCaseFacts {
  kind: 'solo' | 'registered';
  country: string;
  registrationNumber: string | null;
  person: { anopodId: string; username: string; firstName: string; lastName: string } | null;
}

/** What /get-recovery-case answers. `business` is null for a personal anoPod; an older masterpod sends no such field. */
export interface RecoveryCaseAnswer {
  case: { caseId: string; status: CaseStatus; lookupId: string; contactEmail: string | null; contactPhone?: string | null; createdAt: string; updatedAt: string };
  profile: Profile | null;
  business?: BusinessCaseFacts | null;
  events: CaseEvent[];
  shares: CaseShare[];
  bankerPacket: BankerPacket;
}

/** A sign-off's verdict. */
export type SignOffVerdict = 'approve' | 'reject';

/** The body of /sign-off-recovery-case: the signed message of masterpod 12.6 with its two signatures. */
export interface SignOffBody extends SignOffMessage {
  signatures: Signatures;
}

/** The preset reasons a case may be dismissed for (masterpod 12.4.4). */
export const DISMISS_REASONS = ['selfieMismatch', 'documentsMismatch', 'unknownLookupId', 'noShow', 'other'] as const;

export type DismissReason = (typeof DISMISS_REASONS)[number];

// --- the attestor level (masterpod 13.4) ------------------------------------------

/** The statuses of a trade or dispute case (masterpod 13.5): two review statuses, two final ones. */
export type AttestorCaseStatus = 'open' | 'inReview' | 'decided' | 'dismissed';

/** One attestor pod as /list-attestors answers it, with its chat public keys (hex; null when the pod has none). */
export interface AttestorItem {
  anopodId: string;
  username: string;
  firstName: string;
  lastName: string;
  chatPublicKey: string | null;
  chatPublicKeyPq: string | null;
}

/** One entry of /list-anos-account-profiles: the account's type and pod with the pod's profile; nulls for an account the masterpod does not know. */
export interface AccountProfileItem {
  accountId: string;
  accountType: string | null;
  anopodId: string | null;
  profile: Profile | null;
}

/** A party's names on a dispute row, null when the pod's row is gone. */
export interface PartyNames {
  username: string | null;
  firstName: string | null;
  lastName: string | null;
}

/** One row of /list-attestor-cases' trades. */
export interface TradeCaseItem {
  caseId: string;
  transactionId: string;
  accountId: string;
  status: AttestorCaseStatus;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  openedBy: string | null;
  signOffs: number;
  lookupIdShared: boolean;
  createdAt: string;
  updatedAt: string;
}

/** One row of /list-attestor-cases' disputes. */
export interface DisputeCaseItem {
  caseId: string;
  transactionId: string;
  accountId: string;
  accountIdTo: string;
  status: AttestorCaseStatus;
  seller: PartyNames;
  buyer: PartyNames;
  openedBy: string | null;
  signOffs: number;
  evidenceCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AttestorCasesAnswer {
  trades: TradeCaseItem[];
  disputes: DisputeCaseItem[];
}

/** What /get-trade-case answers: the row, the sender's profile and every event complete (the events' shape is CaseEvent). */
export interface TradeCaseAnswer {
  case: {
    caseId: string;
    transactionId: string;
    accountId: string;
    anopodId: string;
    openedBy: string;
    lookupId: string | null;
    status: AttestorCaseStatus;
    createdAt: string;
    updatedAt: string;
  };
  profile: Profile | null;
  /** A business pod's facts for the page when the sender is one (masterpod spec 39.10); null for a personal anoPod; an older masterpod sends no such field. */
  business?: BusinessCaseFacts | null;
  events: CaseEvent[];
}

/** One evidence row as the attestors see it: the ciphertext and the case-key wrap, null once the case is decided or dismissed. */
export interface DisputeEvidenceItem {
  evidenceId: string;
  anopodId: string;
  username: string | null;
  side: 'seller' | 'buyer';
  contentType: string;
  file: string;
  keyForCase: string | null;
  createdAt: string;
}

/** What /get-dispute-case answers: the row with the case key's public halves, both profiles, the caller's wrapped key, who holds one, the events and every evidence row. */
export interface DisputeCaseAnswer {
  case: {
    caseId: string;
    transactionId: string;
    accountId: string;
    accountIdTo: string;
    anopodId: string;
    anopodIdTo: string;
    disputedBy: string;
    openedBy: string;
    caseKey: HybridPublicKey;
    status: AttestorCaseStatus;
    createdAt: string;
    updatedAt: string;
  };
  seller: Profile | null;
  buyer: Profile | null;
  myKey: string | null;
  keyHolders: string[];
  events: CaseEvent[];
  evidence: DisputeEvidenceItem[];
}

/** The case secret wrapped to one attestor pod's chat key (CryptoService.wrapCaseSecret, hex). */
export interface CaseKeyWrap {
  anopodId: string;
  wrappedKey: string;
}

/** The body of /open-dispute-case: the escrow's ids, the case key's public halves and a wrap for every attestor pod. */
export interface OpenDisputeCaseBody {
  transactionId: string;
  accountId: string;
  accountIdTo: string;
  disputedBy: string;
  caseKey: HybridPublicKey;
  keys: CaseKeyWrap[];
}

/** One answer of a validator to a posted sign-off, as /mark-attestor-case-sent records it. */
export interface SentResult {
  signer: string;
  status: number;
  error?: string;
}

/** The preset reasons a trade or dispute case may be dismissed for (masterpod 13.4.4). */
export const ATTESTOR_DISMISS_REASONS = ['selfieMismatch', 'documentsMismatch', 'noShow', 'withdrawn', 'settled', 'other'] as const;

export type AttestorDismissReason = (typeof ATTESTOR_DISMISS_REASONS)[number];

// --- level attestor, the break-glass cases (masterpod 14.4.2, 2026-11-08) ----------

/** One move as /list-break-glass-cases answers it: a BreakGlassMove without its createdAt. */
export type BreakGlassListedMove = Omit<BreakGlassMove, 'createdAt'>;

/** One row of /list-break-glass-cases (masterpod 14.4.2): a recovery case seen by the attestors, with the recovered pod's names (null when its row is gone), the count of distinct attestor pods that signed and the moves in account order. */
export interface BreakGlassCaseRow {
  caseId: string;
  status: AttestorCaseStatus;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  signOffs: number;
  moves: BreakGlassListedMove[];
  createdAt: string;
  updatedAt: string;
}

/** One moderator approval of the recovery case, as /get-break-glass-case lists them: the approvalSigned recovery events in time order, the moderator's username (null when the pod's row is gone) and the time from the event's details. */
export interface BreakGlassApproval {
  username: string | null;
  signedAt: string | null;
}

/**
 * What /get-break-glass-case answers (masterpod 14.4.2): the case with the
 * recovery case's lookup id, status and approvals, the recovered pod's
 * profile with the public selfie, the moves in account order and every
 * attestor event complete (the events' shape is CaseEvent; an
 * attestationSigned event's details are { attestorId, attestations }, the
 * whole follow-up objects in move order, which the Send step posts).
 */
export interface BreakGlassCaseAnswer {
  case: {
    caseId: string;
    status: AttestorCaseStatus;
    lookupId: string | null;
    recoveryStatus: CaseStatus | null;
    approvals: BreakGlassApproval[];
    createdAt: string;
    updatedAt: string;
  };
  profile: Profile | null;
  /** A business pod's facts for the page (masterpod spec 39.10); null for a personal anoPod; an older masterpod sends no such field. */
  business?: BusinessCaseFacts | null;
  moves: BreakGlassMove[];
  events: CaseEvent[];
}

/** One entry of /sign-off-break-glass-case: a move's transaction id and the attestation follow-up on it, signed as the account page signs one. */
export interface BreakGlassAttestation {
  transactionId: string;
  attestation: FollowUp<AttestationPayload>;
}

/** The preset reasons a break-glass case may be dismissed for (masterpod 14.4.2): the trade case's six without settled. */
export const BREAK_GLASS_DISMISS_REASONS = ['selfieMismatch', 'documentsMismatch', 'noShow', 'withdrawn', 'other'] as const;

export type BreakGlassDismissReason = (typeof BREAK_GLASS_DISMISS_REASONS)[number];

// --- the person's side of a case (masterpod 13.4.5) ---------------------------------

export interface MyTradeCase {
  caseId: string;
  transactionId: string;
  accountId: string;
  status: AttestorCaseStatus;
  lookupIdShared: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MyDisputeCase {
  caseId: string;
  transactionId: string;
  accountId: string;
  accountIdTo: string;
  side: 'seller' | 'buyer';
  /** The attestors on the case, the one who opened it first (2026-11-12; masterpod 18), for the invite into the marketplace chat of the trade. A masterpod of before sends none: a missing list reads as an empty one. */
  attestors?: RoomMember[];
  status: AttestorCaseStatus;
  createdAt: string;
  updatedAt: string;
}

export interface MyCasesAnswer {
  trades: MyTradeCase[];
  disputes: MyDisputeCase[];
}

/** One event of the person's subset (masterpod 13.4.5): the kind, its named details and when; never an attestor's id, name or note. */
export interface MyCaseEvent {
  kind: string;
  details: Record<string, unknown>;
  createdAt: string;
}

/** One of the caller's own evidence rows: the ciphertext and the content key under the pod's encryption key (hex, 60 bytes). */
export interface MyEvidenceItem {
  evidenceId: string;
  contentType: string;
  file: string;
  keyForMe: string;
  createdAt: string;
}

/** What /get-my-case answers, by kind. */
export type MyCaseAnswer =
  | { kind: 'trade'; case: MyTradeCase; events: MyCaseEvent[] }
  | { kind: 'dispute'; case: MyDisputeCase & { caseKey: HybridPublicKey }; events: MyCaseEvent[]; evidence: MyEvidenceItem[] };

/** One new file of /add-dispute-evidence: the ciphertext (base64) with the content key under the pod's encryption key (hex, 60 bytes) and to the case key (hex, 1660 bytes). */
export interface EvidenceFile {
  contentType: string;
  file: string;
  keyForMe: string;
  keyForCase: string;
}

/** A file of the caller's from another case supplied again: its row and the content key wrapped to this case's key. */
export interface ExistingEvidence {
  evidenceId: string;
  keyForCase: string;
}

/** What /list-notifications takes (2026-11-25, masterpod spec 34), each field optional: `limit`, the most rows an answer holds (100 when it is not named); `since`, only the rows with a `seq` above it; `before`, only the rows with a `seq` below it; `kinds`, only rows of these kinds. A body never names both `since` and `before`. */
export interface NotificationsQuery {
  limit?: number;
  since?: number;
  before?: number;
  kinds?: string[];
}

/** What /list-keeper-tags answers: the pod's own tags as they were typed, the most used first, 100 at the most; `perUpload`, how many photos one upload takes, which the wallet holds itself; `perDay`, how many keepers a pod saves in any 24 hours, which the masterpod holds; `left`, how many the pod can still save now; `nextAt`, the moment at which it can save one more than that, null for a pod that saved none in the last 24 hours; and the masterpod's two limits for a photo's file, `maxPhotoBytes`, the most bytes, and `maxPhotoPixels`, the most pixels, width times height. `video` is what the page needs for a video keeper, and null while the masterpod has videos off: the page then shows no way to pick a video. A masterpod of before the videos sends no `video` at all. The photos' numbers count no video keeper. */
export interface KeeperTags {
  tags: string[];
  perUpload: number;
  perDay: number;
  left: number;
  nextAt: string | null;
  maxPhotoBytes: number;
  maxPhotoPixels: number;
  video?: VideoLimits | null;
}

/** What /list-keeper-tags says about video keepers: `perDay`, how many a pod saves in any 24 hours; `left`, how many the pod can still start now, counting the ones on their way; `nextAt`, the moment at which it can start one more, null while it can; `maxFileBytes`, the most bytes of the file that the phone hands over for a picked video; `partBytes`, how many bytes one part of an upload holds; and `maxSeconds`, the longest video in seconds. /get-site hands the owner of a site the same six numbers for a post's video: `perDay` is then how many videos a pod sends to posts and chats together in any 24 hours. */
export interface VideoLimits {
  perDay: number;
  left: number;
  nextAt: string | null;
  maxFileBytes: number;
  partBytes: number;
  maxSeconds: number;
}

/**
 * What the start of a video's upload says: the id that the wallet makes
 * for the video, 32 random bytes as hex; `purpose`, what the video is
 * for; `fileBytes`, the number of bytes of the file that the phone
 * handed over; and what the purpose asks for.
 *
 * `keeper`, a video keeper: the id is the keeper's id too, and with it go
 * the day and time the video was filmed, as for a photo (KeeperUpload),
 * and the member's tags. `stillMilliseconds` goes with it when the
 * member chose the moment of the video's still picture: that moment in
 * thousandths of a second from the video's start, a whole number. With
 * none named, the converting server takes the picture one second into
 * the video.
 *
 * `post`, the video of a post on this pod's own site: the post's text
 * goes with the start, because the masterpod writes the post by itself
 * when the video has been converted and checked. From a business pod
 * that is `body`, the text. From a personal anoPod it is `sealed`, the
 * text as ciphertext under the site's text key, as for any post of a
 * personal site, and `publicKey`, as hex, the public halves of the key
 * pair that the video is encrypted to (site-keys.service's videoPair).
 *
 * `chat`, a video that this pod sends into a chat that it is in:
 * `chatRoomId` names the chat, and `publicKey`, as hex, the public
 * halves of the key pair that the video is encrypted to, which this
 * wallet works out from the room's key and the video's id
 * (CryptoService.chatVideoPair). No message goes with the start: the
 * wallet sends the chat message itself when the file is whole.
 */
export type VideoUploadStart =
  | { uploadId: string; purpose: 'keeper'; fileBytes: number; takenAt: string; takenKnown: boolean; tags: string[]; stillMilliseconds?: number }
  | { uploadId: string; purpose: 'post'; fileBytes: number; body: string }
  | { uploadId: string; purpose: 'post'; fileBytes: number; sealed: string; publicKey: { p256: string; mlkem: string } }
  | { uploadId: string; purpose: 'chat'; fileBytes: number; chatRoomId: string; publicKey: { p256: string; mlkem: string } };

/** Where an upload of a video stands at the masterpod: `uploading` while parts are taken; `uploaded` when the file is whole and the video is converted and saved; `saved`; `refused`; and `ended` for an upload that was stopped before its file was whole. */
export type VideoState = 'uploading' | 'uploaded' | 'saved' | 'refused' | 'ended';

/** What /start-video-upload answers: where the upload stands, how many bytes of the file the masterpod has, which is the byte at which the next part begins, and how many bytes each part holds, the last one what is left. */
export interface VideoUploadStanding {
  uploadId: string;
  state: VideoState;
  received: number;
  partBytes: number;
}

/**
 * What /get-video answers. For a video keeper that is saved: the keeper
 * that it is, its bytes, its length in thousandths of a second, its
 * picture's width and height, and `head`, as base64, the 1,601 bytes
 * from which this wallet works the video's key out. For a post's video
 * that is saved: the post that it stands in in the place of a keeper;
 * `head`, which is null for a business site's video, which is not
 * encrypted; and `still`, as base64, the video's still picture, a JPEG
 * for a business site and for a personal site the JPEG encrypted under
 * the video's key. For an upload of this pod's own that is not saved:
 * how many bytes have arrived of how many, and for a refused one the
 * reason: `not a video`, `too long`, `failed`, or for a post's video
 * and a chat's `picture stopped: ` and the name of the rule under which
 * the picture check stopped one of its six pictures.
 *
 * For a chat's video that is saved, to a member of its chat:
 * `chatRoomId`, the chat that it was sent into, in the place of a
 * keeper or a post; `head`; and `still`, the still picture encrypted
 * under the video's key. For the upload of a chat's video that is not
 * saved, to another member of its chat: `state` and `chatRoomId` and no
 * more; to its sender what every upload of this pod's own has, and
 * `chatRoomId`.
 */
export type VideoStanding =
  | { videoId: string; state: 'saved'; keeperId: string; postId?: undefined; chatRoomId?: undefined; bytes: number; milliseconds: number; width: number; height: number; head: string }
  | { videoId: string; state: 'saved'; postId: string; keeperId?: undefined; chatRoomId?: undefined; bytes: number; milliseconds: number; width: number; height: number; head: string | null; still: string }
  | { videoId: string; state: 'saved'; chatRoomId: string; keeperId?: undefined; postId?: undefined; bytes: number; milliseconds: number; width: number; height: number; head: string; still: string }
  | { videoId: string; state: Exclude<VideoState, 'saved'>; received?: number; fileBytes?: number; reason?: string | null; chatRoomId?: string };

/** A category of anoCut's library, as /get-anocut hands it out: its id, and its name in English and in Thai. A music category also names its group, `mood` or `style`, under which the editor's page shows it. */
export interface AnoCutCategory {
  id: string;
  en: string;
  th: string;
  group?: string;
}

/** The numbers that the editor's page holds itself to, as /get-anocut names them: `videos`, how many videos an edit takes; `maxSeconds`, how long they may be together; `maxFileBytes`, the most bytes of one video's file; `partBytes`, how many bytes one part of an upload holds; `sentenceChars`, how many characters the sentence to Joy takes; and `musicCategories`, how many music categories a member taps at the most. */
export interface AnoCutLimits {
  videos: number;
  maxSeconds: number;
  maxFileBytes: number;
  partBytes: number;
  sentenceChars: number;
  musicCategories: number;
}

/** One video of an edit, as the masterpod lists it: its place, 1 to 5, in whose order the videos are joined; the number of bytes of the phone's file, and how many of them have arrived; and where it stands: `receiving` while parts are taken, `waiting` once the file is whole, `converting`, `done`, `refused`, with the reason `not a video` or `too long`, and `failed`. Once the video is read, its length in seconds and its picture's width and height. */
export interface AnoCutVideo {
  place: number;
  bytes: number;
  received: number;
  state: 'receiving' | 'waiting' | 'converting' | 'done' | 'refused' | 'failed';
  seconds: number | null;
  width: number | null;
  height: number | null;
  reason: string | null;
}

/** What a member clicked for an edit: cut the pauses; remove background noise; captions of what is said; music, as the ids of up to three music categories; and a face effect, as its id, or null for none. */
export interface AnoCutClicks {
  pauses: boolean;
  noise: boolean;
  captions: boolean;
  music: string[];
  face: string | null;
}

/** What the editing program says it made of an edit, which the editor's page words itself: the length of the joined videos and of the finished video, in seconds; how many pauses were cut and how many seconds they were together, null when none were asked for; `cuts`, the stretches that were cut because of the sentence, in seconds of the uploaded videos as joined; whether the noise was removed; `music`, null when no music was asked for, and otherwise whether a track was found and the ids of the asked categories that the taken track lacks; how many of each other thing were put in; and `leftOut`, one line for each thing that was asked for and not made, with what it was and why. */
export interface AnoCutMade {
  secondsIn: number;
  secondsOut: number;
  pauses: { count: number; seconds: number } | null;
  cuts: { from: number; to: number }[];
  noise: boolean;
  music: { found: boolean; missing: string[] } | null;
  face: number;
  stickers: number;
  overlays: number;
  texts: number;
  captions: number;
  looks: number;
  speeds: number;
  changes: number;
  leftOut: { kind: string; why: string }[];
}

/**
 * The pod's edit, as /get-anocut and /get-anocut-edit hand it out. A pod
 * has one edit at the most. `state` says where it stands: `uploading`,
 * while videos can be sent and taken out and the edit can be started;
 * `working`, from the start on, while nothing can be changed; `ready`;
 * and `failed`. With it: the videos, in the order of their places; the
 * clicks and the sentence that the edit was last started with, the
 * clicks null for an edit that was never started; while it is `working`,
 * `step`, which is `waiting`, with `before`, how many edits stand in
 * front of it, `reading`, `asking`, while Joy reads the sentence, or
 * `making`, and null when the editing server could not be asked; `joy`,
 * once the sentence was read: one sentence of the AI model's on what it
 * did and one on what it could not do, each null when there is none;
 * when it is `ready`, `made` (AnoCutMade) and `video`, the finished
 * video's bytes, its length in seconds and its picture's width and
 * height; and when it is `failed`, `why`: `failed`, the video could not
 * be made, which is also what an edit says whose sentence could not be
 * read, or `gone`, its files are no longer there.
 */
export interface AnoCutEdit {
  editId: string;
  state: 'uploading' | 'working' | 'ready' | 'failed';
  videos: AnoCutVideo[];
  clicks: AnoCutClicks | null;
  sentence: string;
  step: 'waiting' | 'reading' | 'asking' | 'making' | null;
  before: number | null;
  joy: { did: string | null; couldNot: string | null } | null;
  made: AnoCutMade | null;
  video: { bytes: number; seconds: number; width: number; height: number } | null;
  why: 'failed' | 'gone' | null;
}

/** What /get-anocut answers, which is what the editor's page needs when it opens: `sentences`, false while the masterpod cannot have a sentence read, and the page then shows no box for one; the page's numbers (AnoCutLimits); the categories of the library's face effects and of its music; and the pod's edit, or null when it has none. */
export interface AnoCutOpening {
  sentences: boolean;
  limits: AnoCutLimits;
  categories: { face: AnoCutCategory[]; music: AnoCutCategory[] };
  edit: AnoCutEdit | null;
}

/** A face effect, as /list-anocut-face-effects hands it out: its id, its name in English and in Thai, and its small picture, a WebP file as base64. */
export interface AnoCutFaceEffect {
  id: string;
  en: string;
  th: string;
  picture: string;
}

/** The three sizes in which a keeper is kept, by the names that /add-keeper and /get-keeper use: the small picture of the list, the picture of the keeper's own page, and the original. */
export type KeeperSize = 'thumbnail' | 'medium' | 'original';

/** What the signed request of /send-chat-photo says about one photo, whose JPEG travels beside it as bytes: the chat that the photo is sent into; the id that the wallet makes for the photo, 32 random bytes as hex; `publicKey`, the public halves of the key pair that the photo is encrypted to, which the wallet works out from the room's key and that id; `message`, the ciphertext of the message that the photo is sent with, as base64, as /send-message takes one; `photoBytes`, the JPEG's number of bytes, and `photoSha256`, the SHA-256 of those bytes as 64 small hex characters, which the masterpod holds the bytes against. */
export interface ChatPhotoUpload {
  chatRoomId: string;
  photoId: string;
  publicKey: { p256: string; mlkem: string };
  message: string;
  photoBytes: number;
  photoSha256: string;
}

/** What the signed request of /add-keeper says about one photo, whose file travels beside it as bytes: the id that the wallet makes for the keeper, 32 random bytes as hex; `photoBytes`, the file's number of bytes, and `photoSha256`, the SHA-256 of those bytes as 64 small hex characters, which the masterpod holds against the file that came, so that the request's two signatures cover the photo; the day and time the photo was taken, as the camera wrote them, YYYY-MM-DDTHH:MM:SS with no time zone, or the phone's own day and time when the file named none, which `takenKnown` tells; the place when the file named one; and the member's own tags, 10 at the most, each of 1 to 40 characters and each once. */
export interface KeeperUpload {
  keeperId: string;
  photoBytes: number;
  photoSha256: string;
  takenAt: string;
  takenKnown: boolean;
  place: { latitude: number; longitude: number } | null;
  tags: string[];
}

/** A keeper in a list or in a search's answer: its id, its day and time as /add-keeper took them, the member's tags, and its small picture, encrypted to the pod's own key, as base64. `thumbnail` is null when the bucket that the masterpod reads does not have the keeper's file. `videoMs` is a video keeper's length in thousandths of a second, and its pictures are the video's still picture; for a photo it is null, and a masterpod of before the videos sends none. */
export interface KeeperItem {
  keeperId: string;
  takenAt: string;
  takenKnown: boolean;
  tags: string[];
  videoMs?: number | null;
  thumbnail: string | null;
}

/** Where a page of /list-keepers ended: the answer hands it out as `next`, and the read of the keepers after it sends it back as `after`. */
export interface KeepersNext {
  takenAt: string;
  keeperId: string;
}

/** What /get-keeper answers: one size of one keeper, encrypted to the pod's own key, as base64, with the keeper's day, the member's tags and, for a video keeper, the video's length (`videoMs`, as in KeeperItem). */
export interface KeeperPicture {
  keeperId: string;
  size: KeeperSize;
  takenAt: string;
  takenKnown: boolean;
  tags: string[];
  videoMs?: number | null;
  picture: string;
}

/** What an answer of /search-keepers hands out as `more` while keepers are left to answer: the words, the days and the tags that the masterpod made of the sentence; `after`, how many keepers of its sorted list are behind the search; `rest`, the ids of the keepers that the AI server's model has read and that were not answered yet, in the sequence in which they are answered; and `unread`, whether the sorted list has keepers that the model has not read. A search that names only a time has nothing in `rest`. "Show more" sends it back as it came: this wallet reads none of its fields. */
export interface KeeperSearchMore {
  words: string;
  firstDay: string;
  lastDay: string;
  tags: string[];
  after: number;
  rest: string[];
  unread: boolean;
}

/** A circle of this pod's own, as /list-anoshare hands it out: its id; this pod's own copy of the circle's secret, encrypted to its chat keys, 1,725 bytes as hex, which an answer that was asked for without the copies leaves out; the circle's name as this wallet encrypted it, as base64, which the masterpod cannot read; how many people are in it; how many invitations to it are not answered yet; and when it was made. */
export interface AnoCircleItem {
  circleId: string;
  secret?: string;
  name: string;
  people: number;
  invited: number;
  createdAt: string;
}

/** What /list-anoshare answers, for the anoShare page: this pod's own circles, in the order in which they were made; the members who share keepers with this pod, the one who shared last first, each with how many keepers they share with it; the invitations to this pod that are not answered yet, the oldest first; how many people one circle takes, an invitation that is not answered counted; and how many circles a pod has at the most. No field names a circle of another member's. */
export interface AnoShareAnswer {
  circles: AnoCircleItem[];
  sharing: { owner: Profile; keepers: number }[];
  invites: { owner: Profile; invitedAt: string }[];
  places: number;
  circlesMax: number;
}

/** A person in a circle of this pod's own, or somebody who is invited to it: their profile, and `at`, when they came into the circle or, for an invitation, when they were invited. */
export interface AnoCirclePerson extends Profile {
  at: string;
}

/** What /list-anocircle-people answers when no `after` is sent: the first people in a circle of this pod's own and its first invitations that are not answered yet, 30 of each at the most, in the order of the usernames; how many there are of each in all; the username to ask on with, or null when the answer holds the last one; and how many places a circle has. */
export interface AnoCirclePeople {
  people: AnoCirclePerson[];
  peopleNext: string | null;
  peopleTotal: number;
  invites: AnoCirclePerson[];
  invitesNext: string | null;
  invitesTotal: number;
  places: number;
}

/** What /list-anocircle-people answers when `after` is sent: the next people, or with `invited` the next invitations that are not answered yet, and the username to ask on with. */
export interface AnoCircleMorePeople {
  people?: AnoCirclePerson[];
  peopleNext?: string | null;
  invites?: AnoCirclePerson[];
  invitesNext?: string | null;
}

/** What /get-keeper-heads answers: the head of each of a keeper's three sizes, the small picture, the 720-pixel size and the original, each the size's first 1,601 bytes as base64; and for a video keeper the head of its video, null for a photo. The wallet works out the key of each size from its head (CryptoService.keeperSizeKey), and the video's key from the video's head (videoKey). */
export interface KeeperHeads {
  keeperId: string;
  heads: string[];
  videoHead: string | null;
}

/** One circle of a request of /share-keeper: the circle's id, and the keeper's keys encrypted for that circle (CryptoService.sealKeeperKeys), as hex. */
export interface KeeperShare {
  circleId: string;
  keys: string;
}

/** What /share-keeper answers. For a photo, and for a video that is shared with a circle already: `shared`, one for each circle of the request, with the id under which the keeper is shared with it. For a video that was shared with no circle: `checking`, the masterpod is checking the video and shares it when that is done. */
export interface KeeperShared {
  keeperId: string;
  shared?: { circleId: string; sharedId: string }[];
  checking?: boolean;
}

/** What /list-keeper-circles answers for a keeper of this pod's own: the circles that it is shared with, each with the id under which it is shared there, when it was shared, and its numbers of likes and of comments in that circle; and `checking`, for a video that the masterpod is checking the ids of the circles that it will be shared with, null otherwise. */
export interface KeeperCircles {
  keeperId: string;
  shared: { circleId: string; sharedId: string; sharedAt: string; likes: number; comments: number }[];
  checking: string[] | null;
}

/** A keeper that is shared with one circle, as the masterpod hands it to the keeper's owner and to the people in that circle: the id under which it is shared there; the circle's id, which names no circle to a person in it; the keeper's id; when it was shared; the keeper's keys as the owner's wallet encrypted them for the circle, as hex; its numbers of likes and of comments in that circle; and the masterpod's running number, by which a list is read on. */
export interface SharedKeeperRow {
  sharedId: string;
  circleId: string;
  keeperId: string;
  sharedAt: string;
  keys: string;
  likes: number;
  comments: number;
  seq: number;
}

/** A shared keeper in a list: `videoMs` is a video keeper's length in thousandths of a second, null for a photo, and `thumbnail` is the keeper's small picture as it lies in its owner's file, encrypted, as base64, or null when the bucket that the masterpod reads does not have the file. An answer that was asked for without the small pictures has no field `thumbnail`. */
export interface SharedKeeperItem extends SharedKeeperRow {
  videoMs: number | null;
  thumbnail?: string | null;
}

/** What /list-shared-keepers answers: the member who shares, 30 shared keepers at the most, the one that was shared last first; `secrets`, this pod's own copy of the secret of each of that member's circles that it is in, by the circle's id, 1,725 bytes as hex, which an answer without the small pictures leaves out; how many keepers that member shares with this pod in all; and `next`, what the read of the keepers before these sends as `before`, null when no keeper is left. */
export interface SharedKeepersAnswer {
  owner: Profile;
  keepers: SharedKeeperItem[];
  secrets?: Record<string, string>;
  total: number;
  next: number | null;
}

/** What /get-shared-keeper answers: one size of one shared keeper as it lies in its owner's file, encrypted, as base64, with the keeper's owner, whether that is this pod, this pod's own copy of the circle's secret, 1,725 bytes as hex, and whether this pod likes the keeper. */
export interface SharedKeeperPicture extends SharedKeeperRow {
  owner: Profile;
  mine: boolean;
  secret: string;
  liked: boolean;
  videoMs: number | null;
  size: KeeperSize;
  picture: string;
}

/** A comment on a shared keeper as /list-shared-keeper-comments hands it out: its id, the masterpod's running number, the text as its writer's wallet encrypted it, as base64, when it was written, and who wrote it. */
export interface SharedKeeperComment {
  commentId: string;
  seq: number;
  sealed: string;
  createdAt: string;
  from: Profile;
}

/** A tool as /list-anotools answers it, for the anoTools screen: its id, its title, the name of its icon, which is one of the wallet's own, and the colour of the square behind the icon, by its name. For an anoCloudTool, which its owner uses together with the members whom they invite, `cloud` says whether the tool is this pod's own, its owner's username and how many people are in it; it is null for an ordinary anoTool. For a tool that was added from the anoStore, `store` names the folder of that tool of the anoStore, whose file icon.png is the added tool's picture; it is null for a tool that Joy made. */
export interface AnoToolItem {
  toolId: string;
  title: string;
  icon: string;
  colour: string;
  cloud: { mine: boolean; owner: string; people: number } | null;
  store: { folder: string } | null;
}

/** An invitation to an anoCloudTool as /list-anotools answers it: the tool's id, title, icon and colour; its owner, who invited this pod, and when; and what the wallet has to say before the person accepts: `script`, the tool has a script, and `ai`, some of its buttons ask an AI model. `store` is what it is for a tool (AnoToolItem): for a tool that its owner added from the anoStore the wallet shows the tool's own picture, and says before the person accepts that the tool is from the anoStore. */
export interface AnoCloudToolInvite {
  toolId: string;
  title: string;
  icon: string;
  colour: string;
  owner: Profile;
  invitedAt: string;
  script: boolean;
  ai: boolean;
  store: { folder: string } | null;
}

/** What a person agrees to before an anoCloudTool opens for them: that the tool's script runs on their devices, and that buttons of it send texts or photos to an AI company. */
export interface AnoCloudToolAgreed {
  script: boolean;
  ai: boolean;
}

/** What /get-anotool answers of an anoCloudTool beside the tool: whether it is this pod's own; its owner's username; the usernames of everybody in it, the owner's first; this pod's copy of the tool's secret, encrypted to its chat keys, 1,725 bytes as hex, which the masterpod cannot open; and `toolChanges`, how often the tool itself has been changed. Every press names that number, and is refused when the tool was changed since. */
export interface AnoCloudToolOpened {
  mine: boolean;
  owner: string;
  people: string[];
  secret: string;
  toolChanges: number;
}

/** What /get-anotool answers for a tool that opens: the tool whole; `layouts`, the names of its layouts; `typed`, this pod's rows of typed words; the masterpod's two limits for a photo's file; and `cloud`, null for an ordinary anoTool. */
export interface AnoToolOpened {
  toolId: string;
  tool: AnoTool;
  layouts: string[];
  typed: AnoToolTyped[];
  maxPhotoBytes: number;
  maxPhotoPixels: number;
  cloud: AnoCloudToolOpened | null;
}

/** What /get-anotool answers in the place of the tool when this pod has not agreed yet to something that an anoCloudTool of somebody else's has: what it has to agree to, the tool's title and its owner's username. */
export interface AnoCloudToolAsks {
  toolId: string;
  asks: AnoCloudToolAgreed;
  title: string;
  owner: string;
}

/** Where the data store of an added tool stands, as /get-anotool answers it: `open` is true while its records are rows at the masterpod, and for a tool that has saved nothing. For a closed one `blobId` and `head` are the id of its newest blob and that blob's head, 1,601 bytes as hex, from which the wallet works the blob's key out before it shows the tool (CryptoService.storeBlobKey); else both are null. `change` is the number of the data store's last change, `restores` how often an earlier save was restored, `bytes` how much it holds and `limit` how much it can hold. */
export interface AnoStoreData {
  open: boolean;
  change: number;
  restores: number;
  bytes: number;
  limit: number;
  blobId: string | null;
  head: string | null;
}

/** What /get-anotool answers for a tool that was added from the anoStore, in the place of AnoToolOpened: `store`, the tool of the anoStore that was added, with the name of its folder, which is the first part of the tool's own host name (AnoStoreService.origin), and its title as it is now; `data`, where the added tool's data store stands; and `cloud`, null for a tool that one member has alone, and for an anoCloudTool what AnoCloudToolOpened says but `toolChanges`: the masterpod counts no changes of an added tool. */
export interface AnoStoreOpened {
  toolId: string;
  store: { storeToolId: string; folder: string; title: string };
  data: AnoStoreData;
  cloud: Omit<AnoCloudToolOpened, 'toolChanges'> | null;
}

/** A tool of the anoStore as /list-anostore answers it: its id; the name of its folder, which is the first part of the host name under which its files are served, its picture being the file icon.png there (AnoStoreService.picture); its title; its one sentence; and whether its maker said that it is cloud enabled, which is that a member can add it as an anoCloudTool too. */
export interface AnoStoreTool {
  storeToolId: string;
  folder: string;
  title: string;
  sentence: string;
  cloudEnabled: boolean;
}

/** One tool of the anoStore as /get-anostore-tool answers it: what the list says of it, and `about`, the text of its about.md as its maker wrote it. The first three lines of that text are the title, the one sentence and whether the tool is cloud enabled, each in a fixed form. */
export interface AnoStoreToolAbout extends AnoStoreTool {
  about: string;
}

/** One earlier save of an added tool as /list-anostore-saves answers it: the id of the blob, the moment at which the masterpod made it, a text in the form of ISO 8601, in UTC, and the blob's head, 1,601 bytes as hex, from which the wallet works the blob's key out for a restore. */
export interface AnoStoreSave {
  blobId: string;
  madeAt: string;
  head: string;
}

/** One request of the page of an added tool to its data store, as /anostore-data takes it beside the tool's id: `do` says what, and with it comes what that takes (MasterpodApiService.anoStoreData). */
export interface AnoStoreRequest {
  do: 'get' | 'list' | 'find' | 'count' | 'load' | 'write' | 'changes';
  [taken: string]: unknown;
}

/** What /check-anopod-status answers of the anoCloudTool that the request names: how often the tool itself has been changed; the number of the last change of an entry that this pod can see, and of a document; and how many people are in the tool. For a tool that was added from the anoStore it also says `dataChange`, the number of the last change of the tool's data store, and `dataRestores`, how often an earlier save of it was restored. Null when the pod is not in it, or no longer. */
export interface AnoCloudToolNews {
  toolChanges: number;
  entriesChange: number;
  documentsChange: number;
  people: number;
  dataChange?: number;
  dataRestores?: number;
}

/** One person in an anoCloudTool as /list-anocloudtool-people answers them, with when they joined and whether they are its owner. */
export interface AnoCloudToolPerson extends Profile {
  joinedAt: string;
  owner: boolean;
}

/** What /list-anocloudtool-people answers: the tool's title; whether it is this pod's own; everybody in it, the owner first; for the owner the open invitations, the oldest first, and an empty list for anybody else; and how many places the tool has, an open invitation counted as one. */
export interface AnoCloudToolPeople {
  title: string;
  mine: boolean;
  people: AnoCloudToolPerson[];
  invites: (Profile & { invitedAt: string })[];
  places: number;
}

/** The keys of a new anoCloudTool, which this wallet made, as a message to Joy about it carries them, each as hex: the two public halves of the tool's own key pair, to which the masterpod encrypts its photos, 33 and 1,568 bytes; the SHA-256 of the key of its entries; and this pod's own copy of the tool's secret, 1,725 bytes. */
export interface AnoCloudToolKeys {
  photoKey: string;
  photoKeyPq: string;
  keySha256: string;
  secret: string;
}

/** One field of an anoTool: what one value of an entry is. `name` is what the page's boxes and a list's places carry, `label` is what the member reads, `kind` is text, number, day, choice or tags, and `choices` holds a choice field's choices and is empty for every other kind. In an anoCloudTool the kind can also be person, whose value is the username of somebody in the tool, and `who` says who sees the field: everybody, or the owner alone. The masterpod hands a person who is not the owner no field that is the owner's. */
export interface AnoToolField {
  name: string;
  label: string;
  kind: string;
  choices: string[];
  who?: 'everybody' | 'owner';
}

/** The row of one button of an anoTool's page: `name` is what the button carries in the page (data-button), `skill` is the anoSkill that the masterpod runs for it, and the fourteen other keys are that anoSkill's settings. A key that the anoSkill does not use is null, an empty list or false. The three anoSkills for entries use these: save_entry `form`, the form whose boxes are saved, and `keeps_form`; find_entries `list`, the list it fills, `form`, the form whose boxes are the filter, or null for no filter, and `sort_by` and `newest_first`, by which the masterpod puts the list in order; change_entries `list`, the list whose ticked entries it works on, and either `form`, whose boxes hold the new values, or `delete` true. The four anoSkills for documents use these: make_document `form`, whose boxes are the document's texts, `list`, whose ticked entries go with it, `layout`, the name of the layout that its documents are made with, or null when the member picks one in the form's list of layouts, `stays`, whether a finished document stays as it was made or follows later changes of its layout and its entries, and `keeps_form`; list_documents `list`, the list it fills; make_layout `form`, which holds the boxes description and name; save_picture `form`, which holds the photo box, and `picture`, the name under which the picture is kept. `keeps_form` true leaves the row's form as it is after the button's work; false, which a row of before these keys is taken as, empties it. A row of an anoCloudTool has two settings more: `who`, who may press it, everybody in the tool or its owner alone; and `entries`, whether it works on all entries or only on the ones that the person who presses it saved, or for a list of documents on the ones that they made. For the owner every button works on all. */
export interface AnoToolButton {
  name: string;
  skill: string;
  form: string | null;
  list: string | null;
  instruction: string | null;
  fills: string[];
  answer: string | null;
  web_search: boolean;
  with_photo: boolean;
  sort_by: string | null;
  newest_first: boolean;
  delete: boolean;
  layout: string | null;
  stays: boolean;
  picture: string | null;
  keeps_form: boolean;
  who?: 'everybody' | 'owner';
  entries?: 'all' | 'own';
}

/** An anoTool whole, in the one form in which a tool lies everywhere: its name, icon and colour, its two settings (`keeps`, one_year or no_end, and `full_photo`), its fields, one row for each button, its page as two texts, the HTML and the CSS, `script`, the tool's one script, JavaScript that Joy wrote for it, or an empty text for a tool that has none, and `libraries`, the names of the ready-made libraries that the script uses, an empty list for a tool that uses none. The wallet runs a script in the tool's frame and nowhere else, and before it the libraries, whose files are the wallet's own (anotool-frame.ts). */
export interface AnoTool {
  title: string;
  icon: string;
  colour: string;
  keeps: string;
  full_photo: boolean;
  fields: AnoToolField[];
  buttons: AnoToolButton[];
  html: string;
  css: string;
  script: string;
  libraries: string[];
}

/** One value of an entry of an anoTool on the wire: a text for a field of the kind text or choice; the digits as they were typed for a number, as a text; YYYY-MM-DD for a day; a list of texts for tags. */
export type AnoToolValue = string | string[];

/** One entry as a press of find_entries answers it: its id, the moment at which it was saved, as toISOString() writes one, the values that it holds, by the field's name, and `photo`, whether the entry holds a photo. In an anoCloudTool also `savedBy`, the username of whoever saved it; `changedBy` and `changedAt`, who changed it last and when, each null for an entry that nobody has changed; and `change`, the number of its last change, which a change or a delete of the entry names. */
export interface AnoToolEntry {
  entryId: string;
  savedAt: string;
  values: Record<string, AnoToolValue>;
  photo: boolean;
  savedBy?: string;
  changedBy?: string | null;
  changedAt?: string | null;
  change?: number;
}

/** What the answer of a search by a sentence hands out as `search` while entries are left to answer: the words and the days that the masterpod made of the sentence; `after`, how many entries of its sorted list are behind the search; `rest`, the ids of the entries that the masterpod has looked through and that were not answered yet, in the sequence in which they are answered; and `unread`, whether the sorted list has entries that it has not looked through. A search that names only a time has nothing in `rest`. "Show more" sends it back as it came: this wallet reads none of its fields. */
export interface AnoToolSearchMore {
  words: string;
  firstDay: string;
  lastDay: string;
  after: number;
  rest: string[];
  unread: boolean;
}

/** What a press of find_entries answers: one page of at most 30 entries; `found`, how many entries passed the filter in all; `sums`, for every number field of the tool the sum over all found entries, a number as a text; `kinds`, for each field that the press named how many different values the found entries have; and `more`, whether entries are left after this page. A search by a sentence answers in the same form: for a sentence with words to search by, `entries` are ten entries at the most, the ones whose photo the AI server's model named first, then the other entries that the masterpod looked through; for a sentence that names only a time, the entries of those days, 35 at the most; `found` is null, and `sums` and `kinds` are empty; `more` says whether entries are left to answer; and `search` is what "Show more" sends back, or null when none is left. In an anoCloudTool the answer of a press that is no search also has `lastChange`, the number of the last change of an entry that this pod can see, as the list holds it. */
export interface AnoToolFound {
  entries: AnoToolEntry[];
  found: number | null;
  sums: Record<string, string>;
  kinds: Record<string, number>;
  more: boolean;
  search?: AnoToolSearchMore | null;
  lastChange?: number;
}

/** What the signed request of a press of save_entry says about the entry's photo, whose picture travels beside it as bytes: the day and time the photo was taken, as the camera wrote them, YYYY-MM-DDTHH:MM:SS with no time zone, or the phone's own day and time when the file named none, which `takenKnown` tells; and the place when the file named one. */
export interface AnoToolPhoto {
  takenAt: string;
  takenKnown: boolean;
  place: { latitude: number; longitude: number } | null;
}

/** The two sizes of a tool's photo that the masterpod hands a wallet, by the names of a keeper's sizes: the small picture of a list and the picture of 720 pixels. The full photo is handed out by no route. */
export type AnoToolPhotoSize = 'thumbnail' | 'medium';

/** One row of an anoTool's typed words as /get-anotool hands it out: what stands in the boxes of one form of the tool's page, or which entries of one list are ticked, before a button was pressed. `kind` is form or list, `name` that form's or list's name, and `bytes` what this wallet encrypted, as base64: the masterpod cannot open it (CryptoService.openToolTyped). */
export interface AnoToolTyped {
  kind: 'form' | 'list';
  name: string;
  bytes: string;
}

/** One document of an anoTool as a press of list_documents answers it: its id, its title and the moment of its save, and in an anoCloudTool `savedBy`, the username of whoever made it. */
export interface AnoToolDocumentItem {
  documentId: string;
  title: string;
  savedAt: string;
  savedBy?: string;
}

/** What a press of list_documents answers: one page of at most 30 documents, the newest first, and `more`, whether documents are left after this page. In an anoCloudTool also `lastChange`, the number of the last change of a document that this pod can see, as the list holds it. */
export interface AnoToolDocuments {
  documents: AnoToolDocumentItem[];
  more: boolean;
  lastChange?: number;
}

/** A layout: what a document looks like, as HTML and CSS under a name. */
export interface AnoToolLayout {
  name: string;
  html: string;
  css: string;
}

/**
 * One document as /get-anotool-document answers it: its title; the
 * moments of its save and of its end, the second null for a document
 * with no end; `stays`, whether it stays as it was made; `boxes`, the
 * texts that the member typed, by the box's name; `list`, the name of
 * the list whose entries go with it, or null; `layout`, the document's
 * own copy for one that stays, and for one that follows the tool's
 * layout of that name as it is now; `entries`, in the document's order,
 * each with its id, the moment of its save, its values as a press of
 * find_entries hands them out, and whether it has a photo; `sums`, for
 * every number field of the tool its sum over those entries, a number
 * as a text; and `count`, how many entries those are. In an anoCloudTool
 * also `savedBy`, the username of whoever made it: they and the tool's
 * owner can delete it, and nobody else.
 */
export interface AnoToolDocument {
  documentId: string;
  title: string;
  savedBy?: string;
  savedAt: string;
  endsAt: string | null;
  stays: boolean;
  boxes: Record<string, string>;
  list: string | null;
  layout: AnoToolLayout;
  entries: AnoToolEntry[];
  sums: Record<string, string>;
  count: number;
}

/** What /download-anotool-document takes beside the tool and the document: the tool's key; for each entry of the document that has a photo, the key of the 720-pixel size of that photo; for each picture of the tool's own that the layout names, the key of its 720-pixel size; the phone's time zone by its name; and the wallet's language. Each key is 32 bytes as hex. */
export interface AnoToolDownload {
  toolId: string;
  documentId: string;
  toolKey: string;
  photoKeys: { entryId: string; key: string }[];
  pictureKeys: { name: string; key: string }[];
  timeZone: string;
  language: 'en' | 'th';
}

/** One picture of an anoTool's own as /get-anotool-pictures answers it: its name, its id, `thumbnail`, the small size as it lies in the picture's file, encrypted to the pod's own key, as base64, and `head`, the first 1,601 bytes of the encrypted 720-pixel size, as base64. Both are null for a picture whose file the masterpod's bucket does not have. */
export interface AnoToolPicture {
  name: string;
  pictureId: string;
  thumbnail: string | null;
  head: string | null;
}

/** One press of a button of an anoTool's page, as /press-anotool-button takes it: the tool, the name that the button carries in the page, and with them what the button's anoSkill takes. A press that carries a picture (a save with a photo, a question with a photo, a picture of the tool's own) names it by `photoBytes` and `photoSha256`, as a keeper's request names its photo (KeeperUpload), and the picture travels beside the signed request as bytes. A press of an anoSkill that reads or writes what the tool saved (save_entry, find_entries, change_entries, make_keeper, make_document, list_documents) also carries the tool's key, as 64 hex characters. A press of an anoSkill that asks an AI model (ask_small_model, ask_large_model), that makes a layout (make_layout) or that saves a picture of the tool's own (save_picture) carries no tool's key. */
export interface AnoToolPress {
  toolId: string;
  button: string;
  toolKey?: string;
  [taken: string]: unknown;
}

/** A pod's draft as /get-anotool-draft answers it: a tool that Joy made in the tool maker and that the member has not kept yet. `toolId` is the draft's own id and `title` its title. `changes` is null for a new tool, and for a draft that changes a kept tool that tool's id and title. `cloud` says that it is an anoCloudTool. `changedAt` is the moment of Joy's last change of the draft, and `endsAt` the moment at which the masterpod deletes it, 24 hours later; both are texts in the form of ISO 8601, in UTC. */
export interface AnoToolDraft {
  toolId: string;
  title: string;
  changes: { toolId: string; title: string } | null;
  cloud: boolean;
  changedAt: string;
  endsAt: string;
}

/** What keeping a draft that changes a kept tool does to what that tool saved, as /get-anotool-draft answers it: `fields`, the labels of the kept tool's fields whose values go out of sight, because the changed tool no longer has the field or has it with another kind; `entries`, how many entries the kept tool holds; `keeps`, how long the changed tool keeps things when that differs from the kept tool, null when it does not; `shown`, in an anoCloudTool the labels of the fields that its owner alone sees and that everybody in it would see with the change; and `opens`, what everybody in it would see all of with the change, where each person sees only their own now. */
export interface AnoToolDraftEffects {
  fields: string[];
  entries: number;
  keeps: 'one_year' | 'no_end' | null;
  shown: string[];
  opens: ('entries' | 'documents')[];
}

/**
 * Where a pod's last message in the tool maker stands, as
 * /get-tool-maker-message answers it. `messageId` is the id that the
 * wallet made for the message and sent with it, 32 hex characters.
 * `changes` and `cloud` say what the message is about: the id of the
 * kept tool that it is to change, or null for a new tool, and whether
 * that is an anoCloudTool. `state` is `working` while Joy's work on the
 * message is under way at the masterpod, `done` when her answer ended,
 * `failed` when it failed, or the masterpod's process that worked on it
 * has ended, and `stopped` when the member stopped it. `making` is true
 * once Joy has begun to hand a tool over, and `tool` when a hand-over
 * of this message was taken and the pod's draft is written. `answer` is
 * Joy's answer, encrypted to the pod's chat keys, as base64
 * (CryptoService.openToolMakerAnswer opens it); it is null while the
 * message is under way, and for a message whose process has ended.
 * `startedAt` is the moment at which the masterpod took the message and
 * `endedAt` the moment at which Joy's work ended, or null; both are
 * texts in the form of ISO 8601, in UTC.
 */
export interface ToolMakerMessage {
  messageId: string;
  changes: string | null;
  cloud: boolean;
  state: 'working' | 'done' | 'failed' | 'stopped';
  making: boolean;
  tool: boolean;
  answer: string | null;
  startedAt: string;
  endedAt: string | null;
}

/** Whether the pod can keep a new tool now, as /get-anotool-draft answers it, and why not: it holds its tools in all, `perPod` of them, or it has kept `perDay` tools in the last 24 hours, and `nextAt` is the moment at which the next one is free. A change of a kept tool can always be kept, whatever this says. */
export type AnoToolKeep = { can: true } | { can: false; reason: 'too many tools'; perPod: number } | { can: false; reason: 'too many tools today'; nextAt: string; perDay: number };

/** What /get-active-daily-users answers the analytics page: the current UTC day and the two days before it, the newest first, each with how many anoPods were active daily users on it, and the moment of the counting by the masterpod's clock. A day is written YYYY-MM-DD. */
export interface ActiveDailyUsersAnswer {
  days: { day: string; activeDailyUsers: number }[];
  countedAt: string;
}

/**
 * All HTTP calls to the masterpod live here, one method per route (the
 * keyholder test app's api.service.ts, base path /api/masterpod, the two
 * changed routes and the four new ones added, then the recovery routes of
 * masterpod 12.4, the attesting routes of masterpod 13.4, the wallet
 * memory routes of wallet spec 4.6 and 4.7 (2026-11-07), the break-glass
 * routes of masterpod 14.4 and the DAO routes of masterpod 15 (2026-11-08),
 * and after them the two passkey routes of masterpod 19 (2026-11-18) and
 * the report of how far a chat was read, /mark-messages-seen, of masterpod
 * 21 (2026-11-19), and the store of an account's first key blob,
 * /store-first-key-blob, of masterpod 22 (2026-11-20), and the eight
 * routes of a pod's security alerts of masterpod 25 (2026-11-21), and the
 * three routes of Joy, the wallet's AI, of masterpod 30 (2026-11-24); the read
 * of one listing, /get-listing, is of 2026-11-06),
 * so no page builds URLs or envelopes. The session service holds the session and signs.
 */
@Injectable({ providedIn: 'root' })
export class MasterpodApiService {
  private readonly log = inject(LogService);
  private readonly lang = inject(LanguageService);
  private readonly session = inject(SessionService);

  // --- level none ---------------------------------------------------------

  /** A challenge for `purpose`; openCase takes the anoPod id the keyholders named for the lookup id and answers that pod's username (masterpod 12.4.2, 2026-11-08). Since 2026-11-18 (masterpod spec 20) openCase may take the lookup id too: a case already open for it answers 409 case already open, and the answer carries the credential ids of the pod's passkeys. */
  challenge(purpose: ChallengePurpose, anopodId?: string, lookupId?: string): Promise<ApiResponse<ChallengeAnswer>> {
    const body: Record<string, unknown> = { purpose };
    if (anopodId !== undefined) body['anopodId'] = anopodId;
    if (lookupId !== undefined) body['lookupId'] = lookupId;
    return this.post('/challenge', body);
  }

  checkUsername(username: string, quiet = false): Promise<ApiResponse<{ username: string; available: boolean }>> {
    return this.post('/check-username', { username }, quiet);
  }

  createAnopod(envelope: Envelope): Promise<ApiResponse<CreateAnswer>> {
    return this.post('/create-anopod', envelope);
  }

  /** The id of the anoPod with this username (masterpod spec 39.7), asked with no login by the locked-out page of the business edition: a business pod's public ledger id holds the id of the person's personal anoPod, and the person types that anoPod's username. 404 username not found. */
  getAnopodId(username: string): Promise<ApiResponse<{ username: string; anopodId: string }>> {
    return this.post('/get-anopod-id', { username });
  }

  unlock(envelope: Envelope): Promise<ApiResponse<UnlockAnswer>> {
    return this.post('/unlock', envelope);
  }

  getAnosAccount(accountId: string): Promise<ApiResponse<{ accountId: string; anopodId: string; vouched: boolean }>> {
    return this.post('/get-anos-account', { accountId });
  }

  // --- recovery, the person's side (masterpod 12.4.2 and 12.4.3) ------------

  /** Signed by the ephemeral keys inside, like /create-anopod. */
  openRecoveryCase(envelope: Envelope): Promise<ApiResponse<OpenRecoveryCaseAnswer>> {
    return this.post('/open-recovery-case', envelope);
  }

  /** Signed by the ephemeral keys inside, like /unlock. */
  unlockRecoveryPod(envelope: Envelope): Promise<ApiResponse<UnlockRecoveryPodAnswer>> {
    return this.post('/unlock-recovery-pod', envelope);
  }

  /** Level recovery: the envelope comes from RecoveryService.sign('/get-recovery-pod', {}). */
  getRecoveryPod(envelope: Envelope, quiet = false): Promise<ApiResponse<RecoveryPodAnswer>> {
    return this.post('/get-recovery-pod', envelope, quiet);
  }

  /** The finish: { challenge, caseId, newBlob1 } signed by the backup code keys (CryptoService.backupCodeProof), level none. */
  recoverWithBackupCode(envelope: Envelope): Promise<ApiResponse<RecoverAnswer>> {
    return this.post('/recover-with-backup-code', envelope);
  }

  /** Level recovery: the envelope comes from RecoveryService.sign('/complete-recovery-case', {}). */
  completeRecoveryCase(envelope: Envelope): Promise<ApiResponse<{ caseId: string; status: 'completed' }>> {
    return this.post('/complete-recovery-case', envelope);
  }


  // --- level session ------------------------------------------------------

  /** The pod's status. With `anocloudtool`, the id of the anoCloudTool that is on the screen, the answer also says what is new in that tool (StatusAnswer.anocloudtool). With `live`, the site whose page is on the screen and the live streams whose posts are on it, the answer also says whether that site is live and what is new in those live streams (StatusAnswer.siteLive and liveStreams). */
  checkAnopodStatus(quiet = false, anocloudtool: string | null = null, live: { site: string | null; liveStreams: string[] } | null = null): Promise<ApiResponse<StatusAnswer>> {
    const body = {
      ...(anocloudtool === null ? {} : { anocloudtool }),
      ...(live === null || live.site === null ? {} : { site: live.site }),
      ...(live === null || live.liveStreams.length === 0 ? {} : { liveStreams: live.liveStreams }),
    };
    return this.signed('/check-anopod-status', body, quiet);
  }

  getAnopodProfile(anopodId: string, quiet = false): Promise<ApiResponse<Profile>> {
    return this.signed('/get-anopod-profile', { anopodId }, quiet);
  }

  searchUsernames(username: string): Promise<ApiResponse<Profile>> {
    return this.signed('/search-usernames', { username });
  }

  /** The anoPods whose name or username holds `search`, each as a profile with no selfie, in the masterpod's order: the username that is the search itself, then the names and usernames that begin with it, then the others. This pod's own anoPod is never among them. With `canVouch` they are the seeds and the super seeds, and a pod that is not vouched is answered too. Without it they are the anoPods that have finished their setup, and only a pod that has finished its own is answered: 403 anopod not vouched, 403 setup not complete. With `personal` no business pod is among them. 400 invalid search for fewer than two characters. */
  searchAnopods(query: AnopodsQuery, quiet = false): Promise<ApiResponse<{ anopods: Profile[] }>> {
    const body: Record<string, unknown> = { search: query.search, limit: query.limit, offset: query.offset };
    if (query.canVouch) body['canVouch'] = true;
    if (query.personal) body['personal'] = true;
    return this.signed('/search-anopods', body, quiet);
  }

  sendVouchRequest(anopodIdTo: string): Promise<ApiResponse<{ vouchIdNumber: string }>> {
    return this.signed('/send-vouch-request', { anopodIdTo });
  }

  /** A business pod asks the moderators to vouch for it (masterpod spec 39.4): `anopodId` is the personal anoPod of the person behind the business. 409 not a personal anopod with setup complete, 409 request already open, 409 already vouched. */
  requestBusinessVouch(anopodId: string): Promise<ApiResponse<{ anopodId: string; requestedAt: string }>> {
    return this.signed('/request-business-vouch', { anopodId });
  }

  /** A business pod's license as the License page shows it (masterpod spec 40; wallet spec 15). For this answer the masterpod reads the pod's payments from a validator and works out anew until when the pod is paid, so it is asked only when the License page opens, by its Refresh, right before its Pay box opens, and by the license service while a payment is waited for, once that payment has left the account's waiting list. 403 not a business pod. */
  checkBusinessLicense(quiet = false): Promise<ApiResponse<BusinessLicense>> {
    return this.signed('/check-business-license', {}, quiet);
  }

  // --- level setup: the sites of business pods (masterpod spec 41), the list of the personal sites, and what both kinds of site share (masterpod spec 43) ----------

  /** The sites of the business pods, the most followed first; `search` narrows them by the business's name or username. Since the personal sites every answer of /list-sites also says `ownPersonalSite` (masterpod spec 43.3): whether this pod is a personal anoPod that has made its site. A masterpod of before sends no such field. */
  listSites(query: SitesQuery = {}, quiet = false): Promise<ApiResponse<{ sites: SiteRow[]; ownPersonalSite?: boolean }>> {
    const body: Record<string, unknown> = {};
    if (query.search) body['search'] = query.search;
    if (query.limit !== undefined) body['limit'] = query.limit;
    if (query.offset) body['offset'] = query.offset;
    if (query.followed) body['followed'] = true;
    return this.signed('/list-sites', body, quiet);
  }

  /** The personal sites (masterpod spec 43.3), the most followed first; `search` narrows them by the person's name or username. It is /list-sites with `personal`. */
  listPersonalSites(query: { search?: string; limit?: number; offset?: number } = {}, quiet = false): Promise<ApiResponse<{ sites: PersonalSiteRow[]; ownPersonalSite?: boolean }>> {
    const body: Record<string, unknown> = { personal: true };
    if (query.search) body['search'] = query.search;
    if (query.limit !== undefined) body['limit'] = query.limit;
    if (query.offset) body['offset'] = query.offset;
    return this.signed('/list-sites', body, quiet);
  }

  /** The sites this pod follows, the one followed last first, in one read (masterpod spec 43.3): `sites`, the business sites; `personal`, the personal sites; and `requested`, the personal sites this pod has asked to follow and that have not answered. It is /list-sites with `followed`; `limit` holds for each of the three lists by itself. */
  listFollowedSites(limit: number, quiet = false): Promise<ApiResponse<{ sites: SiteRow[]; personal?: PersonalSiteRow[]; requested?: PersonalSiteRow[]; ownPersonalSite?: boolean }>> {
    return this.signed('/list-sites', { followed: true, limit }, quiet);
  }

  /** One site, by the id of its pod: a business pod's, or a personal anoPod's (masterpod spec 43.3), whose `kind` is "personal". 404 site not found for a pod that has no site: a business pod that has never paid a license, a personal anoPod that has made none, or no pod at all. */
  getSite(anopodId: string, quiet = false): Promise<ApiResponse<{ site: SiteItem | PersonalSiteItem }>> {
    return this.signed('/get-site', { anopodId }, quiet);
  }

  /** A site's posts, the newest first; with `before`, the number of a post, the ones older than it. The site's own pod is also handed the posts that a moderator took down. A personal site's posts (masterpod spec 43.5) are handed to its owner and its followers alone, each with `sealed`: 403 not a follower. */
  listSitePosts(anopodId: string, query: { before?: number; limit?: number } = {}, quiet = false): Promise<ApiResponse<{ posts: SitePostItem[] }>> {
    return this.signed('/list-site-posts', { anopodId, ...query }, quiet);
  }

  /** This pod follows the site from now on. Nobody is asked: a business site is public. Since the anoBox (masterpod spec 42) what the site posts from then on arrives in this pod's anoBox, and none of its earlier posts. 400 your own site. A personal site (masterpod spec 43.4) is not followed with this: 403 follow by request, and the wallet sends requestSiteFollow for one. */
  followSite(anopodId: string): Promise<ApiResponse<{ anopodId: string; following: boolean; followers: number }>> {
    return this.signed('/follow-site', { anopodId });
  }

  /** This pod no longer follows the site. Since the anoBox (masterpod spec 42) the site's posts are gone from this pod's anoBox with the follow, and a follow anew does not bring them back; a post that this pod moved into a folder stays there. The same request ends the follow of a personal site (masterpod spec 43.4): this pod's wrapped copy of the site's secret is deleted with it. */
  unfollowSite(anopodId: string): Promise<ApiResponse<{ anopodId: string; following: boolean; followers: number }>> {
    return this.signed('/unfollow-site', { anopodId });
  }

  /** A report about a business, in this pod's own words, to the moderators. 409 report already open: this pod has a report about that business that no moderator has closed yet. */
  reportBusiness(anopodId: string, words: string): Promise<ApiResponse<{ reportId: string }>> {
    return this.signed('/report-business', { anopodId, words });
  }

  /** The few lines a business writes about itself on its own site; an empty text takes them away. Only a business pod whose license is paid: 403 not a business pod, 403 license not paid. A personal anoPod that has made its site writes that site's few lines with the same request (masterpod spec 43.3): 403 no personal site. */
  setSiteAbout(about: string): Promise<ApiResponse<{ anopodId: string; about: string }>> {
    return this.signed('/set-site-about', { about });
  }

  /** A new post on this business pod's own site: a text and up to four pictures, each redrawn by the wallet first. With the masterpod's image scanner on, every picture is drawn again and judged before the post is stored: 422 picture <n> stopped: <rule>, 400 invalid picture <n>: ..., 503 picture check unavailable. 403 license not paid, 429 too many posts today. */
  createSitePost(body: string, pictures: Image[]): Promise<ApiResponse<{ postId: string; seq: number; createdAt: string }>> {
    return this.signed('/create-site-post', { body, pictures });
  }

  /** A new text for a post of this business pod's own site; its pictures stay. 404 post not found, 403 license not paid. */
  editSitePost(postId: string, body: string): Promise<ApiResponse<{ postId: string; editedAt: string }>> {
    return this.signed('/edit-site-post', { postId, body });
  }

  /** Deletes a post of this pod's own site: a business pod's, also while its license is not paid, or a personal site's (masterpod spec 43.5). 404 post not found. */
  deleteSitePost(postId: string): Promise<ApiResponse<{ postId: string; deleted: boolean }>> {
    return this.signed('/delete-site-post', { postId });
  }

  // --- level setup: the personal sites (masterpod spec 43) --------------------

  /** Makes this personal anoPod's site: the public halves of the site's key, and the site's secret wrapped to this pod's own chat key, both made by this wallet (site-keys.service). 403 not a personal anopod, 409 site already made, 400 invalid publicKey, 400 invalid siteKey. */
  createPersonalSite(publicKey: { x25519: string; mlkem: string }, siteKey: string): Promise<ApiResponse<{ anopodId: string }>> {
    return this.signed('/create-personal-site', { publicKey, siteKey });
  }

  /** Asks to follow a personal site. The request carries no key; the site's owner is notified, and approves or rejects. 404 site not found, 400 your own site, 409 already following, 409 request already open. */
  requestSiteFollow(anopodId: string): Promise<ApiResponse<{ requestId: string }>> {
    return this.signed('/request-site-follow', { anopodId });
  }

  /** The open requests to follow this pod's own personal site, the oldest first, 100 at the most, and `open`, how many there are in all. */
  listSiteFollowRequests(quiet = false): Promise<ApiResponse<{ open: number; requests: SiteFollowRequestItem[] }>> {
    return this.signed('/list-site-follow-requests', {}, quiet);
  }

  /** Approves a request to follow this pod's own site: `siteKey` is the site's secret wrapped to the chat key of the pod that asked, as hex, made by this wallet. The pod follows the site from then on. 404 request not found, 400 invalid siteKey, 409 already following. */
  approveSiteFollow(requestId: string, siteKey: string): Promise<ApiResponse<{ anopodId: string; followers: number }>> {
    return this.signed('/approve-site-follow', { requestId, siteKey });
  }

  /** Rejects a request to follow this pod's own site. The pod that asked is notified and can ask again. 404 request not found. */
  rejectSiteFollow(requestId: string): Promise<ApiResponse<{ anopodId: string }>> {
    return this.signed('/reject-site-follow', { requestId });
  }

  /** The pods that follow this pod's own personal site, the one approved last first. 403 no personal site. */
  listSiteFollowers(query: { limit?: number; offset?: number } = {}, quiet = false): Promise<ApiResponse<{ followers: SiteFollowerItem[] }>> {
    return this.signed('/list-site-followers', query, quiet);
  }

  /** Takes a follower out of this pod's own personal site: the masterpod deletes its follow and its wrapped copy of the site's secret, and hands it no post of the site any more. Nobody is notified. 404 not a follower, 403 no personal site. */
  removeSiteFollower(anopodId: string): Promise<ApiResponse<{ anopodId: string; removed: boolean; followers: number }>> {
    return this.signed('/remove-site-follower', { anopodId });
  }

  /** A new post on this pod's own personal site (masterpod spec 43.5): /create-site-post in a personal anoPod's form. `sealed` is the text as ciphertext in base64, made by this wallet under the site's text key; the pictures go in the clear, each redrawn by the wallet first, and the masterpod has each drawn again and judged and then encrypts it to the site's key. 403 no personal site, 400 invalid sealed, 400 empty post, 429 too many posts today, and the picture check's refusals as for a business's post. */
  createPersonalPost(sealed: string, pictures: Image[]): Promise<ApiResponse<{ postId: string; seq: number; createdAt: string }>> {
    return this.signed('/create-site-post', { sealed, pictures });
  }

  /** A new text for a post of this pod's own personal site: /edit-site-post in a personal anoPod's form, with the new text as ciphertext. Its pictures stay. 404 post not found. */
  editPersonalPost(postId: string, sealed: string): Promise<ApiResponse<{ postId: string; editedAt: string }>> {
    return this.signed('/edit-site-post', { postId, sealed });
  }

  // --- level setup: the likes and the comments of a site's posts (masterpod spec 44) ---

  /** This pod likes the post from now on; a pod that liked it already gets the same answer. `likes` is how many like the post then. Nobody is told. 404 post not found; 403 not a follower for a post of a personal site that this pod neither owns nor follows at that moment, as from each of the four below. */
  likeSitePost(postId: string): Promise<ApiResponse<{ postId: string; liked: boolean; likes: number }>> {
    return this.signed('/like-site-post', { postId });
  }

  /** This pod no longer likes the post; a pod that did not gets the same answer. */
  unlikeSitePost(postId: string): Promise<ApiResponse<{ postId: string; liked: boolean; likes: number }>> {
    return this.signed('/unlike-site-post', { postId });
  }

  /** The comments under a post: the newest comments that answer none, the newest first, each followed by the replies under it, the oldest first; with `before`, the running number of a comment, the ones older than it. `total` is how many comments stand under the post, replies among them. 404 post not found, 403 not a follower. A read that has no answer after SITE_COMMENTS_READ_TIMEOUT_MS comes back as not answered, status 0, so that the reads of comments which wait behind it get their turn. */
  listSiteComments(postId: string, query: { before?: number; limit?: number } = {}, quiet = false): Promise<ApiResponse<{ comments: SiteCommentItem[]; total: number }>> {
    return this.signed('/list-site-comments', { postId, ...query }, quiet, SITE_COMMENTS_READ_TIMEOUT_MS);
  }

  /** A new comment under a post: `body`, the text as it was typed, for a post of a business's site, and `sealed`, the text as ciphertext in base64 under the site's text key, for a post of a personal site. `replyTo` names the comment that this one answers, and only the site's own pod sends it. `comments` is how many comments stand under the post then. 400 empty comment, 403 not your site (a reply from a pod that is not the site's own), 403 license not paid (a business on its own site), 404 comment not found (the answered comment is gone), 429 too many comments today. */
  createSiteComment(postId: string, text: { body: string } | { sealed: string }, replyTo?: string): Promise<ApiResponse<{ commentId: string; seq: number; createdAt: string; comments: number }>> {
    return this.signed('/create-site-comment', { postId, ...text, ...(replyTo === undefined ? {} : { replyTo }) });
  }

  /** Deletes a comment that this pod wrote, or any comment on this pod's own site; the replies under it go with it. 404 comment not found, 403 not your comment. */
  deleteSiteComment(commentId: string): Promise<ApiResponse<{ commentId: string; deleted: boolean; comments: number }>> {
    return this.signed('/delete-site-comment', { commentId });
  }

  // --- level setup: paying on a business site (masterpod spec 45) ---------------

  /** A business pod picks the anos account it is paid into on its site, one of its own; null takes the pick away, and then nobody can pay there. 403 not a business pod, 404 account not found. */
  setSitePayAccount(accountId: string | null): Promise<ApiResponse<{ anopodId: string; payTo: string | null }>> {
    return this.signed('/set-site-pay-account', { accountId });
  }

  /** A business pod makes a pay button: what a payment by it is for and what one of it costs, millionths of an anos as a decimal string. `buttons` is the business's buttons as they then stand. 403 license not paid, 403 pay button limit reached. */
  createSitePayButton(what: string, amount: string): Promise<ApiResponse<{ buttonId: string; buttons: SitePayButton[] }>> {
    return this.signed('/create-site-pay-button', { what, amount });
  }

  /** New words and a new amount for one of this business pod's pay buttons. 403 license not paid, 404 pay button not found. */
  editSitePayButton(buttonId: string, what: string, amount: string): Promise<ApiResponse<{ buttonId: string; buttons: SitePayButton[] }>> {
    return this.signed('/edit-site-pay-button', { buttonId, what, amount });
  }

  /** Deletes one of this business pod's pay buttons, also while its license is not paid. 404 pay button not found. */
  deleteSitePayButton(buttonId: string): Promise<ApiResponse<{ buttonId: string; deleted: boolean; buttons: SitePayButton[] }>> {
    return this.signed('/delete-site-pay-button', { buttonId });
  }

  /** The payer's wallet tells the masterpod of a payment before it sends the payment's transfer to a validator: the masterpod writes the payment as processing, the business sees it from then on, and the answer is ready. Without that answer the wallet sends nothing. 404 site not found, 400 your own site, 403 business not active, 403 not your account, 403 not a spending account, 409 pay account changed, 409 pay button changed, 409 payment already started, 429 too many payments this hour. */
  startSitePayment(payment: SitePaymentStart): Promise<ApiResponse<{ ready: boolean }>> {
    return this.signed('/start-site-payment', payment, false, SITE_PAYMENT_START_TIMEOUT_MS);
  }

  /** The payer's wallet asks whether its payment is complete, once it has seen the payment's transfer in its account's history. For a payment that is still processing the masterpod asks three validators now, which can take some seconds, so the call has a time limit of its own; `checked` is false when fewer than three answered, and when the masterpod asked none: it asks about one payment once in a few seconds at the most, and in the payment's first ten minutes alone. When `checked` is true, `written` says what the three said: "none", not one of them has the transfer; "some", at least one has it and they do not all agree, as for a moment after every write; "before", it was written before the payment began. 404 payment not found. */
  confirmSitePayment(transactionId: string, quiet = false): Promise<ApiResponse<{ state: 'processing' | 'complete'; completedAt?: string; checked?: boolean; written?: 'none' | 'some' | 'before' }>> {
    return this.signed('/confirm-site-payment', { transactionId }, quiet, SITE_PAYMENT_CONFIRM_TIMEOUT_MS);
  }

  /** Everything a business pod's Payments page shows: the account it is paid into, its pay buttons, and its payments, the newest first; with `before`, the running number of a payment, the ones older than it. This read asks no validator. 403 not a business pod. */
  listSitePayments(query: { before?: number; limit?: number } = {}, quiet = false): Promise<ApiResponse<SitePayments>> {
    return this.signed('/list-site-payments', query, quiet);
  }

  // --- level setup: the anoBox (masterpod spec 42) ---------------------------

  /** The posts of this pod's anoBox, the newest first: what the sites it follows wrote since it began to follow each. With `folderId`, the posts this pod moved into that folder. With `before`, the number of a post, the ones older than it. `seenSeq` is this pod's mark: a post with a higher number arrived since the pod last opened its anoBox. `siteKeys` (masterpod spec 43.6) is this pod's wrapped copy of the secret of each personal site among the posts, once for a site; a caller hands the answer to site-keys.service, which opens those posts' texts. 404 folder not found. */
  listAnoBox(query: { folderId?: string; before?: number; limit?: number } = {}, quiet = false): Promise<ApiResponse<{ posts: AnoBoxPostItem[]; seenSeq: number; siteKeys: SiteKeyItem[] }>> {
    return this.signed('/list-anobox', query, quiet);
  }

  /** This pod has seen its anoBox up to the post with the number `upTo`: the masterpod raises the pod's mark, and answers the mark and how many new posts are left, 0 unless one arrived meanwhile. Always quiet: the anoBox page sends it by itself, after a read that brought a post above the mark. */
  markAnoBoxSeen(upTo: number): Promise<ApiResponse<{ seenSeq: number; anoBoxNew: number }>> {
    return this.signed('/mark-anobox-seen', { upTo }, true);
  }

  /** Moves a post that this pod holds, in its anoBox or in a folder, into the folder `folderId`, or, with null, back to the anoBox. 404 post not found, 404 folder not found, 409 post cannot go back for a post in a folder that does not stand in the anoBox by itself: this pod does not follow its site, or began to follow it only after the post was written. */
  moveAnoBoxPost(postId: string, folderId: string | null): Promise<ApiResponse<{ postId: string; folderId: string | null }>> {
    return this.signed('/move-anobox-post', { postId, folderId });
  }

  /** Deletes a post from this pod's anoBox, or from the folder it is in: it is in no list of this pod any more. The post stays on its site. 404 post not found. */
  deleteAnoBoxPost(postId: string): Promise<ApiResponse<{ postId: string; deleted: boolean }>> {
    return this.signed('/delete-anobox-post', { postId });
  }

  /** The folders of this pod's anoBox, by their names, each with how many posts it holds and how many of those cannot go back to the anoBox. */
  listAnoBoxFolders(quiet = false): Promise<ApiResponse<{ folders: AnoBoxFolderItem[] }>> {
    return this.signed('/list-anobox-folders', {}, quiet);
  }

  /** A new folder of this pod's anoBox. 400 invalid name, 409 folder name taken, 403 folder limit reached. */
  createAnoBoxFolder(name: string): Promise<ApiResponse<{ folderId: string; name: string }>> {
    return this.signed('/create-anobox-folder', { name });
  }

  /** A new name for a folder of this pod's anoBox. 404 folder not found, 400 invalid name, 409 folder name taken. */
  renameAnoBoxFolder(folderId: string, name: string): Promise<ApiResponse<{ folderId: string; name: string }>> {
    return this.signed('/rename-anobox-folder', { folderId, name });
  }

  /** Deletes a folder of this pod's anoBox. Its posts are in no folder any more: each is back in the anoBox, when this pod still follows its site since before the post. 404 folder not found. */
  deleteAnoBoxFolder(folderId: string): Promise<ApiResponse<{ folderId: string; deleted: boolean }>> {
    return this.signed('/delete-anobox-folder', { folderId });
  }

  /** /list-notifications (2026-11-25; wallet spec 4.22; masterpod spec 34). The wallet sends four bodies: { limit } for the first page, { since } every 5 seconds for the rows above that number, { limit, kinds } for the first page of a filter, and { limit, before }, with `kinds` under a filter, for the rows below that number. Every answer carries the pod's three numbers beside the rows; a masterpod of before knows `limit` alone and answers the rows alone. Until 2026-11-25 the wallet sent { unreadOnly: false } and got the newest 100. */
  listNotifications(query: NotificationsQuery = {}, quiet = false): Promise<ApiResponse<NotificationsAnswer>> {
    return this.signed('/list-notifications', query, quiet);
  }

  /** /mark-notifications-read with { upTo } (2026-11-25; wallet spec 4.22; masterpod spec 34): every unread notification of this pod whose `seq` is `upTo` or lower is marked read; the answer says how many were. Always quiet: the Notifications page sends it by itself, at its opening and when a row arrives on it. A masterpod of before answers 400 bad request shape. Until 2026-11-25 the wallet sent the ids of the rows to mark. */
  markNotificationsRead(upTo: number): Promise<ApiResponse<{ marked: number }>> {
    return this.signed('/mark-notifications-read', { upTo }, true);
  }

  // --- level vouched ------------------------------------------------------

  listVouchRequests(quiet = false): Promise<ApiResponse<{ requests: VouchRequestItem[] }>> {
    return this.signed('/list-vouch-requests', {}, quiet);
  }

  approveVouchRequest(vouchIdNumber: string): Promise<ApiResponse<{ vouchIdNumber: string; vouchedFor: string; nowVouched: boolean; nowSeed: boolean }>> {
    return this.signed('/approve-vouch-request', { vouchIdNumber });
  }

  declineVouchRequest(vouchIdNumber: string): Promise<ApiResponse<{ vouchIdNumber: string }>> {
    return this.signed('/decline-vouch-request', { vouchIdNumber });
  }

  completeSetup(fields: SetupFields): Promise<ApiResponse<{ anopodId: string; setupComplete: boolean }>> {
    return this.signed('/complete-setup', fields);
  }

  addToSecurityBucketOne(keyId: string, images: Image[]): Promise<ApiResponse<{ imageIds: string[] }>> {
    return this.signed('/add-to-security-bucket-one', { keyId, images });
  }

  addToSecurityBucketTwo(keyId: string, images: Image[], info: { info: string }[]): Promise<ApiResponse<{ imageIds: string[]; infoIds: string[] }>> {
    return this.signed('/add-to-security-bucket-two', { keyId, images, info });
  }

  listSecurityRecords(): Promise<ApiResponse<SecurityRecords>> {
    return this.signed('/list-security-records', {});
  }

  // --- level setup: chat --------------------------------------------------

  /** A room; `listingId` makes a private room about that listing (2026-11-06), `caseId` a private room about that attestor case, which only an appointed attestor can make (2026-11-12). */
  createChatRoom(type: 'private' | 'public', name: string | undefined, hpkeKey: string, listingId?: string, caseId?: string): Promise<ApiResponse<{ chatRoomId: string }>> {
    const body: Record<string, unknown> = type === 'public' ? { type, name, hpkeKey } : { type, hpkeKey };
    if (listingId !== undefined) body['listingId'] = listingId;
    if (caseId !== undefined) body['caseId'] = caseId;
    return this.signed('/create-chat-room', body);
  }

  inviteToChatRoom(chatRoomId: string, anopodIdTo: string, hpkeKey: string): Promise<ApiResponse<{ inviteId: string }>> {
    return this.signed('/invite-to-chat-room', { chatRoomId, anopodIdTo, hpkeKey });
  }

  acceptInvite(inviteId: string): Promise<ApiResponse<{ chatRoomId: string }>> {
    return this.signed('/accept-invite', { inviteId });
  }

  declineInvite(inviteId: string): Promise<ApiResponse<{ chatRoomId: string }>> {
    return this.signed('/decline-invite', { inviteId });
  }

  requestToJoin(chatRoomId: string): Promise<ApiResponse<{ joinRequestId: string }>> {
    return this.signed('/request-to-join', { chatRoomId });
  }

  approveJoin(joinRequestId: string, hpkeKey: string): Promise<ApiResponse<{ chatRoomId: string; anopodId: string }>> {
    return this.signed('/approve-join', { joinRequestId, hpkeKey });
  }

  declineJoin(joinRequestId: string): Promise<ApiResponse<{ chatRoomId: string; anopodId: string }>> {
    return this.signed('/decline-join', { joinRequestId });
  }

  leaveChatRoom(chatRoomId: string): Promise<ApiResponse<{ chatRoomId: string }>> {
    return this.signed('/leave-chat-room', { chatRoomId });
  }

  /** The chat list. Without `since` the whole list; with it (2026-11-24, masterpod spec 29) only what changed after that number, the `seq` of the answer the wallet last put into its list. A masterpod of before does not read `since` and answers the whole list. */
  listChatRooms(quiet = false, since?: number): Promise<ApiResponse<RoomsRead>> {
    return this.signed('/list-chat-rooms', since === undefined ? {} : { since }, quiet);
  }

  /** The public rooms, the ones with the most members first; `search` narrows them by name (2026-11-22, masterpod spec 26). A masterpod of before takes no search word and answers the newest first. */
  listPublicChatRooms(query: PublicRoomsQuery = {}, quiet = false): Promise<ApiResponse<{ rooms: PublicRoomItem[] }>> {
    const body: Record<string, unknown> = {};
    if (query.search) body['search'] = query.search;
    if (query.limit !== undefined) body['limit'] = query.limit;
    if (query.offset) body['offset'] = query.offset;
    return this.signed('/list-public-chat-rooms', body, quiet);
  }

  /** Gives a public room its picture, or another in place of the one it has; only the room's creator (2026-11-22, masterpod spec 27). The creator of an event room gives the event its picture in the same way, until the event has begun. */
  setChatRoomPicture(chatRoomId: string, picture: Image): Promise<ApiResponse<{ chatRoomId: string; pictureAt: string }>> {
    return this.signed('/set-chat-room-picture', { chatRoomId, picture });
  }

  /** A public room's picture (2026-11-22, masterpod spec 27), or an event room's, which is the event's. Quiet unless asked otherwise: the room pictures are read like the faces. */
  getChatRoomPicture(chatRoomId: string, quiet = true): Promise<ApiResponse<{ chatRoomId: string; picture: Image; pictureAt: string }>> {
    return this.signed('/get-chat-room-picture', { chatRoomId }, quiet);
  }

  /** The room's messages after a position (the poll), or with `beforePosition` the newest `limit` below it (opening a room, loading older ones). With `seenSince` in the query (2026-11-24, masterpod spec 29) the answer also carries the members' seen positions that changed after it. Since 2026-11-24 (masterpod spec 31) the answer holds every row of the room, the edits and the deletes among the messages (MessageItem), and the positions and `limit` count every row. Since 2026-11-25 (wallet spec 8.2, Chat) a room that the browser keeps a copy of is opened with the read after a position too: after the copy's highest position, with `limit` 100. Only a room without a copy, and one whose copy was dropped, opens with `beforePosition`. */
  listMessages(chatRoomId: string, query: MessagesQuery, quiet = false): Promise<ApiResponse<MessagesAnswer>> {
    return this.signed('/list-messages', { chatRoomId, ...query }, quiet);
  }

  sendMessage(chatRoomId: string, message: string): Promise<ApiResponse<{ messageId: string; position: number }>> {
    return this.signed('/send-message', { chatRoomId, message });
  }

  /**
   * Sends one photo into a chat, with the chat message that it is sent
   * with: 201 { messageId, position }, the message's id and its position
   * in the chat, or 200 with the same two when this pod has sent a photo
   * with that id into that chat already, which is how a photo that was
   * sent a second time is answered. The request is a form with two parts:
   * the signed request (ChatPhotoUpload), and `photo`, the wallet's JPEG
   * of the photo, as bytes. The masterpod has the redraw server draw the
   * JPEG again and the AI server judge it, encrypts the redrawn JPEG to
   * the public key that the request names and writes it with the
   * message, so the answer takes a second or more; `timeoutMs` is how
   * long the wallet waits for it, the photo's way up included. The
   * refusals: 400 invalid and the field's name; 409 photo id taken; 403
   * not a member; 409 chat closed, in a marketplace chat whose listing is
   * closed and in a help chat that has ended; 400 invalid photo, for
   * bytes that are not the ones that the signed request names and for
   * anything but a JPEG of at most 720 pixels a side and 600,000 bytes;
   * 429 too many photos, which carries `nextAt`, the moment at which the
   * pod can send one more, and `perDay`, how many it sends in 24 hours;
   * 422 picture stopped: and the name of the rule under which the picture
   * check stopped the photo; 503 picture check unavailable. A refused
   * photo writes nothing. A masterpod of before answers 404.
   */
  sendChatPhoto(photo: ChatPhotoUpload, jpeg: Blob, timeoutMs: number): Promise<ApiResponse<{ messageId: string; position: number }>> {
    return this.signedUpload('/send-chat-photo', photo, jpeg, timeoutMs);
  }

  /**
   * The photo that was sent with a chat message, by the message's id. The
   * answer is bytes and no JSON: the photo's id, 32 bytes, and behind it
   * the photo as the masterpod stores it, encrypted, which this wallet
   * decrypts with the photo's key pair (CryptoService.chatPhotoPair,
   * openChatPhoto). Only a pod that is a member of the photo's chat at
   * that moment is answered. 400 invalid messageId; 404 photo not found,
   * for a message that has no photo, for a message of a chat that this
   * pod is not in, and from a masterpod of before, which answers every
   * path that it does not know so. The Log gets the call only when it was
   * refused. `timeoutMs` is how long the wallet waits for the answer.
   */
  getChatPhoto(messageId: string, timeoutMs: number): Promise<ApiResponse<Uint8Array>> {
    const envelope = this.session.sign('/get-chat-photo', { messageId });
    if (!envelope) return Promise.resolve({ ok: false, status: 0, body: { error: this.lang.words().api.noSession } as unknown as Uint8Array });
    return this.log.postForBytes(`${BASE}/get-chat-photo`, envelope, timeoutMs);
  }

  /** Tells the masterpod that the escrow trade with this transaction id belongs to this marketplace chat. Only the chat's seller is taken, and the pinned card sends it after it has built the trade's transfer and before the transfer goes to a signing server or a validator: unless the answer is 201 or 200 the card sends nothing. 200 says that the chat holds the id already. Refused with 409 when another chat holds the id, since one trade stands on one chat, and when the chat holds 20 trades; with 403 for anybody but the chat's seller and for a room that is no private room about a listing. A masterpod of before answers 404. */
  recordChatTrade(chatRoomId: string, transactionId: string): Promise<ApiResponse<{ chatRoomId: string; transactionId: string }>> {
    return this.signed('/record-chat-trade', { chatRoomId, transactionId });
  }

  /** Tells the masterpod that the anos of a marketplace chat's trade were released, with the four values that the pinned card has just read from a validator: the id of the trade's transfer, its sending and its receiving account, and its amount in millionths. The masterpod asks three validators, which can take some seconds, so the call has a time limit of its own, and on three yeses it writes the points of the anoScore for the chat's two traders. `done` is true when the masterpod is done with the trade, whether it wrote points or the trade earns none: the card then asks no more. It is false while nothing is settled, and the card asks again at its next check. Only the chat's two traders are answered: 403 for anybody else, 404 for an id that no chat holds. A masterpod of before answers 404. The wallet shows nothing of the answer. */
  confirmChatTrade(transactionId: string, accountId: string, accountIdTo: string, amount: string): Promise<ApiResponse<{ done: boolean }>> {
    return this.signed('/confirm-chat-trade', { transactionId, accountId, accountIdTo, amount }, true, CHAT_TRADE_CONFIRM_TIMEOUT_MS);
  }

  /** Gives a message of this pod's own a new text (2026-11-24, masterpod spec 31; wallet spec 4.19): `message` is the new text's ciphertext, as for /send-message. The masterpod writes a new row that names the message and changes none; the answer is that row's id and position. Refused in a chat about a listing, an old marketplace room, a chat about an attestor case and a help chat (403), for another person's message (403), for a deleted one (409 message deleted) and more than 15 minutes after the message was sent (409 too late to edit). A masterpod of before answers 404. */
  editMessage(chatRoomId: string, messageId: string, message: string): Promise<ApiResponse<{ messageId: string; position: number }>> {
    return this.signed('/edit-message', { chatRoomId, messageId, message });
  }

  /** Deletes a message of this pod's own (2026-11-24, masterpod spec 31; wallet spec 4.19): the masterpod writes a new row that names the message and removes none; the answer is that row's id and position. Refused as /edit-message is, but at any time after the message was sent. A masterpod of before answers 404. */
  deleteMessage(chatRoomId: string, messageId: string): Promise<ApiResponse<{ messageId: string; position: number }>> {
    return this.signed('/delete-message', { chatRoomId, messageId });
  }

  /** Tells the masterpod how far this pod has read in a room (2026-11-19, masterpod spec 21). Always quiet: it is a report, not something the person did. A masterpod of before answers 404. */
  markMessagesSeen(chatRoomId: string, position: number): Promise<ApiResponse<{ chatRoomId: string; seenPosition: number }>> {
    return this.signed('/mark-messages-seen', { chatRoomId, position }, true);
  }

  /** The wallet's stickers, which a person sends in a chat or as a comment under a post of a site: every set in the order of the row of sets, each with its stickers in their order, each sticker with its number and its tags. Text only. Quiet unless asked otherwise: stickers.service reads it once after each login, and it is nothing the person did. What the answer holds is read by readStickerSets (../stickers), which trusts nothing in it. A masterpod of before answers 404. */
  listStickers(quiet = true): Promise<ApiResponse<unknown>> {
    return this.signed('/list-stickers', {}, quiet);
  }

  getChatPublicKeys(anopodIds: string[]): Promise<ApiResponse<{ keys: ChatKeyItem[] }>> {
    return this.signed('/get-chat-public-keys', { anopodIds });
  }

  // --- the help requests: a member asks the moderators for help -----------

  /** The member asks for help. The request carries nothing. 201 when the masterpod wrote the help request, 200 when the pod had one that was not ended, with that help request either way: so a second tap changes nothing. */
  requestHelp(): Promise<ApiResponse<{ helpRequest: OwnHelpRequest | null }>> {
    return this.signed('/request-help', {});
  }

  /** The pod's own help request that is not ended, or null. Quiet for the Help page's read of every 5 seconds. */
  getHelpRequest(quiet = false): Promise<ApiResponse<{ helpRequest: OwnHelpRequest | null }>> {
    return this.signed('/get-help-request', {}, quiet);
  }

  /** For a moderator: how many help requests are pending and how many are current, and the oldest `limit` of each, 100 at the most. 403 not a moderator. Quiet for the Help requests page's read of every 5 seconds. */
  listHelpRequests(limit: number, quiet = false): Promise<ApiResponse<HelpRequestsAnswer>> {
    return this.signed('/list-help-requests', { limit }, quiet);
  }

  /** For a moderator who is about to start the chat of a help request: the chat public keys of the member who asked and of every other pod on the moderator list. 404 help request not found, 403 your own help request, 409 help chat ended. */
  listHelpChatKeys(helpRequestId: string): Promise<ApiResponse<{ member: ChatKeyItem | null; moderators: ChatKeyItem[] }>> {
    return this.signed('/list-help-chat-keys', { helpRequestId });
  }

  /** Starts the chat of a pending help request: `keys` holds the new room key wrapped for this pod, for the member who asked and for every other pod on the moderator list, each once. 201 with the chat's id. 200 with the chat's id when this pod has started that chat already: nothing is written then, and the room key that this request carried is no chat's key. 409 help chat already started when another moderator started it, 409 moderator list changed when `keys` does not name exactly the people that the masterpod's list has at that moment, 409 help chat ended, 403 your own help request. */
  startHelpChat(helpRequestId: string, keys: { anopodId: string; hpkeKey: string }[]): Promise<ApiResponse<{ helpRequestId: string; chatRoomId: string }>> {
    return this.signed('/start-help-chat', { helpRequestId, keys });
  }

  /** A moderator who has a help invite joins the chat of a current help request. 200 with the chat's id, also for a moderator who is in the chat already. 409 help chat ended, 409 help chat not started, 404 no help invite. */
  joinHelpChat(helpRequestId: string): Promise<ApiResponse<{ helpRequestId: string; chatRoomId: string }>> {
    return this.signed('/join-help-chat', { helpRequestId });
  }

  /** Starts a video call in a chat with one person or a group chat; when a call is running there already, the answer is that call's, as for joinChatCall. In an event room only the event's creator starts one: 403 only the creator begins the event, and 409 event cancelled. 201 or 200 with the call, the media server's address and this pod's access token. 403 no calls in this chat, 403 taken out of this call (the person in charge of the running call took this pod out of it), 409 call full, 503 when calls are off or the media server gives no answer. */
  startChatCall(chatRoomId: string): Promise<ApiResponse<CallEntry>> {
    return this.signed('/start-chat-call', { chatRoomId });
  }

  /** Joins the video call that is running in a chat. 200 as for startChatCall. 403 taken out of this call (the person in charge of the call took this pod out of it), 404 call not found, 409 call ended, 409 call full, 503 when calls are off or the media server gives no answer. */
  joinChatCall(chatRoomId: string, callId: string): Promise<ApiResponse<CallEntry>> {
    return this.signed('/join-chat-call', { chatRoomId, callId });
  }

  /** The person in charge of a running video call, who is the pod that started it, takes the pod `anopodId` out of it: the masterpod refuses that pod the call from then on and has the media server put it out. 200 with the call and that pod, also for a pod that is not in the call. 403 not in charge of this call, 404 call not found, 409 call ended, 503 when calls are off or the media server gives no answer: the person may then still be in the call. */
  removeChatCallPerson(chatRoomId: string, callId: string, anopodId: string): Promise<ApiResponse<{ callId: string; anopodId: string }>> {
    return this.signed('/remove-chat-call-person', { chatRoomId, callId, anopodId });
  }

  /** The person in charge of a running video call turns off the microphone of the pod `anopodId`: the masterpod has the media server turn it off, and that person can turn it on again. 200 with the call and that pod. 403 not in charge of this call, 404 call not found, 409 call ended, 409 not in the call (that pod is not in the call, or sends no microphone's sound), 503 when calls are off or the media server gives no answer. */
  muteChatCallPerson(chatRoomId: string, callId: string, anopodId: string): Promise<ApiResponse<{ callId: string; anopodId: string }>> {
    return this.signed('/mute-chat-call-person', { chatRoomId, callId, anopodId });
  }

  /** The person in charge of a running video call ends it for everybody: the masterpod has the media server close the call, which puts everybody out, and writes the call's end. 200 with the call and when it ended. 403 not in charge of this call, 404 call not found, 409 call ended, 503 when calls are off or the media server gives no answer: the call then goes on. */
  endChatCall(chatRoomId: string, callId: string): Promise<ApiResponse<{ callId: string; endedAt: string }>> {
    return this.signed('/end-chat-call', { chatRoomId, callId });
  }

  /** The owner of a site starts a live stream on it; when the site has a running one, the answer is that one's, with a new access token: a streamer comes back that way. 201 or 200 with the live stream, the media server's address and the streamer's access token. 403 license not paid, 403 no personal site, 409 live stream ended (the site's running one was found gone at the media server; the next request starts a new one), 429 too many posts today, 503 when live streams are off or the media server gives no answer. */
  startLiveStream(): Promise<ApiResponse<LiveEntry>> {
    return this.signed('/start-live-stream', {});
  }

  /** The streamer's wallet asks the masterpod to write the live stream's post: `body`, the post's text as it was typed, on a business's site, and `sealed`, the text as ciphertext in base64 under the site's text key, on a personal site, also for an empty text. 201 with the post's id and the start. 409 streamer not connected while the media server does not have the streamer's picture or sound yet, 409 live stream ended, 429 too many posts today, 503. */
  announceLiveStream(liveStreamId: string, text: { body: string } | { sealed: string }): Promise<ApiResponse<{ postId: string; startedAt: string }>> {
    return this.signed('/announce-live-stream', { liveStreamId, ...text });
  }

  /** A viewer's wallet asks for a place in a live stream when its picture is about to start on this device. 200 with the media server's address and this pod's access token as a viewer. 403 not a follower, 404 live stream not found, 409 live stream ended, 409 live stream full, 503. */
  watchLiveStream(liveStreamId: string): Promise<ApiResponse<LiveWatchEntry>> {
    return this.signed('/watch-live-stream', { liveStreamId });
  }

  /** The streamer ends the live stream of this pod's own site. 200 with its end and how many different members watched, also for a live stream that has ended already. */
  endLiveStream(liveStreamId: string): Promise<ApiResponse<{ liveStreamId: string; endedAt: string; watched: number }>> {
    return this.signed('/end-live-stream', { liveStreamId });
  }

  /** A moderator ends the chat of a current help request. 200, also when it was ended already. 403 your own help request, 409 help chat not started. */
  endHelpChat(helpRequestId: string): Promise<ApiResponse<{ helpRequestId: string; status: 'ended' }>> {
    return this.signed('/end-help-chat', { helpRequestId });
  }

  // --- level setup: marketplace -------------------------------------------

  createListing(fields: ListingFields): Promise<ApiResponse<{ listingId: string; chatRoomId: string | null }>> {
    return this.signed('/create-listing', fields);
  }

  closeListing(listingId: string): Promise<ApiResponse<{ listingId: string; status: string }>> {
    return this.signed('/close-listing', { listingId });
  }

  listListings(filters: ListingFilters): Promise<ApiResponse<{ listings: ListingItem[] }>> {
    return this.signed('/list-listings', filters);
  }

  /** One listing, open or closed, in the list's form (2026-11-06). */
  getListing(listingId: string): Promise<ApiResponse<{ listing: ListingItem }>> {
    return this.signed('/get-listing', { listingId });
  }

  // --- level setup: events -------------------------------------------------

  /** Makes an event with its event room. `roomKey` is the room's key itself, hex, which the masterpod keeps so that it can hand it to whoever comes; `hpkeKey` is that key wrapped for this pod, as for every room that a pod makes. 201 with the event's id and its room's. 403 event limit reached at ten events on the list. */
  createEvent(fields: EventFields, roomKey: string, hpkeKey: string): Promise<ApiResponse<{ eventId: string; chatRoomId: string }>> {
    return this.signed('/create-event', { ...fields, roomKey, hpkeKey });
  }

  /** The creator gives an event another name, description and moment, until it has begun. `moved` says that the moment is another one: the people who are coming were told. 403 not your event, 403 event limit reached, 409 event cancelled, 409 event begun, 409 event over. */
  updateEvent(eventId: string, fields: EventFields): Promise<ApiResponse<{ eventId: string; moved: boolean }>> {
    return this.signed('/update-event', { eventId, ...fields });
  }

  /** The creator cancels an event, until it has begun. The refusals of updateEvent. */
  cancelEvent(eventId: string): Promise<ApiResponse<{ eventId: string }>> {
    return this.signed('/cancel-event', { eventId });
  }

  /** The events that are on the list, at most `limit` from `offset` on, in one of the three orders; those whose video call is running come first in each. With `mine`, the events that this pod made or is coming to. */
  listEvents(query: { order: EventOrder; mine: boolean; limit: number; offset: number }, quiet = false): Promise<ApiResponse<{ events: EventItem[] }>> {
    return this.signed('/list-events', query, quiet);
  }

  /** One event with its description, also a cancelled one and one that is over. 404 event not found. */
  getEvent(eventId: string, quiet = false): Promise<ApiResponse<{ event: EventDetail }>> {
    return this.signed('/get-event', { eventId }, quiet);
  }

  /** The key of an event room itself, hex, for a pod that wants to come while the event is on the list. 409 event cancelled, 409 event over. */
  getEventRoomKey(eventId: string): Promise<ApiResponse<{ eventId: string; chatRoomId: string; roomKey: string }>> {
    return this.signed('/get-event-room-key', { eventId });
  }

  /** This pod comes to an event: it is written into the event room, with the room's key wrapped for it by this wallet. 409 already a member, and the refusals of getEventRoomKey. */
  joinEvent(eventId: string, hpkeKey: string): Promise<ApiResponse<{ eventId: string; chatRoomId: string }>> {
    return this.signed('/join-event', { eventId, hpkeKey });
  }

  // --- level setup: anos accounts (wallet spec 4.4) -------------------------

  createAnosAccount(body: CreateAnosAccountBody): Promise<ApiResponse<{ accountId: string }>> {
    return this.signed('/create-anos-account', body);
  }

  markAnosAccountSubmitted(accountId: string): Promise<ApiResponse<{ accountId: string; submittedAt: string }>> {
    return this.signed('/mark-anos-account-submitted', { accountId });
  }

  /** firstKeyBlobs: true tells the masterpod that this page can open a first key blob (2026-11-20, masterpod spec 22: the old page guard); an older masterpod ignores it. */
  listAnosAccounts(quiet = false): Promise<ApiResponse<{ accounts: AnosAccountListItem[] }>> {
    return this.signed('/list-anos-accounts', { firstKeyBlobs: true }, quiet);
  }

  /** The first key blob of an account that has none yet (2026-11-20, masterpod spec 22): sent by the login (unlock.ts), quietly. 409 when the account has one already. */
  storeFirstKeyBlob(accountId: string, firstKeyBlob: string): Promise<ApiResponse<{ accountId: string }>> {
    return this.signed('/store-first-key-blob', { accountId, firstKeyBlob }, true);
  }

  // --- level setup: the wallet's memory (wallet spec 4.6) ---------------------

  addNotedTransaction(fields: NoteFields): Promise<ApiResponse<{ noteId: string }>> {
    return this.signed('/add-noted-transaction', fields);
  }

  updateNotedTransaction(noteId: string, noteBlob: string): Promise<ApiResponse<{ noteId: string; updatedAt: string }>> {
    return this.signed('/update-noted-transaction', { noteId, noteBlob });
  }

  removeNotedTransaction(noteId: string): Promise<ApiResponse<{ noteId: string; removed: true }>> {
    return this.signed('/remove-noted-transaction', { noteId });
  }

  listNotedTransactions(range: NoteRange = {}, quiet = false): Promise<ApiResponse<{ notes: NotedTransactionItem[]; more: boolean }>> {
    return this.signed('/list-noted-transactions', range, quiet);
  }

  // --- level setup: the wallet settings (wallet spec 4.7) ---------------------

  getWalletSettings(quiet = false): Promise<ApiResponse<{ settingsBlob: string | null; updatedAt: string | null }>> {
    return this.signed('/get-wallet-settings', {}, quiet);
  }

  setWalletSettings(settingsBlob: string): Promise<ApiResponse<{ updatedAt: string }>> {
    return this.signed('/set-wallet-settings', { settingsBlob });
  }

  // --- level setup: Joy, the wallet's AI (masterpod spec 30; wallet spec 4.18) ---

  /** The member's memory file for Joy as the wallet stored it: a blob under the anoPod encryption key, hex, and when it was last stored; both null before the first store. Quiet unless asked otherwise, since it is nothing the person did. */
  getJoyMemory(quiet = true): Promise<ApiResponse<{ memoryBlob: string | null; updatedAt: string | null }>> {
    return this.signed('/get-joy-memory', {}, quiet);
  }

  /** The memory file's blob, hex, 1 to 32768 bytes, which takes the place of the one before. 400 invalid memoryBlob for a blob of another length. */
  setJoyMemory(memoryBlob: string): Promise<ApiResponse<{ updatedAt: string }>> {
    return this.signed('/set-joy-memory', { memoryBlob });
  }

  /**
   * One message to Joy: the conversation, oldest first, with the member's
   * new message last, and the opened memory file as text. Both travel in
   * the clear inside the signed request: the masterpod hands them to
   * Anthropic's model, which writes the answer. Since 2026-11-25
   * (masterpod spec 36) it hands them to the model of the company that
   * its setting picks, Anthropic's or OpenAI's. The request and the
   * stream are the same with either. Since 2026-11-26 (masterpod spec
   * 37; wallet spec 4.23) the member's new message, the last of
   * `messages`, may carry one picture, `upload` (a JoyUpload). It travels
   * in the clear with the message, and the masterpod hands it to the same
   * company with that one message and keeps none of it. No other message
   * carries a picture.
   *
   * The answer is read while it arrives (LogService.postLines), each line
   * handed to `onLine` as it comes: `{ text }` for a piece of Joy's
   * answer; `{ searching: true }` each time she starts a web search
   * (since 2026-11-24, masterpod spec 32; wallet spec 4.20);
   * `{ drawing: true }` each time she starts on a picture, also when no
   * picture comes of it, and `{ picture }`, a JoyPictureLine, one line
   * with the picture when one was made, one in an answer at most (since
   * 2026-11-25, masterpod spec 33; wallet spec 4.21); then one
   * last line, `{ done: true, stop, memory, sources }` for an answer that
   * ended (`stop` a JoyStop; `memory` the whole memory file after Joy
   * changed it, or null when she did not; `sources` the web pages she
   * cited, each a JoySource, an empty list when she cited none, and no
   * field at all from a masterpod of before), or `{ error }` for an
   * answer that failed: `joy busy`, `joy unavailable` or `joy was cut
   * off`.
   *
   * A refusal comes with its status in place of the lines: 503 joy is
   * off, 429 total limit reached, which carries `nextAt`, the moment at
   * which the masterpod's day ends, beside `error`, 400 conversation too
   * long, 400 memory too long, and the refusals of every route at level
   * setup. And one only for a message with a picture: 400
   * invalid upload: and the reason (a picture that the masterpod's check
   * does not take, which the wallet's own redraw never sends).
   */
  askJoy(messages: JoyMessage[], memory: string, onLine: (line: unknown) => void): Promise<ApiResponse<LinesRead>> {
    const envelope = this.session.sign('/ask-joy', { messages, memory });
    if (!envelope) return Promise.resolve({ ok: false, status: 0, body: { error: this.lang.words().api.noSession } as unknown as LinesRead });
    return this.log.postLines(BASE + '/ask-joy', envelope, onLine, JOY_SILENCE_MS);
  }

  // --- level setup: the passkeys (masterpod spec 19) --------------------------

  /** The anoPod's passkeys: the main one and the added ones, oldest first. */
  listPasskeys(quiet = false): Promise<ApiResponse<PasskeyList>> {
    return this.signed('/list-passkeys', {}, quiet);
  }

  /** One more passkey on the anoPod; 201 { passkeyId, credentialId, createdAt }. Refusals the Passkeys page reads: 401 unknown or expired challenge (the ten minutes are over, or the challenge was used) and 401 unknown passkey (the fresh tap was not by a passkey of this anoPod). */
  addPasskey(body: AddPasskeyBody): Promise<ApiResponse<AddedPasskeyItem>> {
    return this.signed('/add-passkey', body);
  }

  // --- level setup: the security alerts (masterpod spec 25) ---------------------

  /** The pod's list of emails and phones, each oldest first, and what the Security alerts page needs to know about the masterpod. */
  listAlertSettings(quiet = false): Promise<ApiResponse<AlertSettings>> {
    return this.signed('/list-alert-settings', {}, quiet);
  }

  /** A new address on the list, not confirmed yet, with a six-digit code sent to it, 201; for an address that is on the list and not confirmed yet a new code, 200. `language` is the language every email to the address is written in. Refusals the page has a sentence for: 400 invalid email, 409 email already listed, 403 email limit reached, 429 too many codes today, 429 wait before a new code, 503 email alerts not set up. */
  addAlertEmail(email: string, language: 'en' | 'th'): Promise<ApiResponse<{ emailId: string; email: string; confirmed: false }>> {
    return this.signed('/add-alert-email', { email, language });
  }

  /** The code typed back: the address counts from now on. Refusals the page has a sentence for: 401 wrong code, 400 invalid code, 410 code expired, 410 code used up, 429 too many changes today. */
  confirmAlertEmail(emailId: string, code: string): Promise<ApiResponse<{ emailId: string; confirmed: true }>> {
    return this.signed('/confirm-alert-email', { emailId, code });
  }

  /** "Take off": a confirmed address is set to come off at removesAt and gets every alert until then (removed false); one that was never confirmed goes at once (removed true, removesAt null). 429 too many changes today. */
  removeAlertEmail(emailId: string): Promise<ApiResponse<{ emailId: string; removed: boolean; removesAt: string | null }>> {
    return this.signed('/remove-alert-email', { emailId });
  }

  /** "Keep": an address that was set to come off stays. */
  keepAlertEmail(emailId: string): Promise<ApiResponse<{ emailId: string; removesAt: null }>> {
    return this.signed('/keep-alert-email', { emailId });
  }

  /** This browser on the list, with what it handed over when the person allowed notifications (alerts.service, turnOn): 201, or 200 with the row as it stands when it is on the list already. Refusals the page has a sentence for: 503 phone alerts not set up, 400 push service not supported, 403 phone limit reached, 429 too many changes today. */
  addAlertPhone({ endpoint, p256dh, auth, label }: { endpoint: string; p256dh: string; auth: string; label: string }): Promise<ApiResponse<{ phoneId: string; removesAt: string | null }>> {
    return this.signed('/add-alert-phone', { endpoint, p256dh, auth, label });
  }

  /** "Take off": the phone is set to come off at removesAt and gets every alert until then. 429 too many changes today. */
  removeAlertPhone(phoneId: string): Promise<ApiResponse<{ phoneId: string; removesAt: string | null }>> {
    return this.signed('/remove-alert-phone', { phoneId });
  }

  /** "Keep": a phone that was set to come off stays. */
  keepAlertPhone(phoneId: string): Promise<ApiResponse<{ phoneId: string; removesAt: null }>> {
    return this.signed('/keep-alert-phone', { phoneId });
  }

  // --- level setup: after a recovery (masterpod 12.4.5) and the break-glass moves (masterpod 14.4.1) ---

  /** The new backup code's blob2 and keys, with the proof by the current code (CryptoService.backupCodeProof over the RotationMessage). */
  rotateBackupCode(body: RotateBackupCodeBody): Promise<ApiResponse<{ anopodId: string; rotated: boolean }>> {
    return this.signed('/rotate-backup-code', body);
  }

  /** The caller's break-glass cases, newest first, each with its moves and the events the person may see (masterpod 14.4.1): what a lost account's card reads, and the recovery finish; since 2026-11-12 the Cases page and My recovery case too (wallet spec 13.3). /store-break-glass-blob is no longer called (2026-11-08). */
  listMyBreakGlassMoves(quiet = false): Promise<ApiResponse<{ cases: BreakGlassCaseItem[] }>> {
    return this.signed('/list-my-break-glass-moves', {}, quiet);
  }

  /** The break-glass moves of the recovery finish's Move your money step, filed for the attestors (masterpod 14.4.1): the recovery case's id and 1 to 20 moves. Since 2026-11-10 the finish sends one move per call, as soon as that move is on the validators (recovery finish order plan 1); until then it sent the moves of one run in one call. 201 { caseId, status, moves } with the count now on the case, 409 move already filed when a transaction id was filed before, 409 case not ready while the recovery case is neither delivering nor completed. A second call for the same case adds moves. */
  fileBreakGlassMoves(caseId: string, moves: BreakGlassMoveToFile[]): Promise<ApiResponse<{ caseId: string; status: AttestorCaseStatus; moves: number }>> {
    return this.signed('/file-break-glass-moves', { caseId, moves });
  }

  // --- level moderator (masterpod 12.4.4) ------------------------------------

  /** The cases in `statuses` (the four in-progress ones when omitted), newest first. */
  listRecoveryCases(statuses?: CaseStatus[], quiet = false): Promise<ApiResponse<{ cases: RecoveryCaseItem[] }>> {
    return this.signed('/list-recovery-cases', statuses === undefined ? {} : { statuses }, quiet);
  }

  getRecoveryCase(caseId: string, quiet = false): Promise<ApiResponse<RecoveryCaseAnswer>> {
    return this.signed('/get-recovery-case', { caseId }, quiet);
  }

  /** The case's pod's rows of one bucket, ciphertext under the bucket keys the keyholders hand out; the masterpod records the view. */
  listCaseSecurityRecords(caseId: string, bucket: 1 | 2): Promise<ApiResponse<SecurityRecords>> {
    return this.signed('/list-case-security-records', { caseId, bucket });
  }

  scheduleRecoveryCase(caseId: string, at: string, meetLink: string): Promise<ApiResponse<{ caseId: string; status: CaseStatus }>> {
    return this.signed('/schedule-recovery-case', { caseId, at, meetLink });
  }

  /** The sign-off: the message signed by pair one of an anos account in the caller's pod (CryptoService.signSignOff). */
  signOffRecoveryCase(body: SignOffBody): Promise<ApiResponse<{ caseId: string; status: CaseStatus; approvals: number }>> {
    return this.signed('/sign-off-recovery-case', body);
  }

  dismissRecoveryCase(caseId: string, reason: DismissReason, note: string): Promise<ApiResponse<{ caseId: string; status: 'dismissed' }>> {
    return this.signed('/dismiss-recovery-case', { caseId, reason, note });
  }

  // --- level moderator: a business pod's vouching (masterpod spec 39.5) -----

  /** The business pods that ask to be approved, the oldest first. */
  listBusinessVouchRequests(quiet = false): Promise<ApiResponse<{ requests: BusinessVouchRequestItem[] }>> {
    return this.signed('/list-business-vouch-requests', {}, quiet);
  }

  /** One moderator's approval of a business pod's open request, named by the pod and by the moment of the request as the list gave it: `approvals` is 1 after the first, and 2 with `vouched` true after the second, which another moderator gives. 404 request not found, 409 request changed (the pod was declined and has asked again since the list was read), 403 your own business, 409 already approved by you. */
  approveBusinessPod(anopodId: string, requestedAt: string): Promise<ApiResponse<{ anopodId: string; approvals: number; vouched: boolean }>> {
    return this.signed('/approve-business-pod', { anopodId, requestedAt });
  }

  /** One moderator declines a business pod's open request, named the same way; the pod can ask again. 404 request not found, 409 request changed. */
  declineBusinessPod(anopodId: string, requestedAt: string): Promise<ApiResponse<{ anopodId: string; declined: boolean }>> {
    return this.signed('/decline-business-pod', { anopodId, requestedAt });
  }

  // --- level moderator: the reports about a business, a post's take-down and a comment's ---

  /** The reports about a business that no moderator has closed yet, the oldest first, at most 50, and `open`, how many there are in all. A report about a business that this moderator is the person behind is not among them. */
  listBusinessReports(quiet = false): Promise<ApiResponse<{ reports: BusinessReportItem[]; open: number }>> {
    return this.signed('/list-business-reports', {}, quiet);
  }

  /** One moderator closes a report, as upheld or as dismissed. An upheld report starts the business's three months again. 404 report not found (another moderator closed it), 403 your own report, 403 your own business. */
  closeBusinessReport(reportId: string, outcome: 'upheld' | 'dismissed'): Promise<ApiResponse<{ reportId: string; outcome: 'upheld' | 'dismissed' }>> {
    return this.signed('/close-business-report', { reportId, outcome });
  }

  /** A moderator takes one post of a site down: nobody but the site's own pod is handed it from then on. 404 post not found. */
  takeDownSitePost(postId: string): Promise<ApiResponse<{ postId: string; takenDown: boolean }>> {
    return this.signed('/take-down-site-post', { postId });
  }

  /** A moderator takes one comment on a business's site down, with the replies under it (masterpod spec 44): no route hands it out again, and nobody is told. 404 comment not found, also for a comment on a personal site. */
  takeDownSiteComment(commentId: string): Promise<ApiResponse<{ commentId: string; takenDown: boolean; comments: number }>> {
    return this.signed('/take-down-site-comment', { commentId });
  }

  // --- level attestor, reads (masterpod 13.4.3) ------------------------------

  /** Every attestor pod whose setup is complete, with its chat public keys: what a case key is wrapped for. */
  listAttestors(quiet = false): Promise<ApiResponse<{ attestors: AttestorItem[] }>> {
    return this.signed('/list-attestors', {}, quiet);
  }

  /** The people behind 1 to 200 account ids, one entry per id in the order given. */
  listAnosAccountProfiles(accountIds: string[], quiet = false): Promise<ApiResponse<{ profiles: AccountProfileItem[] }>> {
    return this.signed('/list-anos-account-profiles', { accountIds }, quiet);
  }

  /** The cases of both kinds in `statuses` (open and inReview when omitted: {} is sent), newest first. */
  listAttestorCases(statuses?: AttestorCaseStatus[], quiet = false): Promise<ApiResponse<AttestorCasesAnswer>> {
    return this.signed('/list-attestor-cases', statuses === undefined ? {} : { statuses }, quiet);
  }

  getTradeCase(caseId: string, quiet = false): Promise<ApiResponse<TradeCaseAnswer>> {
    return this.signed('/get-trade-case', { caseId }, quiet);
  }

  getDisputeCase(caseId: string, quiet = false): Promise<ApiResponse<DisputeCaseAnswer>> {
    return this.signed('/get-dispute-case', { caseId }, quiet);
  }

  /** The sender pod's rows of one bucket, ciphertext under the bucket keys the keyholders hand out; the masterpod records the view. */
  listTradeCaseSecurityRecords(caseId: string, bucket: 1 | 2): Promise<ApiResponse<SecurityRecords>> {
    return this.signed('/list-trade-case-security-records', { caseId, bucket });
  }

  // --- level attestor, writes (masterpod 13.4.4) ------------------------------

  /** A case on an assisted trade: the request to the sender for their lookup id. */
  openTradeCase(transactionId: string, accountId: string): Promise<ApiResponse<{ caseId: string; status: 'open' }>> {
    return this.signed('/open-trade-case', { transactionId, accountId });
  }

  /** A case on a disputed escrow, with the case key's public halves and a wrap of its secret for every attestor pod. */
  openDisputeCase(body: OpenDisputeCaseBody): Promise<ApiResponse<{ caseId: string; status: 'open' }>> {
    return this.signed('/open-dispute-case', body);
  }

  scheduleAttestorCase(caseId: string, at: string, meetLink: string): Promise<ApiResponse<{ caseId: string; status: AttestorCaseStatus }>> {
    return this.signed('/schedule-attestor-case', { caseId, at, meetLink });
  }

  /** The case secret wrapped to an attestor pod appointed after the case was opened. */
  shareCaseKey(caseId: string, anopodId: string, wrappedKey: string): Promise<ApiResponse<{ caseId: string; anopodId: string; shared: true }>> {
    return this.signed('/share-case-key', { caseId, anopodId, wrappedKey });
  }

  /** The attestation follow-up, signed as the account page signs one, verified by the masterpod against the signer's stored creation. */
  signOffTradeCase(caseId: string, attestation: FollowUp<AttestationPayload>): Promise<ApiResponse<{ caseId: string; status: AttestorCaseStatus; signOffs: number }>> {
    return this.signed('/sign-off-trade-case', { caseId, attestation });
  }

  /** The escrowVerdict follow-up, the same way; decidedVerdict is null until two agreeing verdicts decide the case. */
  signOffDisputeCase(caseId: string, verdict: FollowUp<EscrowVerdictPayload>): Promise<ApiResponse<{ caseId: string; status: AttestorCaseStatus; signOffs: number; decidedVerdict: Verdict | null }>> {
    return this.signed('/sign-off-dispute-case', { caseId, verdict });
  }

  /** The validators' answers to the posted sign-offs, a failed post included; a later retry writes another event. */
  markAttestorCaseSent(caseId: string, validator: number, results: SentResult[]): Promise<ApiResponse<{ caseId: string; status: 'decided' }>> {
    return this.signed('/mark-attestor-case-sent', { caseId, validator, results });
  }

  dismissAttestorCase(caseId: string, reason: AttestorDismissReason, note: string): Promise<ApiResponse<{ caseId: string; status: 'dismissed' }>> {
    return this.signed('/dismiss-attestor-case', { caseId, reason, note });
  }

  // --- level attestor, the break-glass cases (masterpod 14.4.2, 2026-11-08) ----------

  /** The break-glass cases in `statuses` (open and inReview when omitted: {} is sent), newest first, each with its moves and the count of attestor pods that signed. */
  listBreakGlassCases(statuses?: AttestorCaseStatus[], quiet = false): Promise<ApiResponse<{ cases: BreakGlassCaseRow[] }>> {
    return this.signed('/list-break-glass-cases', statuses === undefined ? {} : { statuses }, quiet);
  }

  /** One case with the recovery case's lookup id and approvals, the person's profile, the moves and the events; 404 unknown case. */
  getBreakGlassCase(caseId: string, quiet = false): Promise<ApiResponse<BreakGlassCaseAnswer>> {
    return this.signed('/get-break-glass-case', { caseId }, quiet);
  }

  /** The recovered pod's rows of one bucket, ciphertext under the bucket keys the keyholders hand out by the recovery case's lookup id; the masterpod records the view. */
  listBreakGlassCaseSecurityRecords(caseId: string, bucket: 1 | 2): Promise<ApiResponse<SecurityRecords>> {
    return this.signed('/list-break-glass-case-security-records', { caseId, bucket });
  }

  /** As /schedule-attestor-case; the person's wallet reads the event from /list-my-break-glass-moves, and the masterpod writes the person one notification, recoveryCaseScheduled (masterpod 14.7, 2026-11-11). */
  scheduleBreakGlassCase(caseId: string, at: string, meetLink: string): Promise<ApiResponse<{ caseId: string; status: AttestorCaseStatus }>> {
    return this.signed('/schedule-break-glass-case', { caseId, at, meetLink });
  }

  /** One attestation per move of the case, every move exactly once, one attestorId on all, each verified by the masterpod against the signer's stored creation; two distinct pods decide the case. */
  signOffBreakGlassCase(caseId: string, attestations: BreakGlassAttestation[]): Promise<ApiResponse<{ caseId: string; status: AttestorCaseStatus; signOffs: number }>> {
    return this.signed('/sign-off-break-glass-case', { caseId, attestations });
  }

  /** The validators' answers to the posted attestations, up to two per move (1 to 40 results), a failed post included; a later retry writes another event. */
  markBreakGlassCaseSent(caseId: string, validator: number, results: SentResult[]): Promise<ApiResponse<{ caseId: string; status: 'decided' }>> {
    return this.signed('/mark-break-glass-case-sent', { caseId, validator, results });
  }

  /** Final, with the five reasons; nothing happens on the ledger: the held moves stay until a cancel. */
  dismissBreakGlassCase(caseId: string, reason: BreakGlassDismissReason, note: string): Promise<ApiResponse<{ caseId: string; status: 'dismissed' }>> {
    return this.signed('/dismiss-break-glass-case', { caseId, reason, note });
  }

  // --- level setup: the person's side of a case (masterpod 13.4.5) --------------

  /** The cases where this pod is a party, newest first, trades and disputes apart. */
  listMyCases(quiet = false): Promise<ApiResponse<MyCasesAnswer>> {
    return this.signed('/list-my-cases', {}, quiet);
  }

  getMyCase(caseId: string, quiet = false): Promise<ApiResponse<MyCaseAnswer>> {
    return this.signed('/get-my-case', { caseId }, quiet);
  }

  /** The person's lookup id (hex, 32 bytes) for a trade case of theirs, from the identity blob opened in session. */
  shareLookupId(caseId: string, lookupId: string): Promise<ApiResponse<{ caseId: string; status: AttestorCaseStatus }>> {
    return this.signed('/share-lookup-id', { caseId, lookupId });
  }

  /** New files, and files of the caller's from other cases supplied again under `existing`; at least one over both. */
  addDisputeEvidence(caseId: string, files: EvidenceFile[] = [], existing: ExistingEvidence[] = []): Promise<ApiResponse<{ evidenceIds: string[] }>> {
    const body: Record<string, unknown> = { caseId };
    if (files.length > 0) body['files'] = files;
    if (existing.length > 0) body['existing'] = existing;
    return this.signed('/add-dispute-evidence', body);
  }

  // --- level setup: DAO (masterpod spec 15) ---------------------------------

  /** A proposal, the title and the body trimmed; 201 { proposalId, status }, status open when the proposer's own weight alone reaches the support needed. Refusals: 400 invalid title / invalid body, 503 validators unreachable, 403 not enough DAO votes, 409 a pending proposal is already open. Up to 5 seconds per validator URL while validators are slow or down. */
  createDaoProposal(title: string, body: string): Promise<ApiResponse<{ proposalId: string; status: DaoStatus }>> {
    return this.signed('/create-dao-proposal', { title, body });
  }

  /** The caller's weight in support of a pending proposal; 200 { proposalId, status, support, needed }, status open when the support reached needed. Refusals: 404 unknown proposal, 409 proposal not pending / proposal expired / already supported, 403 no DAO votes in this proposal. */
  supportDaoProposal(proposalId: string): Promise<ApiResponse<{ proposalId: string; status: DaoStatus; support: number; needed: number }>> {
    return this.signed('/support-dao-proposal', { proposalId });
  }

  /** The caller's vote on an open proposal; 200 { proposalId, for, against, yourVote }, the sums after the write. Refusals: 404 unknown proposal, 409 proposal not open / voting closed / already voted, 403 no DAO votes in this proposal. */
  voteDaoProposal(proposalId: string, vote: 'for' | 'against'): Promise<ApiResponse<{ proposalId: string; for: number; against: number; yourVote: 'for' | 'against' }>> {
    return this.signed('/vote-dao-proposal', { proposalId, vote });
  }

  /** One list, newest first, expired proposals never; no more flag: the next page is offset += limit and a short page is the last. The settings ride with every answer. */
  listDaoProposals(filters: DaoListFilters, quiet = false): Promise<ApiResponse<{ proposals: DaoProposalItem[]; settings: DaoSettings }>> {
    return this.signed('/list-dao-proposals', filters, quiet);
  }

  /** One proposal with its text, an expired one too; 404 unknown proposal. */
  getDaoProposal(proposalId: string): Promise<ApiResponse<{ proposal: DaoProposal }>> {
    return this.signed('/get-dao-proposal', { proposalId });
  }

  /** The supports (`pending`) or the votes (`official`) of a proposal, newest first, limit 1 to 200; 404 unknown proposal. */
  listDaoVotes(proposalId: string, stage: 'pending' | 'official', limit = 50, offset = 0): Promise<ApiResponse<{ votes: DaoVoteItem[] }>> {
    return this.signed('/list-dao-votes', { proposalId, stage, limit, offset });
  }

  // --- level setup: keepers, the photos that a member keeps on their anoPod ---
  //
  // All five are for a personal anoPod: a business pod is answered 403 not
  // for a business pod. While the masterpod's settings for keepers are not
  // there, each answers 503 keepers are off.

  /** What the Upload keepers page needs before a photo is picked: the pod's own tags, the two limits, how many keepers the pod can still save now, and when the next one becomes free. */
  listKeeperTags(): Promise<ApiResponse<KeeperTags>> {
    return this.signed('/list-keeper-tags', {});
  }

  /** Saves one photo as a keeper: 201 { keeperId }, or 200 { keeperId } when this pod has a keeper with that id already, which is how a photo that was sent a second time is answered. The request is a form with two parts: the signed request, and `photo`, the picked file as it is, as bytes. The masterpod has the redraw server draw the three kept sizes from that file, has the picture described, encrypts the sizes to the pod's own key and writes them to its two buckets, so the answer takes some seconds; `timeoutMs` is how long the wallet waits for it, the photo's way up included. The refusals: 400 invalid and the field's name; 400 invalid photo, for a file that is not the one that the signed request names; 400 wrong photo kind, for a file that is no JPEG, PNG or WebP; 400 photo unreadable, for a file that cannot be read as a picture; 413 photo too large, for more bytes or more pixels than the masterpod takes; 409 keeper id taken; 429 too many keepers today, which carries `nextAt` beside `error`; 503 keepers busy and 503 keepers unavailable. */
  addKeeper(keeper: KeeperUpload, photo: Blob, timeoutMs: number): Promise<ApiResponse<{ keeperId: string }>> {
    return this.signedUpload('/add-keeper', keeper, photo, timeoutMs);
  }

  /** The pod's keepers, the newest first by the day and time each photo was taken, 30 at a time: with null the newest, and with what the answer before handed out as `next` the ones after those. `total` is how many keepers the pod has in all, and `next` is null when no keeper is left. 400 invalid after, 503 keepers unavailable. */
  listKeepers(after: KeepersNext | null): Promise<ApiResponse<{ keepers: KeeperItem[]; total: number; next: KeepersNext | null }>> {
    return this.signed('/list-keepers', { after });
  }

  /** One size of one keeper of this pod. 404 keeper not found, 400 invalid keeperId, 400 invalid size, 503 keepers unavailable. */
  getKeeper(keeperId: string, size: KeeperSize): Promise<ApiResponse<KeeperPicture>> {
    return this.signed('/get-keeper', { keeperId, size });
  }

  /** A search of the pod's keepers. At "Search" the body is the sentence as the member typed it, 1 to 1,000 characters, and the phone's own date, YYYY-MM-DD; at "Show more" it is `more`, what the answer before handed out under that name, unchanged. The answer holds keepers in the form of /list-keepers: for a sentence with words to search by, ten at the most, the ones that the AI server's model named first, then the other keepers that it read; for a sentence that names only a time, the keepers of those days, 35 at the most. And it holds `more`, which is null when no keeper is left to answer. 400 invalid sentence, 400 invalid today, 400 invalid more, 503 keepers busy, 503 keepers unavailable. */
  searchKeepers(query: { sentence: string; today: string } | { more: KeeperSearchMore }): Promise<ApiResponse<{ keepers: KeeperItem[]; more: KeeperSearchMore | null }>> {
    return this.signed('/search-keepers', query);
  }

  // --- level setup: anoShare, the keepers that a member shares with their anoCircles ---
  //
  // An anoCircle, a circle for short, is a list of people that belongs to
  // one member. All twenty-one are for a personal anoPod: a business pod
  // is answered 403 not for a business pod, and while the masterpod has
  // keepers off, each answers 503 keepers are off. When the masterpod's
  // database gives no answer, each answers 503 anoshare unavailable.
  // `timeoutMs` is how long the wallet waits for the answer of each. A
  // shared video is played by the two requests of the videos below, under
  // the keeper's id.

  /** What the anoShare page shows: this pod's circles, who shares with it, and the invitations to it. With `secrets` false the answer carries no copy of a circle's secret: the wallet asks so once it has the copies of this login. `quiet` keeps the call out of the wallet's log, for a read that the page makes by itself. 400 invalid secrets. */
  listAnoShare(timeoutMs: number, quiet = false, secrets = true): Promise<ApiResponse<AnoShareAnswer>> {
    return this.signed('/list-anoshare', secrets ? {} : { secrets }, quiet, timeoutMs);
  }

  /** Makes a circle: its id, 32 random bytes as hex, which this wallet makes; this pod's own copy of the circle's secret, 1,725 bytes as hex; and the circle's name as ciphertext, base64. 201 { circleId }, or 200 when this pod has a circle with that id already. 400 invalid circleId, invalid secret and invalid name; 409 circle id taken; 409 no circle left, with `circles`, how many a pod has at the most. */
  createAnoCircle(circleId: string, secret: string, name: string, timeoutMs: number): Promise<ApiResponse<{ circleId: string }>> {
    return this.signed('/create-anocircle', { circleId, secret, name }, false, timeoutMs);
  }

  /** Gives a circle of this pod's own a new name, as ciphertext, base64: 200 { circleId }. 400 invalid circleId and invalid name; 404 circle not found. */
  renameAnoCircle(circleId: string, name: string, timeoutMs: number): Promise<ApiResponse<{ circleId: string }>> {
    return this.signed('/rename-anocircle', { circleId, name }, false, timeoutMs);
  }

  /** Deletes a circle of this pod's own, with the people in it and with the likes and comments on what was shared with it; the keepers stay. 200 { circleId }, also when there was no such circle. 400 invalid circleId. */
  deleteAnoCircle(circleId: string, timeoutMs: number): Promise<ApiResponse<{ circleId: string }>> {
    return this.signed('/delete-anocircle', { circleId }, false, timeoutMs);
  }

  /** The first people in a circle of this pod's own and its first open invitations, 30 of each at the most, with how many there are in all. 400 invalid circleId; 404 circle not found. */
  listAnoCirclePeople(circleId: string, timeoutMs: number, quiet = false): Promise<ApiResponse<AnoCirclePeople>> {
    return this.signed('/list-anocircle-people', { circleId }, quiet, timeoutMs);
  }

  /** The next people of that circle after the username `after`, or with `invited` its next open invitations. 400 invalid invited; 400 invalid after. */
  listMoreAnoCirclePeople(circleId: string, invited: boolean, after: string, timeoutMs: number): Promise<ApiResponse<AnoCircleMorePeople>> {
    return this.signed('/list-anocircle-people', { circleId, invited, after }, false, timeoutMs);
  }

  /** Puts somebody into a circle of this pod's own: `secret` is the circle's secret, encrypted to that person's chat keys, 1,725 bytes as hex. 201 { state }, or 200 when they have a place in it or an invitation to it already: `invited` for a person who is in none of this pod's circles, who is asked, and `added` for a person who is in another one, who is in this one at once. 400 invalid circleId, invalid anopodId and invalid secret; 409 invitee cannot be invited; 404 circle not found; 409 no place left, with `people`, how many a circle takes. */
  inviteToAnoCircle(circleId: string, anopodId: string, secret: string, timeoutMs: number): Promise<ApiResponse<{ state: 'invited' | 'added' }>> {
    return this.signed('/invite-to-anocircle', { circleId, anopodId, secret }, false, timeoutMs);
  }

  /** Takes back an invitation to a circle of this pod's own: 200, also when there was none. 400 invalid circleId and invalid anopodId; 404 circle not found; 409 already in the circle when the person has accepted meanwhile. */
  withdrawAnoCircleInvite(circleId: string, anopodId: string, timeoutMs: number): Promise<ApiResponse<Record<string, never>>> {
    return this.signed('/withdraw-anocircle-invite', { circleId, anopodId }, false, timeoutMs);
  }

  /** Takes somebody out of a circle of this pod's own: 200, also when they were not in it. They are told nothing. 400 invalid circleId and invalid anopodId; 404 circle not found. */
  removeFromAnoCircle(circleId: string, anopodId: string, timeoutMs: number): Promise<ApiResponse<Record<string, never>>> {
    return this.signed('/remove-from-anocircle', { circleId, anopodId }, false, timeoutMs);
  }

  /** Answers the invitation of a member who wants to share keepers with this pod, with yes or no: 200 { anopodId }. It is one answer to that member, whichever of their circles invite this pod. 400 invalid anopodId and invalid accept; 404 invitation not found for a yes to an invitation that is no longer there. */
  answerAnoCircleInvite(anopodId: string, accept: boolean, timeoutMs: number): Promise<ApiResponse<{ anopodId: string }>> {
    return this.signed('/answer-anocircle-invite', { anopodId, accept }, false, timeoutMs);
  }

  /** Takes this pod out of every circle of one member: it is no longer shown what that member shares. 200 { anopodId }, also when it was in none. The member is told nothing. 400 invalid anopodId. */
  leaveAnoCircles(anopodId: string, timeoutMs: number): Promise<ApiResponse<{ anopodId: string }>> {
    return this.signed('/leave-anocircles', { anopodId }, false, timeoutMs);
  }

  /** The heads of the three sizes of a keeper of this pod's own, and of a video keeper's video, from which this wallet works out their keys. 400 invalid keeperId; 404 keeper not found; 503 anoshare unavailable. */
  getKeeperHeads(keeperId: string, timeoutMs: number): Promise<ApiResponse<KeeperHeads>> {
    return this.signed('/get-keeper-heads', { keeperId }, false, timeoutMs);
  }

  /** Shares a keeper of this pod's own with circles of its own: for each circle the keeper's keys, encrypted for it. `checkKey` is the key of the keeper's 720-pixel size, 32 bytes as hex, with which the masterpod decrypts that size for the picture check, and `videoKey` a video keeper's video key, for the check of the video; both are null for a keeper that is shared with a circle already, which is not checked again. 200 with `shared`, or 202 with `checking` for a video that was shared with no circle. 400 invalid keeperId, invalid circles, invalid checkKey and invalid videoKey; 404 keeper not found and circle not found; 409 being checked; 400 check key needed and video key needed; 503 videos are off; 400 wrong video key; 409 wrong check key; 422 picture stopped: and the rule; 503 picture check unavailable; 503 anoshare unavailable. */
  shareKeeper(keeperId: string, circles: KeeperShare[], checkKey: string | null, videoKey: string | null, timeoutMs: number): Promise<ApiResponse<KeeperShared>> {
    return this.signed('/share-keeper', { keeperId, circles, ...(checkKey === null ? {} : { checkKey }), ...(videoKey === null ? {} : { videoKey }) }, false, timeoutMs);
  }

  /** Takes a keeper of this pod's own out of circles: 200 { keeperId }, also when it was shared with none of them. The likes and comments that it had there are deleted, and the keeper stays. 400 invalid keeperId and invalid circleIds; 404 keeper not found. */
  unshareKeeper(keeperId: string, circleIds: string[], timeoutMs: number): Promise<ApiResponse<{ keeperId: string }>> {
    return this.signed('/unshare-keeper', { keeperId, circleIds }, false, timeoutMs);
  }

  /** The circles that a keeper of this pod's own is shared with. 400 invalid keeperId; 404 keeper not found. */
  listKeeperCircles(keeperId: string, timeoutMs: number, quiet = false): Promise<ApiResponse<KeeperCircles>> {
    return this.signed('/list-keeper-circles', { keeperId }, quiet, timeoutMs);
  }

  /** The keepers that one member shares with this pod, the one that was shared last first, 30 at a time: with null the newest, and with what the answer before handed out as `next` the ones before those. With `thumbnails` false the answer carries no small picture and no secret: the wallet asks so when it reads again a list whose small pictures it has. 400 invalid anopodId, invalid before and invalid thumbnails; 404 not shared with you; 503 anoshare unavailable. */
  listSharedKeepers(anopodId: string, before: number | null, thumbnails: boolean, timeoutMs: number, quiet = false): Promise<ApiResponse<SharedKeepersAnswer>> {
    return this.signed('/list-shared-keepers', { anopodId, ...(before === null ? {} : { before }), ...(thumbnails ? {} : { thumbnails }) }, quiet, timeoutMs);
  }

  /** One size of one shared keeper, for its owner and for the people in the circle that it is shared with. 400 invalid sharedId and invalid size; 404 shared keeper not found; 503 anoshare unavailable. */
  getSharedKeeper(sharedId: string, size: KeeperSize, timeoutMs: number): Promise<ApiResponse<SharedKeeperPicture>> {
    return this.signed('/get-shared-keeper', { sharedId, size }, false, timeoutMs);
  }

  /** This pod likes a shared keeper from now on, or no longer does: 200 { sharedId, liked, likes }, with how many like it after that. 400 invalid sharedId; 404 shared keeper not found. */
  likeSharedKeeper(sharedId: string, liked: boolean, timeoutMs: number): Promise<ApiResponse<{ sharedId: string; liked: boolean; likes: number }>> {
    return this.signed(liked ? '/like-shared-keeper' : '/unlike-shared-keeper', { sharedId }, false, timeoutMs);
  }

  /** The comments on a shared keeper, the newest first: with null the newest, and with the running number of a comment the ones older than it. The answer also carries how many comments the shared keeper has, how many like it, and whether this pod does. 400 invalid sharedId, invalid before and invalid limit; 404 shared keeper not found. */
  listSharedKeeperComments(sharedId: string, before: number | null, limit: number, timeoutMs: number, quiet = false): Promise<ApiResponse<{ comments: SharedKeeperComment[]; total: number; likes: number; liked: boolean }>> {
    return this.signed('/list-shared-keeper-comments', { sharedId, limit, ...(before === null ? {} : { before }) }, quiet, timeoutMs);
  }

  /** Writes a comment on a shared keeper: `sealed` is the text as this wallet encrypted it (CryptoService.sealCircleText), as base64. 201 { commentId, seq, createdAt, comments }. 400 invalid sharedId, invalid sealed and empty comment; 404 shared keeper not found; 429 too many comments today. */
  createSharedKeeperComment(sharedId: string, sealed: string, timeoutMs: number): Promise<ApiResponse<{ commentId: string; seq: number; createdAt: string; comments: number }>> {
    return this.signed('/create-shared-keeper-comment', { sharedId, sealed }, false, timeoutMs);
  }

  /** Deletes a comment on a shared keeper: one that this pod wrote, or any comment on a keeper that this pod shared. 200 { commentId, deleted: true, comments }. 400 invalid commentId; 404 comment not found; 403 not your comment. */
  deleteSharedKeeperComment(commentId: string, timeoutMs: number): Promise<ApiResponse<{ commentId: string; deleted: boolean; comments: number }>> {
    return this.signed('/delete-shared-keeper-comment', { commentId }, false, timeoutMs);
  }

  // --- level setup: videos, the videos that a member keeps on their anoPod, the videos in the posts of sites and the videos in chats ---
  //
  // A video keeper is a personal anoPod's: a business pod's start of one
  // is answered 403 not for a business pod. A post's video is sent by the
  // pod whose site the post goes on, and is handed to whoever is handed
  // the post. A chat's video is sent by a member of the chat, and is
  // handed to the members of that chat. While the masterpod has videos
  // off, each of the first five answers 503 videos are off. A video is
  // played by the browser's own player, which asks this wallet's server
  // for /video-play/<the play's id>.

  /** Starts the upload of one video: 201 with where it stands, or 200 with the same when this pod has an upload with that id already, which is how a start that was sent a second time is answered. The pod's other uploads whose file is not whole are ended by it. 400 invalid <field>; 413 video too large; 409 video id taken; 429 too many videos today, with `nextAt`. */
  startVideoUpload(start: VideoUploadStart, timeoutMs: number): Promise<ApiResponse<VideoUploadStanding>> {
    return this.signed('/start-video-upload', start, false, timeoutMs);
  }

  /** Sends one part of a video's file: a form with two parts, the signed request and `part`, the bytes. The signed request names the upload, the byte of the file at which the part begins, and the part's number of bytes and SHA-256. 200 { received, state }: how many bytes of the file the masterpod has now, and `uploaded` when that is the whole file. 409 wrong place, with `received`, the byte at which the next part has to begin; 409 upload ended, with `state`; 404 upload not found; 400 invalid part; 413 part too large; 503 videos busy and 503 videos unavailable. The call is not written into the wallet's log while it is answered with a 200: an upload is many parts. */
  addVideoPart(part: { uploadId: string; at: number; partBytes: number; partSha256: string }, bytes: Blob, timeoutMs: number): Promise<ApiResponse<{ received: number; state: VideoState }>> {
    return this.signedUpload('/add-video-part', part, bytes, timeoutMs, 'part', true);
  }

  /** Where a video stands, by the id that its upload was started with: an upload of this pod's own, the upload of a video for a chat that this pod is in, or a saved video that this pod is handed: a video keeper of its own, a video keeper that another member shares with it (anoShare), the video of a post that it is handed, or a video of a chat that it is in. 404 video not found. `quiet` keeps the call out of the wallet's log: the wallet asks every few seconds while a video is converted, and once for every post and every chat message with a video that a page shows. */
  getVideo(videoId: string, timeoutMs: number, quiet = false): Promise<ApiResponse<VideoStanding>> {
    return this.signed('/get-video', { videoId }, quiet, timeoutMs);
  }

  /** Starts a play of a video that this pod is handed. `videoKey` is the video's key, 32 bytes as hex, which this wallet works out from the video's head (CryptoService.videoKey), or, for a video keeper that another member shares with this pod, decrypts from the keeper's keys (anoshare.service), and the masterpod holds it for this one play; null for a business site's video, which is not encrypted. 201 { playId, bytes, milliseconds }: the play's id, 64 hex characters, under which the browser's player asks this wallet's server for the video. The pod's other plays are ended by it. 404 video not found; 400 wrong video key. */
  startVideoPlay(videoId: string, videoKey: string | null, timeoutMs: number): Promise<ApiResponse<{ playId: string; bytes: number; milliseconds: number }>> {
    return this.signed('/start-video-play', videoKey === null ? { videoId } : { videoId, videoKey }, false, timeoutMs);
  }

  /** Ends a play of this pod's own, and with it the key that the masterpod held for it: 200 { ended: true }, also for a play that was over already. */
  endVideoPlay(playId: string, timeoutMs: number): Promise<ApiResponse<{ ended: boolean }>> {
    return this.signed('/end-video-play', { playId }, true, timeoutMs);
  }

  /** Deletes a video that this pod sent into a chat, for everybody: 200 { videoId, deleted: true }, also for a video that was deleted before. A video that is still on its way is ended and never saved. The masterpod cannot read a chat's messages, so the wallet sends this beside /delete-message when the member deletes a message that names a video. 404 video not found for an id that names no chat's video of this pod. The masterpod answers it while videos are off too. */
  deleteVideo(videoId: string, timeoutMs: number): Promise<ApiResponse<{ videoId: string; deleted: boolean }>> {
    return this.signed('/delete-video', { videoId }, false, timeoutMs);
  }

  // --- level setup: anoCut, the wallet's video editor ---
  //
  // A member picks up to five videos, clicks common edits, may write one
  // sentence to Joy for anything else, and gets one edited video back,
  // which the masterpod has made on the editing server. A pod has one
  // edit at the most, named by an id that this wallet makes, 32 random
  // bytes as hex. While the masterpod has anoCut off, each of the ten
  // answers 503 anocut is off; each answers 503 anocut unavailable when
  // the editing server or the database gave no usable answer; and a
  // request that names an edit answers 404 edit not found when the pod
  // has no edit of that id. The finished video is read from this wallet's
  // server at /anocut-play/<the play's id>: by the browser's own player,
  // and by this wallet's own code for a download. `timeoutMs` is how long
  // the wallet waits for the answer of each.

  /** What the editor's page needs when it opens (AnoCutOpening): whether a sentence can be written, the page's numbers, the categories of the library, and the pod's edit, or null when it has none. The request carries nothing. */
  getAnoCut(timeoutMs: number): Promise<ApiResponse<AnoCutOpening>> {
    return this.signed('/get-anocut', {}, false, timeoutMs);
  }

  /** Where the pod's edit stands: { edit }, an AnoCutEdit, or null for a pod that has none. The request carries nothing. `quiet` keeps the call out of the wallet's log: the editor's page asks every few seconds while a video is being prepared and while an edit is being made. */
  getAnoCutEdit(timeoutMs: number, quiet = false): Promise<ApiResponse<{ edit: AnoCutEdit | null }>> {
    return this.signed('/get-anocut-edit', {}, quiet, timeoutMs);
  }

  /** Starts the upload of one video of an edit, at a place from 1 to 5: 201 { received: 0, partBytes }, or 200 { received, partBytes } for a video that the editing server has parts of already, which is how a start that was sent a second time is answered. `received` is the byte at which the next part begins, and `partBytes` how many bytes one part holds. A pod that has no edit gets one by its first start, and a pod whose edit has another id gets this one in its place, with the other one's videos deleted. 409 edit under way, while the pod's edit is being made; 409 another file, when the place holds a file of another length, which is taken out first; 413 video too large; 400 invalid <field>. */
  startAnoCutVideo(editId: string, place: number, fileBytes: number, timeoutMs: number): Promise<ApiResponse<{ received: number; partBytes: number }>> {
    return this.signed('/start-anocut-video', { editId, place, fileBytes }, false, timeoutMs);
  }

  /** Sends one part of a video of an edit: a form with two parts, the signed request and `part`, the bytes. The signed request names the edit, the video's place, the byte of the file at which the part begins, the part's number of bytes and SHA-256, and the file's number of bytes. 200 { received, state }: how many bytes of the file the editing server has now, and `waiting` in the place of `receiving` when that is the whole file. 409 wrong place, with `received`, the byte at which the next part has to begin; 409 edit under way; 409 another file; 400 invalid part; 503 anocut busy, when the editing server has no room for the part. The call is not written into the wallet's log while it is answered with a 200: an upload is many parts. */
  addAnoCutPart(part: { editId: string; place: number; at: number; partBytes: number; partSha256: string; fileBytes: number }, bytes: Blob, timeoutMs: number): Promise<ApiResponse<{ received: number; state: string }>> {
    return this.signedUpload('/add-anocut-part', part, bytes, timeoutMs, 'part', true);
  }

  /** Takes one video out of an edit, whatever has arrived of it: 200 {}. 409 edit under way, while the edit is being made. */
  removeAnoCutVideo(editId: string, place: number, timeoutMs: number): Promise<ApiResponse<Record<string, never>>> {
    return this.signed('/remove-anocut-video', { editId, place }, false, timeoutMs);
  }

  /**
   * Starts an edit: the editing server joins the edit's videos in the
   * order of their places and makes one video of them, by the clicks
   * and, when one is written, by the sentence. The sentence, 0 to 1,000
   * characters, travels in the clear inside the signed request: the
   * masterpod hands it to an AI model of Google's, which reads it for
   * Joy. An edit that is ready, or that failed, is started anew in the
   * same way, from the same videos.
   *
   * 200 { state: "working" }. The refusals: 409 edit under way; 409 no
   * video; 409 videos not ready, while a video is still received or
   * converted; 409 video refused, when a video that was refused or that
   * failed has to be taken out first; 409 videos too long; 400 invalid
   * clicks and 400 invalid sentence; and for an edit with a sentence
   * 503 sentences are off and 429 total limit reached, which carries
   * `nextAt`, the moment at which the masterpod's day ends, as the same
   * refusal of /ask-joy does.
   */
  startAnoCutEdit(editId: string, clicks: AnoCutClicks, sentence: string, timeoutMs: number): Promise<ApiResponse<{ state: string }>> {
    return this.signed('/start-anocut-edit', { editId, clicks, sentence }, false, timeoutMs);
  }

  /** Twelve face effects of one category of the library, taken by chance among the ones that the page has not shown: `shown` is the ids that it has shown, 240 at the most. 200 { effects, total }: the effects (AnoCutFaceEffect), filled up from the shown ones when fewer than twelve are left, and how many the category holds. */
  listAnoCutFaceEffects(category: string, shown: string[], timeoutMs: number): Promise<ApiResponse<{ effects: AnoCutFaceEffect[]; total: number }>> {
    return this.signed('/list-anocut-face-effects', { category, shown }, true, timeoutMs);
  }

  /** Starts a play of the finished video of an edit that is ready: 200 { playId, bytes }, the play's id, 64 hex characters, under which this wallet's server is asked for the video, and the video's number of bytes. The pod's other plays of an edit are ended by it. 409 not ready. */
  startAnoCutPlay(editId: string, timeoutMs: number): Promise<ApiResponse<{ playId: string; bytes: number }>> {
    return this.signed('/start-anocut-play', { editId }, false, timeoutMs);
  }

  /** Ends a play of the finished video of an edit, also one that was over already. The call is not written into the wallet's log. */
  endAnoCutPlay(playId: string, timeoutMs: number): Promise<ApiResponse<unknown>> {
    return this.signed('/end-anocut-play', { playId }, true, timeoutMs);
  }

  /** Deletes the pod's edit in whatever state, with its videos and its finished video: 200 {}. An edit that is being made is stopped. */
  deleteAnoCutEdit(editId: string, timeoutMs: number): Promise<ApiResponse<Record<string, never>>> {
    return this.signed('/delete-anocut-edit', { editId }, false, timeoutMs);
  }

  // --- level setup: anoTools, the small apps that a member has in their anoPod ---
  //
  // All twenty are for a personal anoPod: a business pod is answered 403
  // not for a business pod. When the masterpod's database gives no answer,
  // each answers 503 anotools unavailable; a press, the two requests for a
  // tool's photos, the request for its own pictures and the download of a
  // document answer so too when the server that draws a photo again, the
  // AI server or a bucket gives no usable answer. Three are the tool
  // maker's: a message to Joy there, the read of the pod's draft, and the
  // keeping of a draft. The last six are of the people in an anoCloudTool,
  // a tool that its owner uses together with the members whom they invite.
  // There every request works for everybody in the tool, as far as the
  // tool's settings let them; only its owner deletes it, has Joy change it,
  // and invites and removes people. A tool that the pod is not in, or no
  // longer, is answered 404 tool not found.

  /** The pod's tools in the order in which they were made, the oldest first, the anoCloudTools that it is in among them, and the open invitations of this pod, the oldest first: what the anoTools screen draws. */
  listAnoTools(): Promise<ApiResponse<{ tools: AnoToolItem[]; invites: AnoCloudToolInvite[] }>> {
    return this.signed('/list-anotools', {});
  }

  /** One tool of this pod, or an anoCloudTool that it is in, whole, and beside it `layouts`, the names of the tool's layouts, in the order of the names, `typed`, this pod's rows of typed words in it, the masterpod's two limits for a photo's file, `maxPhotoBytes`, the most bytes, and `maxPhotoPixels`, the most pixels, width times height, and for an anoCloudTool what AnoCloudToolOpened says. The answer names the tool's id again, as 64 small hex characters, whatever form the id was asked in: an ordinary tool's key is worked out from that text, and every press that reads or writes what the tool saved carries it. An anoCloudTool of somebody else's that has a script, or a button that asks an AI model, is answered as AnoCloudToolAsks until the pod has agreed to it, which `agreed` says; the masterpod keeps that. A tool that was added from the anoStore has no page of its own at the masterpod: it is answered as AnoStoreOpened, which says where its files are and where its data store stands. 400 invalid toolId, 404 tool not found for an id that names no tool of this pod. */
  getAnoTool(toolId: string, agreed?: AnoCloudToolAgreed): Promise<ApiResponse<AnoToolOpened | AnoCloudToolAsks | AnoStoreOpened>> {
    return this.signed('/get-anotool', agreed === undefined ? { toolId } : { toolId, agreed });
  }

  /**
   * One press of a button of a tool's page that is answered as JSON:
   * save_entry, find_entries, change_entries, make_keeper, make_document,
   * list_documents or save_picture. The masterpod reads the button's row
   * and runs the anoSkill that it names. A press of an anoSkill that
   * reads or writes what the tool saved carries the tool's key; a press
   * of save_picture carries none. A press of a button whose anoSkill
   * asks an AI model or makes a layout carries no tool's key and is
   * answered as a stream: askAnoToolModel sends that one. What else the
   * press holds, and what is answered, is the anoSkill's:
   *
   * - save_entry takes { entryId, values, photo }: an id that the wallet
   *   makes for the entry, 32 random bytes as hex; the values of the
   *   form's boxes by the field's name; and, when the form's photo box
   *   holds a photo, what the file says about that photo (AnoToolPhoto).
   *   The photo's picture travels beside the signed request as bytes
   *   (`picture`): for a tool that keeps the full photo the picked file
   *   as it is, for every other tool one drawing of 720 pixels. A photo
   *   alone is a save, with no value. 201 { entryId, savedAt }, or 200
   *   with the same two when this tool has an entry with that id
   *   already, which is how a save that was sent a second time is
   *   answered. The masterpod has the redraw server draw the kept sizes
   *   from the picture, has it described, encrypts the sizes to the
   *   pod's own key and writes them to its two buckets, so the answer
   *   to a save with a photo takes some seconds.
   * - find_entries takes { filter, offset, kinds }, all three each time:
   *   the filter boxes that the member filled in, each a text by the
   *   box's name; where the page begins among the found entries; and
   *   the fields whose different values the page counts. 200, an
   *   AnoToolFound. A filter whose box `sentence` holds more than spaces
   *   makes the press a search of the tool's photos by that sentence.
   *   Such a press takes { filter, today }, the phone's own date,
   *   YYYY-MM-DD, or at "Show more" { filter, search }, what the answer
   *   before handed out as `search`, unchanged.
   * - change_entries takes { entryIds, values }, 1 to 100 ids, and
   *   answers 200 { changed }. A row that deletes takes { entryIds } and
   *   answers 200 { deleted }; an id that names no entry is passed over.
   *   A deleted entry is gone from every read at once.
   * - make_keeper takes { entryId, keys }: the entry whose photo becomes
   *   a keeper, and the key of each size of that photo, each 32 bytes
   *   as hex, in the order of the sizes (getAnoToolPhotoHeads). 201
   *   { keeperId }, or 200 { keeperId } when the photo is a keeper
   *   already.
   * - make_document takes { documentId, boxes, entryIds, layout }: an id
   *   that the wallet makes for the document, 32 random bytes as hex;
   *   the text of each box of the row's form under the box's name, the
   *   box title among them; the ids of the ticked entries of the row's
   *   list, in the list's order, at most 100; and the name of the layout
   *   that the member picked in the form's list of layouts, left out
   *   when the form has none. 201 { documentId, savedAt }, or 200 with
   *   the same two when this tool has a document with that id already.
   *   In the same transaction the masterpod deletes the typed words of
   *   the row's form and of its list, unless the row keeps its form; a
   *   press of save_entry deletes those of its form the same way.
   * - list_documents takes { offset }: where the page begins, 0 for the
   *   newest 30. 200, an AnoToolDocuments.
   * - save_picture takes no field of its own: the picture travels beside
   *   the signed request as bytes (`picture`), one drawing of 720
   *   pixels, in the clear, and the masterpod has both kept sizes,
   *   320 and 720 pixels, drawn anew from it. 201 { name, pictureId,
   *   savedAt }. A picture that is
   *   saved under a name takes the place of the one of that name.
   *
   * The refusals: 400 invalid toolId, invalid button, anoskill not
   * built, invalid toolKey, invalid entryId, invalid values, invalid
   * filter, invalid offset, invalid kinds and invalid entryIds; 400
   * invalid value: and a field's name, for a value that is not of its
   * field's kind; 400 invalid filter: and a box's name; 400 nothing to
   * save, nothing to change and entry too long; 404 tool not found,
   * button not found and entry not found; 409 entry id taken, wrong tool
   * key, and tool is full, which carries `megabytes` beside `error`, how
   * many a tool holds. With a photo also: 503 photos are off; 400
   * invalid photoBytes and invalid photoSha256; 400 invalid photo, for a
   * picture that is not the one that the signed request names, and for
   * a press whose anoSkill takes none; 400 wrong photo kind, photo
   * unreadable and 413 photo too large, as for a keeper (addKeeper); 400
   * invalid takenAt, invalid takenKnown and invalid place; 429 too many
   * photos today, which carries `nextAt` and `perDay` beside `error`;
   * 503 anotools busy. A search by a sentence: 400 invalid today and
   * invalid search, 503 anotools busy. make_keeper: 503 photos are off
   * and keepers are off, 400 invalid keys and entry has no photo, 409
   * keeper id taken and wrong photo key, and 429 too many keepers
   * today, with `nextAt` and `perDay`. make_document: 400 invalid
   * documentId, invalid boxes, invalid title, document too long, invalid
   * entryIds and invalid layout; 404 layout not found and entry not
   * found; 409 document id taken, too many documents and wrong tool
   * key. list_documents: 400 invalid offset, 409 wrong tool key.
   * save_picture, whose picture travels beside the signed request as one
   * drawing of 720 pixels: 503 photos are off, the refusals of a picture
   * as for a save with a photo, 409 too many pictures, and 429 too many
   * photos today, with `nextAt` and `perDay`. `timeoutMs` is how long
   * the wallet waits for the answer. `picture`, when given, is the
   * picture that travels beside the signed request, as bytes, and the
   * press then names it by `photoBytes` and `photoSha256`.
   *
   * In an anoCloudTool every press also carries `toolChanges`, the number
   * with which the tool was opened: 409 tool changed when its owner has
   * changed it since, and nothing is done. 403 only the owner may press
   * this button. A key that is not the tool's is refused at every press,
   * with 409 wrong tool key. change_entries also takes `shown`, the number
   * of the last change of each entry as this wallet was shown it, in the
   * order of `entryIds`, and for a change `changeId`, an id that the wallet
   * makes for it, 32 random bytes as hex: 409 entry changed, and nothing is
   * written, when one of the entries was changed since; a change that was
   * sent a second time under its id is answered as done. The answers to a
   * save and to a change also have `change`, the number that the entry, or
   * the entries, carry from then on. A photo, and a picture of the tool's
   * own, goes through the picture check: 422 picture stopped: and the
   * rule, and nothing is saved.
   */
  pressAnoToolButton<T>(press: AnoToolPress, timeoutMs: number, picture?: Blob): Promise<ApiResponse<T>> {
    return picture === undefined ? this.signed('/press-anotool-button', press, false, timeoutMs) : this.signedUpload('/press-anotool-button', press, picture, timeoutMs);
  }

  /**
   * One press of a button of a tool's page whose anoSkill asks an AI
   * model: ask_small_model, Claude Haiku at Anthropic, or
   * ask_large_model, the model of OpenAI that the masterpod's setting
   * names. Such a press reads nothing that the tool saved, so it carries
   * no tool's key. It takes { values }, and for a row whose `with_photo`
   * is true one photo beside them, picked or saved:
   *
   * - `values` is the text of the boxes of the row's form, each under
   *   its box's name, and an empty object when no box holds a text: at
   *   most 20 boxes, and 20,000 characters together.
   * - `picture`, the call's own third word and no field of the press,
   *   is a photo that the member just picked: a JPEG with each side at
   *   1,568 pixels at the most, which travels beside the signed request
   *   as bytes; the press names it by `photoBytes` and `photoSha256`.
   * - `entryId` and `photoKey` name a photo that is saved already: the
   *   entry, and the key of the 720-pixel size of its photo, 32 bytes as
   *   hex, which the wallet works out from the head of that size
   *   (getAnoToolPhotoHeads). With it the masterpod opens that one size
   *   in its memory.
   *
   * The masterpod hands the row's instruction, the boxes' text and the
   * photo to the company whose model the row names, in the clear, and
   * keeps nothing of them.
   *
   * The answer is read while it arrives (LogService.postLines), each
   * line handed to `onLine` as it comes: `{ text }` for a piece of an
   * answer that is plain text; `{ searching: true }` each time the large
   * model starts a step of a web search; then one last line,
   * `{ done: true, stop, values }` for an answer that ended, or
   * `{ error }` for one that failed: `anotools busy`, `anotools
   * unavailable` or `answer cut off`. `stop` is `end`, `length` when the
   * model reached its longest answer, or `refused` when the model or
   * its company's filter declined. For a row that fills boxes, an
   * answer that ended with `end` comes whole in that last line:
   * `values` holds one text for each box that the row's `fills` names.
   * In every other last line `values` is null.
   *
   * A refusal comes with its status in place of the lines: those of
   * every press before its anoSkill runs (400 invalid toolId and invalid
   * button, 404 tool not found and button not found, 400 anoskill not
   * built); 503 small model is off and large model is off; 400 invalid
   * values and question too long; 400 invalid picture; for a picture
   * that travels beside the request, those of every press with a
   * picture (pressAnoToolButton: 400 invalid photoBytes, invalid
   * photoSha256, invalid photo, wrong photo kind and photo unreadable,
   * and 413 photo too large); for a saved
   * photo 400 invalid entryId and invalid photoKey, 503 photos are off,
   * 404 entry not found, 400 entry has no photo, 503 anotools
   * unavailable and 409 wrong photo key; 400 nothing to ask; and 429
   * total limit reached, which carries `nextAt`, the moment at
   * which the masterpod's day ends, beside `error`. The
   * wallet gives the call up when nothing arrives for JOY_SILENCE_MS.
   *
   * A press of make_layout goes the same way: the masterpod has the
   * large model write a layout from a description, has the AI server
   * check it, and keeps it in the tool under its name. It takes
   * { values, names }: `values` holds the two boxes of the row's form,
   * `description`, at most 4,000 characters, and `name`, at most 40;
   * `names` is { boxes, lists }, the names of the boxes and of the lists
   * of the tool's buttons that make documents, as the page has them. What
   * it costs counts toward the anoPod's total limit, as a question to the
   * large model does. Its answer
   * has no line of text: after the empty lines comes one last line,
   * `{ done: true, name, note }`, where `note` is what the model wrote
   * about a thing that it left out and is empty when it left nothing
   * out, or `{ error }`, which is `layout not made` when nothing is
   * kept, or one of the three of a question. Its refusals: 503 large
   * model is off and documents are off, 400 invalid values and invalid
   * names, 409 too many layouts, and 429 total limit reached.
   */
  askAnoToolModel(press: AnoToolPress, onLine: (line: unknown) => void, picture?: Blob): Promise<ApiResponse<LinesRead>> {
    const sent = picture === undefined ? this.session.sign('/press-anotool-button', press) : this.formOf('/press-anotool-button', press, picture);
    if (!sent) return Promise.resolve({ ok: false, status: 0, body: { error: this.lang.words().api.noSession } as unknown as LinesRead });
    return this.log.postLines(BASE + '/press-anotool-button', sent, onLine, JOY_SILENCE_MS);
  }

  /** One size of the photos of some entries of a tool: the ids of 1 to 30 entries, each once, and `thumbnail`, or `medium` for one entry. The answer holds one for each id, in the order of the ids: that size as it lies in the photo's file, encrypted to the pod's own key, as base64 (CryptoService.openToolPhoto opens it); `picture` is null for an entry that has no photo, that is not there or has ended, and when the masterpod's bucket does not have the file. The request carries no tool's key. 503 photos are off, 400 invalid toolId, invalid entryIds and invalid size, 404 tool not found. In an anoCloudTool the size is encrypted to the tool's own key, and `picture` is null also for an entry that the tool's settings keep from this pod; for the photos of a document that the pod can open, `document` names it, with the tool's key. `timeoutMs` is how long the wallet waits for the answer. */
  getAnoToolPhotos(toolId: string, entryIds: string[], size: AnoToolPhotoSize, timeoutMs: number, document: { documentId: string; toolKey: string } | null = null): Promise<ApiResponse<{ photos: { entryId: string; picture: string | null }[] }>> {
    return this.signed('/get-anotool-photos', { toolId, entryIds, size, ...document }, false, timeoutMs);
  }

  /** The heads of the sizes of the photos of some entries of a tool, 1 to 30 ids, each once. The answer holds one for each id, in the order of the ids: `heads`, the first 1,601 bytes of each encrypted size of the entry's photo, in the order of the sizes, each as base64; null as `picture` is null in getAnoToolPhotos. From a head the wallet works out the key of that size (CryptoService.toolPhotoKey), which a press of make_keeper carries. 503 photos are off, 400 invalid toolId and invalid entryIds, 404 tool not found. In an anoCloudTool as getAnoToolPhotos says, `document` included. `timeoutMs` is how long the wallet waits for the answer. */
  getAnoToolPhotoHeads(toolId: string, entryIds: string[], timeoutMs: number, document: { documentId: string; toolKey: string } | null = null): Promise<ApiResponse<{ photos: { entryId: string; heads: string[] | null }[] }>> {
    return this.signed('/get-anotool-photo-heads', { toolId, entryIds, ...document }, false, timeoutMs);
  }

  /** Deletes a tool of this pod's own, with everything that was saved in it, an anoCloudTool for everybody in it: 200 { toolId }. From then on every request for that tool is answered 404 tool not found. 400 invalid toolId, 404 tool not found. `timeoutMs` is how long the wallet waits for the answer. */
  deleteAnoTool(toolId: string, timeoutMs: number): Promise<ApiResponse<{ toolId: string }>> {
    return this.signed('/delete-anotool', { toolId }, false, timeoutMs);
  }

  /** One document of a tool, for the wallet's box: the request carries the tool's key, with which the masterpod opens the document, and the answer is an AnoToolDocument. 400 invalid toolId, invalid documentId and invalid toolKey, 404 tool not found and document not found, 409 wrong tool key. `timeoutMs` is how long the wallet waits for the answer. */
  getAnoToolDocument(toolId: string, documentId: string, toolKey: string, timeoutMs: number): Promise<ApiResponse<AnoToolDocument>> {
    return this.signed('/get-anotool-document', { toolId, documentId, toolKey }, false, timeoutMs);
  }

  /**
   * The Word file of one document. The masterpod opens the document with
   * the tool's key, reads the 720-pixel sizes of its photos and of the
   * tool's own pictures that its layout names from its bucket, opens
   * each in its memory with the key that came for it, and has the AI
   * server build the file; it keeps no file. The answer is the file's
   * name, which is the document's title and .docx, and the file as
   * base64, up to about 33 MB of JSON. 503 documents are off; 400
   * invalid toolId, invalid documentId, invalid toolKey, invalid
   * photoKeys, invalid pictureKeys, invalid timeZone and invalid
   * language; 404 tool not found and document not found; 409 wrong tool
   * key, wrong photo key and photos too large; 503 photos are off,
   * anotools busy and anotools unavailable. `timeoutMs` is how long the
   * wallet waits for the answer.
   *
   * The call is not on the Log page (quiet): the activity log keeps the
   * answers of the newest calls in the page's memory, and this answer is
   * a whole Word file.
   */
  downloadAnoToolDocument(download: AnoToolDownload, timeoutMs: number): Promise<ApiResponse<{ fileName: string; docx: string }>> {
    return this.signed('/download-anotool-document', download, true, timeoutMs);
  }

  /** Deletes one document of a tool: 200 { documentId }. Its entries and their photos stay. 400 invalid toolId and invalid documentId, 404 tool not found and document not found, and in an anoCloudTool 403 not your document for anybody but its maker and the tool's owner. `timeoutMs` is how long the wallet waits for the answer. */
  deleteAnoToolDocument(toolId: string, documentId: string, timeoutMs: number): Promise<ApiResponse<{ documentId: string }>> {
    return this.signed('/delete-anotool-document', { toolId, documentId }, false, timeoutMs);
  }

  /** The pictures of a tool's own, such as a logo that the member uploaded: one AnoToolPicture for each, in the order of the names. The wallet opens `thumbnail` as it opens the small size of a photo, with the picture's id in the place of the entry's id (CryptoService.openToolPhoto), and works out the key of the 720-pixel size from `head`, for a download (CryptoService.toolPhotoKey). The request carries no tool's key. 503 photos are off, 400 invalid toolId, 404 tool not found. `timeoutMs` is how long the wallet waits for the answer. */
  getAnoToolPictures(toolId: string, timeoutMs: number): Promise<ApiResponse<{ pictures: AnoToolPicture[] }>> {
    return this.signed('/get-anotool-pictures', { toolId }, false, timeoutMs);
  }

  /**
   * Saves the typed words of one form, or the ticks of one list, of a
   * tool's page: `bytes` is what this wallet encrypted, as base64, at
   * most 100,000 bytes, and the masterpod writes it over the row of that
   * tool, kind and name; null deletes the row. 200 { kind, name }. The
   * masterpod is handed no key for these bytes. `name` is 1 to 24 small
   * letters, digits or underscores with a letter first: any other name
   * is answered 400 invalid typed. 400 invalid toolId, 404 tool not
   * found, 409 too many typed when the tool has its 40 rows and none of
   * that kind and name. `timeoutMs` is how long the wallet waits for the
   * answer.
   *
   * The call is not on the Log page (quiet), as the wallet's reads that
   * come every few seconds are not: it goes out every few seconds while
   * a member types.
   */
  saveAnoToolTyped(toolId: string, kind: 'form' | 'list', name: string, bytes: string | null, timeoutMs: number): Promise<ApiResponse<{ kind: string; name: string }>> {
    return this.signed('/save-anotool-typed', { toolId, kind, name, bytes }, true, timeoutMs);
  }

  /**
   * One message of a member in the tool maker: the chat's words, oldest
   * first, with the member's new message last, in the form that askJoy
   * sends them, the opened memory file as text, `changes`, the id of
   * the kept tool that the member wants changed, or null for a new tool,
   * and `message`, an id that the wallet made for this message, 32 hex
   * characters: the masterpod's word on where the message stands names
   * it (getToolMakerMessage).
   * All of it travels in the clear inside the signed request: the
   * masterpod hands it to OpenAI's model, which answers as Joy and makes
   * the tool. No message carries a picture. What a message costs counts
   * toward the pod's tools limit and toward its total limit, the
   * masterpod's two limits by cost. `keys` is for a new anoCloudTool
   * alone: the keys that this wallet made for it, new ones with every
   * message, of which the masterpod takes the ones of the message with
   * which it writes the draft for the first time. They do not go to OpenAI.
   *
   * The answer is read while it arrives (LogService.postLines), each
   * line handed to `onLine` as it comes: `{ text }` for a piece of Joy's
   * words; `{ making: true }` each time she begins to hand a tool over,
   * also when the masterpod's check then refuses that tool, which she
   * corrects in the same answer; `{ tool }` when a hand-over was taken
   * and the pod's draft is written under that id, 64 hex characters,
   * which can come more than once in one answer; then one last line,
   * `{ done: true, stop }` for an answer that ended (`stop` a JoyStop),
   * `{ error }` for one that failed: `joy busy`, `joy unavailable` or
   * `joy was cut off`, or `{ stopped: true }` for one that the member
   * stopped (stopToolMaker). An answer that ended can hold no words at all:
   * Joy then used every request that one message has without answering.
   * A draft that was written stays when the answer fails after it.
   *
   * A refusal comes with its status in place of the lines: 400 bad
   * request shape, invalid messages, conversation too long, memory too
   * long and invalid toolId; 404 tool not found, when `changes` names no
   * kept tool of this pod; 503 tool maker is off; for a new tool while
   * the pod has no draft, 409 too many tools, which carries `perPod`
   * beside `error`, and 429 too many tools today, which carries `nextAt`
   * and `perDay`; 429 total limit reached and 429 tools limit reached,
   * each of which carries `nextAt`, the
   * moment at which the masterpod's day ends; 409 joy is still answering, while the pod's
   * message before is still under way at the masterpod; 400 invalid
   * message; and 503 anotools unavailable.
   *
   * The wallet gives the call up when nothing arrives for JOY_SILENCE_MS.
   * `leave` ends the reading from outside, when the member leaves the
   * tool maker: the connection closes. Neither stops Joy: once the
   * masterpod has taken a message, it carries her work to its end
   * whether this wallet is connected or not.
   */
  askToolMaker(messages: JoyMessage[], memory: string, changes: string | null, keys: AnoCloudToolKeys | null, message: string, onLine: (line: unknown) => void, leave: AbortSignal): Promise<ApiResponse<LinesRead>> {
    const envelope = this.session.sign('/ask-tool-maker', { messages, memory, message, ...(changes === null ? {} : { changes }), ...(keys === null ? {} : { anocloudtool: keys }) });
    if (!envelope) return Promise.resolve({ ok: false, status: 0, body: { error: this.lang.words().api.noSession } as unknown as LinesRead });
    return this.log.postLines(BASE + '/ask-tool-maker', envelope, onLine, JOY_SILENCE_MS, leave);
  }

  /**
   * Where the pod's last message in the tool maker stands: `message` is
   * a ToolMakerMessage, or null for a pod that sent none in the last 24
   * hours. The request carries nothing. 503 anotools unavailable.
   * `timeoutMs` is how long the wallet waits for the answer.
   *
   * The call is not on the Log page (quiet), as the wallet's reads that
   * come every few seconds are not. It goes out when the tool maker
   * opens, and then every 5 seconds while Joy is at work on a message
   * whose answer this wallet does not read itself; once when a message's
   * request got no answer, and after a message was refused because the
   * one before is still under way; every second, ten times at the most,
   * after the member's yes to stopping a message about another thing;
   * and from the address to which the notification of an answer leads.
   */
  getToolMakerMessage(timeoutMs: number): Promise<ApiResponse<{ message: ToolMakerMessage | null }>> {
    return this.signed('/get-tool-maker-message', {}, true, timeoutMs);
  }

  /** Asks the masterpod to stop the pod's message in the tool maker that carries this id: Joy's work on it ends within about 5 seconds, and a draft that was written by then stays. 200 { message }, the pod's ToolMakerMessage as it stands right after the stop was written, which still says `working`; a message that has ended, and another id than the pod's last message has, are answered the same way and stop nothing. 400 invalid message; 503 anotools unavailable. `timeoutMs` is how long the wallet waits for the answer. */
  stopToolMaker(message: string, timeoutMs: number): Promise<ApiResponse<{ message: ToolMakerMessage | null }>> {
    return this.signed('/stop-tool-maker', { message }, false, timeoutMs);
  }

  /** The pod's draft, the tool that Joy made in the tool maker and that the member has not kept yet: `draft` is null when the pod has none; `effects` says, for a draft that changes a kept tool, what keeping it does to what that tool saved, and is null otherwise; `keep` says whether the pod can keep a new tool now. The request carries nothing. 503 anotools unavailable. `timeoutMs` is how long the wallet waits for the answer. */
  getAnoToolDraft(timeoutMs: number): Promise<ApiResponse<{ draft: AnoToolDraft | null; effects: AnoToolDraftEffects | null; keep: AnoToolKeep }>> {
    return this.signed('/get-anotool-draft', {}, false, timeoutMs);
  }

  /** Keeps the pod's draft, by the draft's id: 200 { toolId }, the id of the kept tool. A new tool keeps the draft's own id, with what the member saved while trying it. A draft that changes a kept tool is written into that tool, whose id is answered, and what was saved while trying it is deleted with the draft. 400 invalid toolId; 404 tool not found, when the id names no draft of this pod; for a new tool 409 too many tools, which carries `perPod`, and 429 too many tools today, which carries `nextAt` and `perDay`; for a change 409 tool is gone, when the kept tool is not there; 503 anotools unavailable. A refused keep writes nothing. `timeoutMs` is how long the wallet waits for the answer. */
  keepAnoTool(toolId: string, timeoutMs: number): Promise<ApiResponse<{ toolId: string }>> {
    return this.signed('/keep-anotool', { toolId }, false, timeoutMs);
  }

  /** Who is in an anoCloudTool. 400 invalid toolId, 404 tool not found, also for an ordinary anoTool. `timeoutMs` is how long the wallet waits for the answer, as for the five requests under this one. */
  listAnoCloudToolPeople(toolId: string, timeoutMs: number): Promise<ApiResponse<AnoCloudToolPeople>> {
    return this.signed('/list-anocloudtool-people', { toolId }, false, timeoutMs);
  }

  /** Invites somebody to an anoCloudTool of this pod's own: `secret` is the tool's secret, encrypted to that person's chat keys, 1,725 bytes as hex. 201, or 200 when they have an open invitation to it already. 400 invalid toolId, invalid anopodId and invalid secret; 404 tool not found; 409 tool is a draft, invitee cannot be invited (no personal anoPod with a finished setup), already in the tool, and no place left, which carries `people`, how many the tool has. */
  inviteToAnoCloudTool(toolId: string, anopodId: string, secret: string, timeoutMs: number): Promise<ApiResponse<Record<string, never>>> {
    return this.signed('/invite-to-anocloudtool', { toolId, anopodId, secret }, false, timeoutMs);
  }

  /** Takes back an invitation to an anoCloudTool of this pod's own: 200, also when there was none. 400 invalid toolId and invalid anopodId; 404 tool not found; 409 already in the tool when the person has accepted meanwhile. */
  withdrawAnoCloudToolInvite(toolId: string, anopodId: string, timeoutMs: number): Promise<ApiResponse<Record<string, never>>> {
    return this.signed('/withdraw-anocloudtool-invite', { toolId, anopodId }, false, timeoutMs);
  }

  /** Answers an invitation to an anoCloudTool, with yes or no, and with a yes what the person agreed to: 200 { toolId }. 400 invalid toolId and invalid accept; 404 invitation not found for a yes to an invitation that is no longer there. */
  answerAnoCloudToolInvite(toolId: string, accept: boolean, agreed: AnoCloudToolAgreed, timeoutMs: number): Promise<ApiResponse<{ toolId: string }>> {
    return this.signed('/answer-anocloudtool-invite', accept ? { toolId, accept, agreed } : { toolId, accept }, false, timeoutMs);
  }

  /** Takes this pod out of an anoCloudTool of somebody else's: 200 { toolId }, also when it was not in it. What it saved there stays. 400 invalid toolId; 409 the owner cannot leave. */
  leaveAnoCloudTool(toolId: string, timeoutMs: number): Promise<ApiResponse<{ toolId: string }>> {
    return this.signed('/leave-anocloudtool', { toolId }, false, timeoutMs);
  }

  /** Takes somebody out of an anoCloudTool of this pod's own: 200, also when they were not in it. What they saved there stays. 400 invalid toolId and invalid anopodId; 404 tool not found. */
  removeFromAnoCloudTool(toolId: string, anopodId: string, timeoutMs: number): Promise<ApiResponse<Record<string, never>>> {
    return this.signed('/remove-from-anocloudtool', { toolId, anopodId }, false, timeoutMs);
  }

  // --- level setup: the anoStore, the tools that approved makers made ---
  //
  // All seven are for a personal anoPod: a business pod is answered 403
  // not for a business pod. When the masterpod's database gives no answer,
  // each answers 503 anostore unavailable. A tool of the anoStore is one
  // folder of files, which the masterpod hands out to anybody (the
  // wallet's server program serves them under the tool's own host name,
  // in its edition "anostore"). A member
  // adds one, and the added tool is a tool of the pod like one that Joy
  // made: /list-anotools lists it, /get-anotool opens it, /delete-anotool
  // deletes it, and the six requests about the people in an anoCloudTool
  // work for an added tool that is one. What an added tool saves is its
  // data store: records, each a name and a JSON value, which are rows at
  // the masterpod while the tool is in use and for an hour after, and
  // then one encrypted blob, of which the masterpod keeps the last ten.
  // `timeoutMs` is how long the wallet waits for the answer of each.

  /** The tools of the anoStore, the newest first: what the page "anoStore" lists. */
  listAnoStore(timeoutMs: number): Promise<ApiResponse<{ tools: AnoStoreTool[] }>> {
    return this.signed('/list-anostore', {}, false, timeoutMs);
  }

  /** One tool of the anoStore, with the text of its about.md. 400 invalid storeToolId, 404 tool not found. */
  getAnoStoreTool(storeToolId: string, timeoutMs: number): Promise<ApiResponse<AnoStoreToolAbout>> {
    return this.signed('/get-anostore-tool', { storeToolId }, false, timeoutMs);
  }

  /** Adds a tool of the anoStore to this pod: 200 { toolId }, the added tool's id. `cloud` is null for a tool that the member has alone. For one that the member will use with people whom they invite it is the keys of a new anoCloudTool, which this wallet made (AnoCloudToolKeys): the masterpod encrypts the added tool's blobs to that key pair, and only a tool that is cloud enabled can be added so. Whether the added tool is an anoCloudTool is settled here and never changes. 400 invalid storeToolId, invalid cloud and tool is not cloud enabled; 404 tool not found; 409 too many tools, which carries `perPod`. */
  addAnoStoreTool(storeToolId: string, cloud: AnoCloudToolKeys | null, timeoutMs: number): Promise<ApiResponse<{ toolId: string }>> {
    return this.signed('/add-anostore-tool', { storeToolId, cloud }, false, timeoutMs);
  }

  /**
   * One request of the page of an added tool to its data store. `taken`
   * names what is asked (`do`) and carries what that takes:
   *
   *   get     { names }             200 { records }, the records of those
   *                                 names, each [name, value, change number]
   *   list    { prefix }            200 { names }, the names that begin
   *                                 with that text
   *   find    { query }             200 { records }, the records that fit,
   *                                 in the asked order
   *   count   { query }             200 { count }, how many fit
   *   load    { after }             200 { records, next }: every record in
   *                                 the order of the names, as many as one
   *                                 answer carries, from the name `after`
   *                                 on; `next` is there when more follow
   *   write   { set, remove, expect }
   *                                 200 { changes, bytes, change }: `set`
   *                                 is a list of [name, value], `remove` a
   *                                 list of names, `expect` a list of
   *                                 [name, change number] or absent; all of
   *                                 it is written, or nothing
   *   changes { since }             200 { change, restores, names }: the
   *                                 names of the records that somebody else
   *                                 has written or removed since the change
   *                                 number `since`
   *
   * The tool's id is this wallet's own and stands last, so nothing in
   * `taken` can name another tool. A data store that is closed, because
   * the tool was not used for an hour, is answered 409 data store closed
   * with { blobId, head }: the wallet works the key of that blob out,
   * hands it over (openAnoStoreData) and sends the request again. What the
   * data store itself refuses carries `code`, which the tool's page is
   * told: 400 wrong, 413 too-large, 409 full, 409 changed with `names`,
   * and 409 gone. Also 400 invalid toolId and invalid do, and 404 tool not
   * found for an id that names no added tool that this pod uses. The
   * answer is not written into the wallet's log: it can hold ten megabytes
   * of a tool's records.
   */
  anoStoreData(toolId: string, taken: AnoStoreRequest, timeoutMs: number): Promise<ApiResponse<unknown>> {
    return this.signed('/anostore-data', { ...taken, toolId }, true, timeoutMs);
  }

  /** Hands the masterpod the key of the newest blob of an added tool, 32 bytes as hex, which this wallet worked out from the blob's head (CryptoService.storeBlobKey): the masterpod decrypts the blob with it, writes every record as a row, and the data store is open. It holds the key in its memory for this one request and writes it nowhere. 200 { open: true, records, bytes }, and { open: true } alone for a data store that somebody else in the tool opened meanwhile. 400 invalid toolId, invalid blobId and invalid key; 404 tool not found; 409 not the newest blob, with { blobId, head } of the newest one; 409 wrong key. */
  openAnoStoreData(toolId: string, blobId: string, key: string, timeoutMs: number): Promise<ApiResponse<{ open: boolean; records?: number; bytes?: number }>> {
    return this.signed('/open-anostore-data', { toolId, blobId, key }, false, timeoutMs);
  }

  /** The blobs of an added tool, the newest first: what the wallet shows as the tool's earlier saves. Beside them `kept`, how many blobs of a tool the masterpod keeps, and `minutesOpen`, after how many minutes without a use it makes one: the page of the earlier saves says both. Only the tool's owner is answered. 400 invalid toolId; 404 tool not found, also for somebody else in an anoCloudTool. */
  listAnoStoreSaves(toolId: string, timeoutMs: number): Promise<ApiResponse<{ saves: AnoStoreSave[]; kept: number; minutesOpen: number }>> {
    return this.signed('/list-anostore-saves', { toolId }, false, timeoutMs);
  }

  /** Has one of an added tool's blobs restored, with that blob's key, 32 bytes as hex, as openAnoStoreData takes one: the masterpod first writes the records as they are as a new blob, when something was written since the newest one, and then puts the chosen blob's records in their place. 200 { restored: true, records, bytes }. Only the tool's owner is answered. 400 invalid toolId, invalid blobId and invalid key; 404 tool not found and blob not found; 409 wrong key. */
  restoreAnoStoreSave(toolId: string, blobId: string, key: string, timeoutMs: number): Promise<ApiResponse<{ restored: boolean; records: number; bytes: number }>> {
    return this.signed('/restore-anostore-save', { toolId, blobId, key }, false, timeoutMs);
  }

  // --- the analytics page ---------------------------------------------------

  /** The analytics page's one request: the numbers of active daily users. The masterpod answers it to the anoPods of its setting ANALYTICS_ANOPODS and refuses every other with 403 not for this anopod; it makes nobody an active daily user. */
  getActiveDailyUsers(quiet = false): Promise<ApiResponse<ActiveDailyUsersAnswer>> {
    return this.signed('/get-active-daily-users', {}, quiet);
  }

  // --- plumbing -----------------------------------------------------------

  /** A signed call: the envelope for the masterpod's `path`, posted through the proxy. With `timeoutMs` the wait is capped as log.service says; the read of a post's comments passes one, and so do the start of a payment on a site, the question whether it is complete, a press of an anoTool's button that carries no picture, the two requests for an anoTool's photos, the delete of an anoTool, the three requests of an anoTool's document, the request for an anoTool's own pictures, the save of its typed words, the read of where the pod's last message in the tool maker stands and the stop of that message, the read of the pod's draft, the keeping of a draft, the six requests about the people in an anoCloudTool, and the seven requests of the anoStore. */
  private signed<T>(path: string, body: object, quiet = false, timeoutMs?: number): Promise<ApiResponse<T>> {
    const envelope = this.session.sign(path, body);
    if (!envelope) return Promise.resolve({ ok: false, status: 0, body: { error: this.lang.words().api.noSession } as T });
    return this.post<T>(path, envelope, quiet, timeoutMs);
  }

  private post<T>(path: string, body: unknown, quiet = false, timeoutMs?: number): Promise<ApiResponse<T>> {
    return this.log.post<T>(BASE + path, body, quiet, timeoutMs);
  }

  /** A signed call that carries a photo as bytes: the form of formOf, posted through the proxy, with the wait capped at `timeoutMs`. /add-keeper is sent so, a press of an anoTool's button that carries a picture, and /send-chat-photo. One part of a video's file is sent so too, under the part's name `part`, and `quiet`, so that a part that is taken leaves no line in the wallet's log. */
  private signedUpload<T>(path: string, body: object, photo: Blob, timeoutMs: number, name: 'photo' | 'part' = 'photo', quiet = false): Promise<ApiResponse<T>> {
    const form = this.formOf(path, body, photo, name);
    if (form === null) return Promise.resolve({ ok: false, status: 0, body: { error: this.lang.words().api.noSession } as T });
    return this.log.upload<T>(BASE + path, form, timeoutMs, quiet);
  }

  /** The form in which a photo travels: its first part, `request`, is the envelope for the masterpod's `path` as JSON, and its second part, `photo`, the photo's bytes as they are. The masterpod reads the first part and checks it before it keeps a byte of the second, so the order is fixed. The part carries the word photo as its file name and never the name that the file has on the phone. One part of a video's file travels in the same form, its second part under the name `part`. Null when no session is open. */
  private formOf(path: string, body: object, photo: Blob, name: 'photo' | 'part' = 'photo'): FormData | null {
    const envelope = this.session.sign(path, body);
    if (!envelope) return null;
    const form = new FormData();
    form.append('request', JSON.stringify(envelope));
    form.append(name, photo, name);
    return form;
  }
}
