import { Injectable, computed, inject, signal } from '@angular/core';
import type { StickerSet } from '../stickers';
import { ChatKeys, CryptoService, Envelope, HybridPublicKey, SessionKeys } from './crypto.service';
import type { AnoCloudToolNews, ChatVideoSettings, LiveNow, LiveStreamNews, RoomsAnswer } from './masterpod-api.service';
import { Bytes } from './passkey.service';

/** What /check-anopod-status answers, the three counts and, since 2026-11-08, the role included (wallet spec 4.3); since 2026-11-29 also `business`, and since the anoBox `anoBoxNew`, each told at its field. */
export interface StatusAnswer {
  anopodId: string;
  vouched: boolean;
  vouchCount: number;
  setupComplete: boolean;
  isSeed: boolean;
  isSuperSeed: boolean;
  bucketOneImages: number;
  bucketTwoImages: number;
  bucketTwoInfos: number;
  /** The pod's live appointment (masterpod spec 16): moderator, attestor, validator or masterPod (the last two since 2026-11-10, masterpod spec 16.7), or null when it holds none; an older masterpod sends no field. */
  role?: 'moderator' | 'attestor' | 'validator' | 'masterPod' | null;
  /** A business pod's facts and where its vouching by the moderators stands (masterpod spec 39.6; wallet spec 14.4); null for a personal anoPod; an older masterpod sends no field. */
  business?: BusinessStatus | null;
  /** How many posts arrived in this pod's anoBox since it last opened it, counted to ANOBOX_NEW_MAX at the most (masterpod spec 42; wallet spec 17.1): the number on the anoBox entry of the menu. An older masterpod sends no field. */
  anoBoxNew?: number;
  /** For a moderator alone: how many help requests are pending, which is how many members wait for a moderator. The masterpod counts it, so it is the same number for every moderator on every device. No other pod's answer has the field, and a masterpod of before sends none. */
  helpPending?: number;
  /** What is new in the anoCloudTool that the request named, or null when this pod is not in it, or no longer. An answer to a request that named none has no field. */
  anocloudtool?: AnoCloudToolNews | null;
  /** The running live streams whose posts are in this pod's anoBox (the plan is forclaude/live-streams-plan-1.md); a pod that has not finished its setup and a masterpod of before send no field. */
  live?: LiveNow[];
  /** The running live stream of the site that the request named, which this pod is handed, or null. An answer to a request that named none has no field. */
  siteLive?: { liveStreamId: string } | null;
  /** What is new in the live streams that the request named, the ones of them that this pod is handed. An answer to a request that named none has no field. */
  liveStreams?: LiveStreamNews[];
  /** The pod's number of anoShare: the masterpod raises it by one at every change that concerns this pod: a circle of its own or its people, an invitation to it or its answer, a keeper that is shared with it or taken out again, a like or a comment on a shared keeper that it is shown, and the end of the check of a video that it shares. 0 for a pod that nothing of anoShare has touched. A page that shows something of anoShare reads it again when the number is another one (anoshare.service). A masterpod of before sends no field. */
  anoShare?: number;
}

/** The `business` of /check-anopod-status (masterpod spec 39.6). `person` is the personal anoPod that the open request names or, once the pod is vouched, that the approved request named: its id is a part of the pod's public ledger id (docs/public-ledger-id.md, section 9). `approvals` is 0, 1 or 2. `anoCheck` is null until the pod is vouched, then pending, and checked from `anoCheckedAt` on, three months after the second approval or, since the business sites (masterpod spec 41), after the newest report about the business that a moderator upheld. Since the business license (masterpod spec 40; wallet spec 15) it also carries `paidUntil`, the date the pod's license is paid until as the masterpod's row has it, null for a pod that has bought nothing, and `active`, whether that date is still ahead. A masterpod of before sends neither. */
export interface BusinessStatus {
  kind: 'solo' | 'registered';
  name: string;
  country: string;
  registrationNumber: string | null;
  person: { anopodId: string; username: string } | null;
  requestedAt: string | null;
  approvals: number;
  declinedAt: string | null;
  vouchedAt: string | null;
  anoCheckedAt: string | null;
  anoCheck: 'pending' | 'checked' | null;
  paidUntil?: string | null;
  active?: boolean;
}

/** The two ids of docs/public-ledger-id.md, hex. */
export interface Identity {
  publicLedgerId: string;
  lookupId: string;
}

/** An anos account as the masterpod lists it: the keyBlob ciphertext (under the key blob key since 2026-11-08) and the creation, never open keys. Since 2026-11-20 the keyBlob is the account's first key blob, pair one alone, once the account has one, and the blob with both pairs only until then; firstKeyOnly says which (masterpod spec 22, wallet spec 4.11). */
export interface AnosAccountItem {
  accountId: string;
  accountType: string;
  keyBlob: string;
  /** True when keyBlob is the account's first key blob, pair one alone; false when the account has none yet and keyBlob is the blob with both pairs (2026-11-20, masterpod spec 22). An older masterpod sends no field. */
  firstKeyOnly?: boolean;
  creation: { payload: Record<string, unknown>; signatures: Record<string, string> };
  submittedAt: string | null;
  createdAt: string;
}

/** One notification as /list-notifications answers it. Since 2026-11-25 (wallet spec 4.22; masterpod spec 34) with `seq`, the row's running number on the masterpod: a later notification has a higher one. A masterpod of before sends none. */
export interface NotificationItem {
  notificationNumber: string;
  kind: string;
  referenceId: string;
  read: boolean;
  createdAt: string;
  seq?: number;
  /** For the five kinds of the anoCloudTools: the username of whoever did it, and the tool's title, as they were when the masterpod wrote the row. The tool can be gone when the row is read. Four kinds of anoShare carry the username of whoever did it, and no title: an invitation, the yes or the no to one, and newly shared keepers. */
  username?: string;
  title?: string;
}

/** What /list-notifications answers since 2026-11-25 (wallet spec 4.22; masterpod spec 34): the rows, the highest `seq` first, and three numbers of the pod's whole list, whatever the request asked for: `seq`, the highest number among the pod's notifications, 0 when it has none; `count`, how many notifications the pod has; `unread`, how many of them are unread. A masterpod of before sends the rows alone. */
export interface NotificationsAnswer {
  notifications: NotificationItem[];
  seq?: number;
  count?: number;
  unread?: number;
}

/** A keyholder's number and receiving key, as /get-keyholder-public-key answers it. */
export interface KeyholderPublicKey {
  keyholderId: number;
  receivingKey: HybridPublicKey;
}

/**
 * One browser tab is one anoPod (wallet spec 8.3). Everything secret lives
 * here in plain fields, never in a signal and never on the wire, and dies
 * with the tab; what the pages show is in signals. The session keys sign
 * every masterpod and keyholder request (sign()); the next-step rule is
 * nextStep().
 */
@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly crypto = inject(CryptoService);

  // --- secrets, never in a signal and never on the wire -------------------
  private sessionKeys: SessionKeys | null = null;
  private prfOutput: Bytes | null = null;
  /** The key blob key (CryptoService.deriveKekKeys), what the account key blobs open under since 2026-11-08; set with the PRF output at every unlock and create. */
  private keyBlobKey: Bytes | null = null;
  private encryptionKey: Bytes | null = null;
  private chatKeys: ChatKeys | null = null;
  private identity: Identity | null = null;

  /** Room keys unwrapped this session, by chat room id. */
  readonly roomKeys = new Map<string, Bytes>();

  /** The keyholders' receiving keys, fetched once per session, by keyholder number. */
  readonly keyholderKeys = new Map<number, KeyholderPublicKey>();

  // --- what the pages show --------------------------------------------------
  readonly anopodId = signal<string | null>(null);
  readonly username = signal('');
  readonly firstName = signal('');
  readonly lastName = signal('');
  readonly status = signal<StatusAnswer | null>(null);
  readonly hasPrf = signal(false);
  readonly hasKeyBlobKey = signal(false);
  readonly hasEncryptionKey = signal(false);
  readonly hasChatKeys = signal(false);
  readonly hasIdentity = signal(false);
  /** The credential id, hex, of the passkey that opened this session; the Passkeys page marks it, and, since 2026-11-19, the passkey check asks the device for this one passkey at every button that ends in something signed with an account's key (passkey-check.ts, wallet spec 8.9); since 2026-11-20 its answer, given for exactly what was built, goes to the signing server with the request (askSigningPasskey). */
  readonly passkeyCredentialId = signal<string | null>(null);
  /** The pod's anos accounts from /list-anos-accounts. */
  readonly accounts = signal<AnosAccountItem[]>([]);
  /** The notifications in memory, newest first, null until the first answer of /list-notifications. Until 2026-11-25 it was that route's latest answer, the newest 100, set anew every 5 seconds. Since then (wallet spec 4.22; the plan is forclaude/notifications-page-plan-1.md) the first read of a login brings the newest 30, the shell's 5-second read brings only the rows that are new, which go on top, and the Notifications page's "Show older" puts older rows at the end. A read that brings no row does not set it anew. */
  readonly notifications = signal<NotificationItem[] | null>(null);
  /** The list's `seq` (2026-11-25, masterpod spec 34): the `seq` of the answer of /list-notifications that was last put into the list, which the next read of what is new sends as `since`, and up to which the Notifications page marks everything read. Null while there is no list, and after an answer that carried no number (a masterpod of before): the next read then asks for the first page. */
  notificationsSeq: number | null = null;
  /** The list's `count` (2026-11-25): how many notifications the pod has in all, by the answer that was last put into the list. "Show older" stands on the Notifications page while the list holds fewer rows. */
  readonly notificationsCount = signal(0);
  /** The list's `unread`: how many of the pod's notifications are unread, all of them and not only the rows in memory. It is the number on the Notifications entry of the menu, on its Home tile and in the heading of Home's Notifications list. Until 2026-11-25 it was the unread rows among the newest 100, as a list. */
  readonly unread = signal(0);
  /** How many times a first page was put into the list (putNotifications). The Notifications page reads it: with a filter on, it reads that filter's first page again each time. */
  readonly notificationPages = signal(0);
  /** How many answers of /mark-notifications-read have come (putNotificationsRead). An answer of /list-notifications that was asked for before a mark's answer came can carry the rows and the number of before the mark, so it is dropped: whoever asks looks at this count before and after. */
  notificationMarks = 0;
  /** The clock's minute, as a signal (2026-11-25; wallet spec 4.22). A row of the Notifications page words its time by the clock ("Just now", "5 min ago", "3 h ago", "Yesterday"). The page reads this signal, so those words are drawn again each minute and at midnight. Since the Home screen's change (wallet spec 18) the rows of Home's Notifications list read it too. The shell's 5-second read of the notifications looks at the clock; it runs for every logged-in pod, before setup is complete too, but not in the analytics edition. */
  readonly minute = signal(Math.floor(Date.now() / 60_000));
  /** The chat list in memory (the rooms, the invites to this pod, the join requests on its rooms), null until the first answer of /list-chat-rooms. Until 2026-11-24 it was that route's latest answer, set anew every 5 seconds. Since then (wallet spec 4.17; chat.service.ts) only the first read of a login and the read after a person's own action bring the whole list; the shell's 5-second read and the Chat page's opening bring what is new, which is put into this list, and the open conversation's read writes the members' seen positions into it. It is set anew only when something in it changed. */
  readonly chatRooms = signal<RoomsAnswer | null>(null);
  /** The number of that list (2026-11-24, masterpod spec 29): the `seq` of the answer of /list-chat-rooms that was last put into it, which the next read of what is new sends as `since`. Null while there is no list, and after an answer that carried no number (a masterpod of before): the next read then asks for the whole list. */
  chatRoomsSeq: number | null = null;
  /** What the masterpod said about a video in a chat, with the last whole chat list (ChatVideoSettings): how many videos a pod sends into posts and chats in 24 hours, the largest file and the longest video. Null until that list has come, and while the masterpod has videos off: a conversation then has no button for a video. */
  readonly chatVideo = signal<ChatVideoSettings | null>(null);
  /** The wallet's stickers, for a chat and for a comment under a post, as /list-stickers answered them for this login: the sets in the order of their row. Null until that answer has arrived; stickers.service asks for it once after each login, when a conversation or the comments under a post are first opened, whichever comes first. */
  readonly stickerSets = signal<StickerSet[] | null>(null);
  /** The rooms with unread messages: a room whose newest message is by someone else and stands above how far this pod has read in the room. How far this pod has read is the masterpod's number (chat_room_members.seen_position), so a room is unread or read on every device alike. The number comes with this pod's own entry among the room's members in the chat list, and it rises in the list in memory when the masterpod answers /mark-messages-seen, which the open conversation sends (chat.service's putSeen). It is 0 until this pod's wallet has reported a position for the room. The dot and the bold row of the Chat page, Home's list of the chats with unread messages and the number on the Chat entry of the menu all read this. */
  readonly unreadRooms = computed(() => {
    const me = this.anopodId();
    return (this.chatRooms()?.rooms ?? []).filter(
      (r) => r.lastMessage !== null && r.lastMessage.senderAnopodId !== me && r.lastMessage.position > (r.members.find((m) => m.anopodId === me)?.seenPosition ?? 0),
    );
  });
  readonly unreadRoomCount = computed(() => this.unreadRooms().length);

  readonly hasSession = computed(() => this.anopodId() !== null);
  readonly vouched = computed(() => this.status()?.vouched ?? false);
  readonly setupComplete = computed(() => this.status()?.setupComplete ?? false);
  readonly isSeed = computed(() => (this.status()?.isSeed || this.status()?.isSuperSeed) ?? false);
  /** The pod's appointed role from the status (wallet spec 4.3, 2026-11-08): moderator, attestor, validator or masterPod (the last two since 2026-11-10); null when it holds none; undefined while there is no status, or the masterpod sent no role. */
  readonly role = computed(() => this.status()?.role);
  /** The business pod's part of the status (wallet spec 14.4): null for a personal anoPod, while there is no status, and from a masterpod that sent no such field. */
  readonly business = computed(() => this.status()?.business ?? null);
  /** How many posts arrived in the pod's anoBox since it last opened it (wallet spec 17.1), from the status, which the shell reads every five seconds: the number on the anoBox entry of the menu, on its Home tile and in the heading of Home's anoBox list. 0 while there is no status, and from a masterpod that sent no such field. */
  readonly anoBoxNew = computed(() => this.status()?.anoBoxNew ?? 0);
  /** How many members wait for a moderator, from the status, which the shell reads every five seconds: the number on the Help requests entry of the moderators' menu. It goes down when a moderator starts a chat, and not when somebody opens the page. 0 for a pod that is no moderator, while there is no status, and from a masterpod that sent no such field. */
  readonly helpPending = computed(() => this.status()?.helpPending ?? 0);
  /** How many answers of /mark-anobox-seen have come (putAnoBoxSeen). A status that was asked for before a mark's answer came can carry the number of before the mark, so the shell looks at this count before and after its read and keeps the wallet's own number when it moved. Since the Home screen's change (wallet spec 18.2) Home looks at it in the same way around its read of the anoBox's lines, and keeps it with the lines of its last read. */
  anoBoxMarks = 0;

  /**
   * Opens the session: the pod, its session keys, its profile. Everything
   * else starts empty, unless the same pod unlocks again in this tab (setup
   * asking for the PRF output), which keeps what is in RAM and only replaces
   * the session keys. The two lists that an earlier wallet kept for the pod
   * in the browser's own storage are taken out of it (forgetSeenLists).
   */
  open(anopodId: string, keys: SessionKeys, username: string): void {
    if (this.anopodId() !== anopodId) this.close();
    this.sessionKeys = keys;
    this.anopodId.set(anopodId);
    this.username.set(username);
    forgetSeenLists(anopodId);
  }

  /** Drops everything: a closed tab does the same. */
  close(): void {
    this.sessionKeys = null;
    this.prfOutput = null;
    this.keyBlobKey = null;
    this.encryptionKey = null;
    this.chatKeys = null;
    this.identity = null;
    this.roomKeys.clear();
    this.keyholderKeys.clear();
    this.anopodId.set(null);
    this.username.set('');
    this.firstName.set('');
    this.lastName.set('');
    this.status.set(null);
    this.hasPrf.set(false);
    this.hasKeyBlobKey.set(false);
    this.hasEncryptionKey.set(false);
    this.hasChatKeys.set(false);
    this.hasIdentity.set(false);
    this.passkeyCredentialId.set(null);
    this.accounts.set([]);
    this.notifications.set(null);
    this.notificationsSeq = null;
    this.notificationsCount.set(0);
    this.unread.set(0);
    this.chatRooms.set(null);
    this.chatRoomsSeq = null;
    this.chatVideo.set(null);
    this.stickerSets.set(null);
  }

  /**
   * The masterpod's section 3 envelope for `path`: the payload with this
   * pod's id, the path, now, a fresh 16-byte nonce and the body, signed by
   * the session keys. Null when no session is open. The path is the
   * backend's path (/complete-setup), not the proxy's.
   */
  sign(path: string, body: object): Envelope | null {
    const anopodId = this.anopodId();
    if (!this.sessionKeys || anopodId === null) return null;
    const payload = { anopodId, path, timestamp: new Date().toISOString(), nonce: this.crypto.randomHex(16), body };
    return { payload, signatures: this.crypto.signPayload(this.sessionKeys, payload) };
  }

  // --- the secrets ----------------------------------------------------------

  setPrfOutput(output: Bytes | null): void {
    this.prfOutput = output;
    this.hasPrf.set(output !== null);
  }

  getPrfOutput(): Bytes | null {
    return this.prfOutput;
  }

  setKeyBlobKey(key: Bytes | null): void {
    this.keyBlobKey = key;
    this.hasKeyBlobKey.set(key !== null);
  }

  getKeyBlobKey(): Bytes | null {
    return this.keyBlobKey;
  }

  setEncryptionKey(key: Bytes | null): void {
    this.encryptionKey = key;
    this.hasEncryptionKey.set(key !== null);
  }

  getEncryptionKey(): Bytes | null {
    return this.encryptionKey;
  }

  setChatKeys(keys: ChatKeys | null): void {
    this.chatKeys = keys;
    this.hasChatKeys.set(keys !== null);
  }

  getChatKeys(): ChatKeys | null {
    return this.chatKeys;
  }

  setIdentity(identity: Identity | null): void {
    this.identity = identity;
    this.hasIdentity.set(identity !== null);
  }

  getIdentity(): Identity | null {
    return this.identity;
  }

  // --- the notifications in memory (wallet spec 4.22, 2026-11-25) --------------

  /**
   * A first page of /list-notifications becomes the list in memory, and the
   * answer's three numbers the list's. The first read after a login or a
   * page load, by the shell, by the Notifications page or, since the Home
   * screen's change (wallet spec 18), by Home, and the shell's
   * read of the first page after it missed a row. An answer without the
   * numbers, from a masterpod of before, is taken as the first page too:
   * the list then has no `seq`, so the next read asks for the first page
   * again, its count is the rows that came, and its unread number the
   * unread rows among them.
   */
  putNotifications(answer: NotificationsAnswer): void {
    const rows = answer.notifications;
    const numbered = typeof answer.seq === 'number' && typeof answer.count === 'number' && typeof answer.unread === 'number';
    this.notifications.set(rows);
    this.notificationsSeq = numbered ? (answer.seq ?? null) : null;
    this.notificationsCount.set(numbered ? (answer.count ?? 0) : rows.length);
    this.unread.set(numbered ? (answer.unread ?? 0) : rows.filter((n) => !n.read).length);
    this.notificationPages.update((n) => n + 1);
  }

  /** What a read with `since` brought: the rows go on top of the list in memory, and the answer's three numbers are the list's. When no row came, the list is not set anew. One thing more: when the masterpod says that nothing is unread, every row in memory is read, whatever it said when the row came, since the answer of a mark can be lost on its way. */
  putNewNotifications(rows: NotificationItem[], seq: number, count: number, unread: number): void {
    const list = this.notifications() ?? [];
    const held = unread === 0 && list.some((n) => !n.read) ? list.map((n) => (n.read ? n : { ...n, read: true })) : list;
    if (rows.length > 0 || held !== list) this.notifications.set([...rows, ...held]);
    this.notificationsSeq = seq;
    this.notificationsCount.set(count);
    this.unread.set(unread);
  }

  /** The masterpod has marked every notification of this pod up to the number `upTo` read (/mark-notifications-read with `upTo`): every row of the list in memory up to that number is read. The unread number is the rows above it that are still unread: none, unless a row arrived while the mark was on its way. */
  putNotificationsRead(upTo: number): void {
    const list = this.notifications();
    if (list === null) return;
    const rows = list.map((n) => (n.read || (n.seq ?? 0) > upTo ? n : { ...n, read: true }));
    this.notifications.set(rows);
    this.unread.set(rows.filter((n) => !n.read).length);
    this.notificationMarks += 1;
  }

  // --- the anoBox's number (wallet spec 17.1) --------------------------------

  /** The masterpod has raised this pod's mark of its anoBox (/mark-anobox-seen): the status in memory gets the number of new posts that the mark's answer carries, 0 unless a post arrived meanwhile, so the menu's number goes at once and does not wait for the shell's next read. */
  putAnoBoxSeen(anoBoxNew: number): void {
    this.status.update((status) => (status === null ? null : { ...status, anoBoxNew }));
    this.anoBoxMarks += 1;
  }

  // --- the next-step rule (wallet spec 8.1) ---------------------------------

  /**
   * Where the pod goes next, from the status: vouching until vouched;
   * identity until setup is complete; the recovery selfie while bucket one
   * is empty; the recovery details until bucket two has an image and three
   * texts; otherwise the wallet.
   */
  nextStep(status: StatusAnswer = this.status() ?? emptyStatus()): string {
    if (!status.vouched) return '/vouching';
    if (!status.setupComplete) return '/identity';
    if (status.bucketOneImages === 0) return '/account/recovery/selfie';
    if (status.bucketTwoImages === 0 || status.bucketTwoInfos < 3) return '/account/recovery/details';
    return '/wallet';
  }
}

function emptyStatus(): StatusAnswer {
  return { anopodId: '', vouched: false, vouchCount: 0, setupComplete: false, isSeed: false, isSuperSeed: false, bucketOneImages: 0, bucketTwoImages: 0, bucketTwoInfos: 0 };
}

/**
 * Takes two lists out of the browser's own storage (localStorage) that an
 * earlier wallet kept there for the pod: how far that device had read each
 * chat (anopod-wallet.chat-seen.<anopodId>), and which things on the
 * Attesting, the Moderation and the Business pods pages it had shown
 * (anopod-wallet.work-seen.<anopodId>). This wallet keeps neither. How far
 * a pod has read a chat is the masterpod's number (unreadRooms), and the
 * three pages' numbers count what waits (work-badge.service.ts). Neither
 * list is read before it goes. A browser that refuses its storage holds
 * none.
 */
function forgetSeenLists(anopodId: string): void {
  try {
    localStorage.removeItem(`anopod-wallet.chat-seen.${anopodId}`);
    localStorage.removeItem(`anopod-wallet.work-seen.${anopodId}`);
  } catch {
    // Private mode or blocked storage: nothing was kept there.
  }
}
