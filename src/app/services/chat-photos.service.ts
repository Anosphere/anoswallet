import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { PHOTO_TEXT } from '../chat-photo';
import { CHAT_PHOTOS_HELD_BYTES, CHAT_PHOTO_GET_MS, CHAT_PHOTO_JPEG, CHAT_PHOTO_LOWER_JPEG, CHAT_PHOTO_MAX_BYTES, CHAT_PHOTO_SEND_MS, CHAT_PHOTO_SIDE } from '../constants';
import { pictureTypeOf, redrawImage } from '../images';
import { ChatService } from './chat.service';
import { CryptoService } from './crypto.service';
import { ApiError, reasonOf } from './log.service';
import { MasterpodApiService, RoomItem } from './masterpod-api.service';
import { SessionService } from './session.service';

/**
 * A photo that this wallet is sending into a chat, as that chat's
 * conversation draws it at its end: `key` names it while it has no
 * message; `url` is the wallet's own JPEG of it, as an address of the
 * browser's own; `createdAt` is when it was picked. While it waits for
 * its turn and while it is on its way, `messageId` is null and the
 * conversation writes "Sending" on it. Once the masterpod has written
 * it, `messageId` and `position` are the message's, and the entry stays
 * until the conversation has read that message itself. `after` is a
 * position in the chat: every photo message of this pod's own that the
 * chat had when the photo was picked, and every one that this wallet has
 * sent into the chat since, has a position up to it. A photo message of
 * this pod's own beyond it, which no entry names, is the photo whose
 * request is under way: its answer has not come yet, or was lost.
 */
export interface SendingPhoto {
  key: string;
  chatRoomId: string;
  url: string;
  createdAt: string;
  messageId: string | null;
  position: number;
  after: number;
}

/**
 * What became of a photo that was not sent, for the red line of its
 * chat's conversation. `stopped`: the picture check stopped it, under the
 * rule `rule`. `unavailable`: the picture check gave no answer. `limit`:
 * the pod has sent its photos of 24 hours; `perDay` is that number and
 * `nextAt` the moment at which it can send one more. `closed`: the chat
 * takes no message any more. `failed`: the photo could not be sent,
 * because no answer came or the chat's key is not there. `refused`: the
 * masterpod refused it with the words of `line`.
 */
export type PhotoOutcome =
  | { chatRoomId: string; kind: 'stopped'; rule: string }
  | { chatRoomId: string; kind: 'unavailable' }
  | { chatRoomId: string; kind: 'limit'; perDay: number; nextAt: string | null }
  | { chatRoomId: string; kind: 'closed' }
  | { chatRoomId: string; kind: 'failed' }
  | { chatRoomId: string; kind: 'refused'; line: string };

/**
 * What the box of a photo message is answered. `here`: the page's memory
 * holds the photo, and the box takes its address with hold. `none`: the
 * masterpod has no photo for the message, or what it handed out did not
 * open: the conversation then shows the message's text as it is.
 * `again`: no answer came, or the box no longer wanted the photo when
 * its turn came.
 */
export type ChatPhotoLook = 'here' | 'none' | 'again';

/**
 * A photo that the page's memory holds, decrypted: the bytes of its JPEG;
 * the address that the browser made for them, which exists only while a
 * box shows the photo; how many boxes show it at this moment; and when a
 * box last began or ended to.
 */
interface Held {
  bytes: Uint8Array;
  url: string | null;
  users: number;
  usedAt: number;
}

/**
 * A photo that boxes have asked for and that waits for its turn or is on
 * its way. Each box says, when it is asked, whether it still wants the
 * photo and whether its place is on the screen at that moment.
 */
interface Asked {
  room: RoomItem;
  messageId: string;
  pod: string | null;
  boxes: { wanted: () => boolean; onScreen: () => boolean }[];
  answer: Promise<ChatPhotoLook>;
  done: (look: ChatPhotoLook) => void;
}

/** How the masterpod's refusal of a stopped photo begins; a colon and the rule's name follow it. */
const STOPPED = 'picture stopped';

/** A photo to which no answer came is sent a second time after this long. */
const RESEND_WAIT_MS = 3_000;

/** How far a photo's end reaches: `one` ends that photo alone and the next one is sent; `chat` ends the photos that wait for the same chat; `all` ends every photo that waits, in every chat. */
type Reach = 'one' | 'chat' | 'all';

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Photos in chats, in this wallet: the sending of the photos that a
 * member picked, one after the other; the photos that the conversations
 * show, fetched one at a time, decrypted and held in the page's memory;
 * and the file that Download hands over
 * (forclaude/chat-photos-plan-1.md). A conversation draws a photo
 * message with chat-photo.component.
 *
 * SENDING. The conversation hands over the JPEGs that it drew from the
 * picked photos (drawn), after the member's tap on Send. Each becomes one
 * request, /send-chat-photo, which carries the JPEG and the chat message
 * that the photo is sent with: a message whose whole text is "[photo]"
 * (chat-photo.ts), encrypted under the room's key as every message is.
 * With it go a new id of the photo and the public halves of the key pair
 * that the photo is encrypted to, which this wallet works out from the
 * room's key and that id (CryptoService.chatPhotoPair). The photos go
 * out one after the other, in the order in which they were picked, over
 * all chats. A photo to which no answer came is sent once more, with the
 * same id, so that a photo whose answer was lost is not written twice.
 * The sending goes on while the wallet is open, whatever page of it is
 * on the screen, and it is held in the page's memory alone: a wallet
 * that is locked, logged out or loaded anew sends nothing more.
 *
 * A photo that is not sent leaves the list, and `outcomes` says what
 * became of it, for the red line of its chat: one entry for each chat,
 * which that chat's conversation takes when it is next on the screen.
 * The picture check's stop and its silence end that one photo, and so
 * does a photo that the masterpod calls invalid; the next one is sent.
 * The pod's photos of 24 hours end every photo that still waits, in
 * every chat, and so does no answer at the second try: the line to the
 * masterpod is down. A chat that takes no message any more, a chat
 * whose key is not there and every other refusal end the photos that
 * wait for that chat. Each chat that loses a photo so is told.
 *
 * THE PHOTOS THAT ARE SHOWN. The box of a photo message asks for its
 * photo by the message's id (look), when its place comes near the part
 * of the conversation that is on the screen. The requests go out one at
 * a time, a photo whose box is on the screen before the others, so that
 * on a slow connection the photo that the reader looks at arrives after
 * the time of one photo. The masterpod answers a member of the photo's
 * chat with the photo's id and the encrypted photo; this wallet works
 * the photo's key pair out from the room's key and that id and decrypts
 * the photo. The photo is then held in the page's memory and nowhere
 * else, as the bytes of its JPEG: nothing of it is written to the
 * browser's storage, and the browser is handed the bytes, as an address
 * of its own, only for as long as a box shows the photo. A photo that
 * this wallet sent is held as the JPEG that it sent, and is not fetched.
 * The memory holds CHAT_PHOTOS_HELD_BYTES bytes of photos at the most:
 * past that the photos that no box shows are let go, the ones that were
 * shown longest ago first, and such a photo is fetched again when its
 * place comes near the screen again.
 *
 * When the session ends, by Lock, by a logout or because another pod
 * unlocks in this tab, everything here is dropped.
 */
@Injectable({ providedIn: 'root' })
export class ChatPhotosService {
  private readonly api = inject(MasterpodApiService);
  private readonly chat = inject(ChatService);
  private readonly crypto = inject(CryptoService);
  private readonly session = inject(SessionService);

  /** The pod whose photos these are. Another pod in the same tab starts with nothing. */
  private pod: string | null = null;

  /** The photos that this wallet is sending, in their order: the ones that wait, the one that is on its way, and the ones that the masterpod has written and that their conversation has not read yet. */
  readonly sending = signal<SendingPhoto[]>([]);
  /** What became of the photo of each chat that was last not sent there, by the chat's id. The conversation of a chat shows its entry in its red line and takes it away (taken). */
  readonly outcomes = signal<ReadonlyMap<string, PhotoOutcome>>(new Map());
  /** How many photos this service has sent, counted: the conversation that is open reads its chat's new messages when the number changes, so that the sender's message gets its place at once. */
  readonly sent = signal(0);

  /** The JPEGs that wait to be sent, by the key of their entry in `sending`. */
  private readonly waiting = new Map<string, Blob>();
  /** True while the photos that wait are being sent. */
  private working = false;
  /** The picks counted, so that the work of a pod that is no longer logged in ends at its next step. */
  private runs = 0;
  private keys = 0;
  /** For each photo that this wallet has sent since the page was loaded: the key of its entry, by its message's id. A conversation goes on drawing the photo's row under that key when the message takes the entry's place, so that the row is not made anew at that moment (rowKey). */
  private readonly rowKeys = new Map<string, string>();

  /** The photos that the page's memory holds, by their message's id, and how many bytes they have together. */
  private readonly held = new Map<string, Held>();
  private heldBytes = 0;
  /** The photos that boxes have asked for and that wait for their turn or are on their way, by the message's id, in the order in which they were first asked for: a second box that asks for the same photo gets the same answer. */
  private readonly asked = new Map<string, Asked>();
  /** True while the photos that were asked for are being fetched, one at a time. */
  private fetching = false;

  constructor() {
    effect(() => {
      const pod = this.session.anopodId();
      untracked(() => {
        if (pod !== this.pod) this.drop(pod);
      });
    });
  }

  /** Everything that is held for the pod of before is let go: the photos that waited to be sent, and every photo in the page's memory, whose addresses are handed back to the browser. */
  private drop(pod: string | null): void {
    this.runs += 1;
    for (const one of this.sending()) URL.revokeObjectURL(one.url);
    this.sending.set([]);
    this.waiting.clear();
    this.working = false;
    this.outcomes.set(new Map());
    this.rowKeys.clear();
    for (const one of this.held.values()) if (one.url !== null) URL.revokeObjectURL(one.url);
    this.held.clear();
    this.heldBytes = 0;
    const asked = [...this.asked.values()];
    this.asked.clear();
    for (const one of asked) one.done('again');
    this.pod = pod;
  }

  // --- sending ----------------------------------------------------------------------

  /**
   * A picked photo as the JPEG that is sent: the browser decodes the
   * file, and the wallet draws it anew with its longer side at
   * CHAT_PHOTO_SIDE pixels at the most (redrawImage in ../images), so
   * nothing of the file but its pixels goes out. A drawing of more than
   * CHAT_PHOTO_MAX_BYTES bytes, which is more than the masterpod takes,
   * is drawn again at a lower factor. Null for a file that the browser
   * cannot read as a picture.
   */
  async drawn(file: Blob): Promise<Blob | null> {
    let jpeg = await redrawImage(file, CHAT_PHOTO_SIDE, CHAT_PHOTO_JPEG);
    for (const factor of CHAT_PHOTO_LOWER_JPEG) {
      if (jpeg === null || jpeg.size <= CHAT_PHOTO_MAX_BYTES) break;
      jpeg = await redrawImage(file, CHAT_PHOTO_SIDE, factor);
    }
    return jpeg !== null && jpeg.size <= CHAT_PHOTO_MAX_BYTES ? jpeg : null;
  }

  /** The JPEGs of a pick join the photos that are being sent, for the chat `room`, in their order, and the sending begins when it is not under way. `after` is the highest position of a message that the chat's conversation has read (SendingPhoto). */
  send(room: RoomItem, jpegs: Blob[], after: number): void {
    const me = this.session.anopodId();
    if (me !== this.pod) this.drop(me);
    if (me === null || jpegs.length === 0) return;
    this.taken(room.chatRoomId);
    const createdAt = new Date().toISOString();
    const more = jpegs.map((jpeg) => {
      const key = `photo-sending-${(this.keys += 1)}`;
      this.waiting.set(key, jpeg);
      return { key, chatRoomId: room.chatRoomId, url: URL.createObjectURL(jpeg), createdAt, messageId: null, position: 0, after };
    });
    this.sending.update((list) => [...list, ...more]);
    if (!this.working) void this.work(this.runs, me);
  }

  /** An entry leaves the list: the conversation of its chat has read the photo's message itself, or another chat's conversation is on the screen, which draws nothing of it. */
  landed(key: string): void {
    this.take((one) => one.key === key);
  }

  /** The key under which a conversation draws the row of the message `messageId`: the key of the entry that the photo was sent under, for a photo that this wallet sent since the page was loaded, and the message's own id for every other message. */
  rowKey(messageId: string): string {
    return this.rowKeys.get(messageId) ?? messageId;
  }

  /** The conversation of the chat `chatRoomId` has shown what became of its photo. */
  taken(chatRoomId: string): void {
    if (!this.outcomes().has(chatRoomId)) return;
    this.outcomes.update((all) => {
      const left = new Map(all);
      left.delete(chatRoomId);
      return left;
    });
  }

  /** Takes the entries that `which` names out of the list, with what waits for them, and hands their addresses back to the browser. */
  private take(which: (one: SendingPhoto) => boolean): void {
    const gone = this.sending().filter(which);
    if (gone.length === 0) return;
    for (const one of gone) {
      this.waiting.delete(one.key);
      URL.revokeObjectURL(one.url);
    }
    this.sending.update((list) => list.filter((one) => !gone.includes(one)));
  }

  /** The sending's work: the photos that wait go out one after the other, each as its own request, until none waits. */
  private async work(run: number, pod: string): Promise<void> {
    this.working = true;
    try {
      for (;;) {
        if (run !== this.runs || this.session.anopodId() !== pod) return;
        const next = this.sending().find((one) => one.messageId === null);
        const jpeg = next === undefined ? undefined : this.waiting.get(next.key);
        if (next === undefined || jpeg === undefined) return;
        const room = this.session.chatRooms()?.rooms.find((one) => one.chatRoomId === next.chatRoomId) ?? null;
        const ended: { outcome: PhotoOutcome; reach: Reach } | null = room === null ? { outcome: { chatRoomId: next.chatRoomId, kind: 'closed' }, reach: 'chat' } : await this.sendOne(room, next, jpeg, run, pod);
        if (run !== this.runs || this.session.anopodId() !== pod) return;
        if (ended === null) continue;
        // The photos that end with this one, by how far its end reaches, and each chat that loses one of them is told.
        const gone = this.sending().filter((one) => one.messageId === null && (one.key === next.key || ended.reach === 'all' || (ended.reach === 'chat' && one.chatRoomId === next.chatRoomId)));
        const told = new Map(this.outcomes());
        for (const one of gone) told.set(one.chatRoomId, { ...ended.outcome, chatRoomId: one.chatRoomId });
        this.outcomes.set(told);
        this.take((one) => gone.includes(one));
      }
    } finally {
      if (run === this.runs) this.working = false;
    }
  }

  /**
   * One photo's turn: the request is made and sent, and when no answer
   * came, once more with the same photo id. Null when the masterpod has
   * written the photo: the entry then carries the message's id and
   * position, the JPEG is held in the page's memory under that id, and
   * the conversation is told to read its chat's new messages. Otherwise
   * what became of the photo, and how far that reaches (Reach). No
   * answer is no answer at all, the wallet server's own 502 for a
   * masterpod that did not answer it, and a 502 or 504 that a server on
   * the way put in the masterpod's place.
   */
  private async sendOne(room: RoomItem, entry: SendingPhoto, jpeg: Blob, run: number, pod: string): Promise<{ outcome: PhotoOutcome; reach: Reach } | null> {
    const chatRoomId = room.chatRoomId;
    const failed: PhotoOutcome = { chatRoomId, kind: 'failed' };
    let body;
    let bytes: Uint8Array;
    try {
      const roomKey = await this.chat.roomKeyOf(room);
      if (roomKey === null) return { outcome: failed, reach: 'chat' };
      const buffer = await jpeg.arrayBuffer();
      bytes = new Uint8Array(buffer);
      const photoId = this.crypto.randomHex(32);
      const pair = await this.crypto.chatPhotoPair(roomKey, photoId);
      const publicKey = { p256: this.crypto.toHex(pair.p256Public), mlkem: this.crypto.toHex(pair.kemPublic) };
      pair.p256Secret.fill(0);
      pair.kemSeed.fill(0);
      pair.kemSecret.fill(0);
      body = { chatRoomId, photoId, publicKey, message: await this.crypto.encryptText(roomKey, PHOTO_TEXT), photoBytes: bytes.length, photoSha256: await this.crypto.sha256OfBytes(buffer) };
    } catch {
      return { outcome: failed, reach: 'chat' };
    }
    for (let tries = 0; ; tries += 1) {
      if (run !== this.runs || this.session.anopodId() !== pod) return { outcome: failed, reach: 'one' };
      const res = await this.api.sendChatPhoto(body, jpeg, CHAT_PHOTO_SEND_MS).catch(() => null);
      if (run !== this.runs || this.session.anopodId() !== pod) return { outcome: failed, reach: 'one' };
      if (res !== null && res.ok) {
        const { messageId, position } = res.body;
        this.waiting.delete(entry.key);
        this.put(messageId, bytes);
        this.rowKeys.set(messageId, entry.key);
        // The entry takes its message's id and position, and the photos that still wait for the same chat lie beyond that position from now on.
        this.sending.update((list) => list.map((one) => (one.key === entry.key ? { ...one, messageId, position } : one.messageId === null && one.chatRoomId === chatRoomId ? { ...one, after: Math.max(one.after, position) } : one)));
        this.sent.update((count) => count + 1);
        return null;
      }
      const status = res === null ? 0 : res.status;
      const refusal = res === null ? null : (res.body as unknown as (Partial<ApiError> & { nextAt?: unknown; perDay?: unknown }) | null);
      const reason = typeof refusal?.error === 'string' ? refusal.error : '';
      if (res === null || status === 0 || status === 502 || status === 504) {
        if (tries > 0) return { outcome: failed, reach: 'all' };
        await sleep(RESEND_WAIT_MS);
        continue;
      }
      // A stop of the picture check, under whatever rule: the rule's name is what follows the colon.
      if (status === 422 && reason.startsWith(STOPPED)) return { outcome: { chatRoomId, kind: 'stopped', rule: reason.slice(STOPPED.length).replace(/^:\s*/, '') }, reach: 'one' };
      if (status === 503 && reason === 'picture check unavailable') return { outcome: { chatRoomId, kind: 'unavailable' }, reach: 'one' };
      if (status === 429 && reason === 'too many photos') return { outcome: { chatRoomId, kind: 'limit', perDay: typeof refusal?.perDay === 'number' ? refusal.perDay : 0, nextAt: typeof refusal?.nextAt === 'string' ? refusal.nextAt : null }, reach: 'all' };
      if (status === 409 && reason === 'chat closed') return { outcome: { chatRoomId, kind: 'closed' }, reach: 'chat' };
      // A photo that the masterpod calls invalid ends alone: the next one is another file.
      if (status === 400 && reason === 'invalid photo') return { outcome: { chatRoomId, kind: 'refused', line: reasonOf(res) }, reach: 'one' };
      return { outcome: { chatRoomId, kind: 'refused', line: reasonOf(res) }, reach: 'chat' };
    }
  }

  // --- the photos that are shown ------------------------------------------------------

  /** Holds a photo in the page's memory under its message's id, and lets older ones go when the memory holds more than it may. A photo that is held already stays as it is. */
  private put(messageId: string, bytes: Uint8Array): void {
    if (this.held.has(messageId)) return;
    this.held.set(messageId, { bytes, url: null, users: 0, usedAt: Date.now() });
    this.heldBytes += bytes.length;
    this.letGo();
  }

  /** Lets photos go while the page's memory holds more than CHAT_PHOTOS_HELD_BYTES: the ones that no box shows at this moment, the ones that were shown longest ago first. A photo that a box shows is never let go. */
  private letGo(): void {
    if (this.heldBytes <= CHAT_PHOTOS_HELD_BYTES) return;
    const free = [...this.held].filter(([, one]) => one.users === 0).sort((a, b) => a[1].usedAt - b[1].usedAt);
    for (const [messageId, one] of free) {
      if (this.heldBytes <= CHAT_PHOTOS_HELD_BYTES) return;
      this.remove(messageId, one);
    }
  }

  private remove(messageId: string, one: Held): void {
    this.held.delete(messageId);
    this.heldBytes -= one.bytes.length;
    if (one.url !== null) URL.revokeObjectURL(one.url);
  }

  /** A box begins to show the photo of the message `messageId`: the photo's address, which stays good until every box that took it has said that it is done (release); null when the page's memory does not hold the photo. */
  hold(messageId: string): string | null {
    const one = this.held.get(messageId);
    if (one === undefined) return null;
    one.url ??= URL.createObjectURL(new Blob([one.bytes as BlobPart], { type: 'image/jpeg' }));
    one.users += 1;
    one.usedAt = Date.now();
    return one.url;
  }

  /** A box no longer shows the photo of the message `messageId`. When no box shows it any more, its address is handed back to the browser. */
  release(messageId: string): void {
    const one = this.held.get(messageId);
    if (one === undefined) return;
    one.users = Math.max(0, one.users - 1);
    one.usedAt = Date.now();
    if (one.users === 0 && one.url !== null) {
      URL.revokeObjectURL(one.url);
      one.url = null;
    }
    this.letGo();
  }

  /** The message `messageId` was deleted: its photo leaves the page's memory. */
  forget(messageId: string): void {
    const one = this.held.get(messageId);
    if (one !== undefined) this.remove(messageId, one);
  }

  /** The photo of the message `messageId` as a file, for Download: the JPEG that the page's memory holds, named photo- and the day and time of the message; null when the memory does not hold it. */
  fileOf(messageId: string, createdAt: string): File | null {
    const one = this.held.get(messageId);
    if (one === undefined) return null;
    const moment = new Date(createdAt);
    const two = (n: number) => String(n).padStart(2, '0');
    const name = Number.isNaN(moment.getTime()) ? 'photo.jpg' : `photo-${moment.getFullYear()}-${two(moment.getMonth() + 1)}-${two(moment.getDate())}-${two(moment.getHours())}-${two(moment.getMinutes())}-${two(moment.getSeconds())}.jpg`;
    return new File([one.bytes as BlobPart], name, { type: 'image/jpeg' });
  }

  /**
   * The photo of the message `messageId` of the chat `room`, for the box
   * that draws that message (ChatPhotoLook). A photo that the page's
   * memory holds is answered at once. Otherwise the photo joins the ones
   * that were asked for, and the masterpod is asked when its turn comes
   * (fetchNext). The box hands over two questions that are put to it
   * then: `wanted`, to which a box whose place has left the
   * neighbourhood of the screen meanwhile says no, and `onScreen`,
   * whether its place is on the screen at that moment.
   */
  look(room: RoomItem, messageId: string, wanted: () => boolean, onScreen: () => boolean): Promise<ChatPhotoLook> {
    if (this.held.has(messageId)) return Promise.resolve('here');
    const waits = this.asked.get(messageId);
    if (waits !== undefined) {
      waits.boxes.push({ wanted, onScreen });
      return waits.answer;
    }
    let done: (look: ChatPhotoLook) => void = () => undefined;
    const answer = new Promise<ChatPhotoLook>((resolve) => {
      done = resolve;
    });
    this.asked.set(messageId, { room, messageId, pod: this.session.anopodId(), boxes: [{ wanted, onScreen }], answer, done });
    if (!this.fetching) {
      this.fetching = true;
      // The fetching begins a moment later, when the other boxes that came near the screen with this one have asked too, so that one on the screen goes first.
      setTimeout(() => void this.fetchNext(), 0);
    }
    return answer;
  }

  /**
   * Fetches the photos that were asked for, one at a time, until none
   * waits. A photo that no box wants any more is answered `again` and
   * not fetched. The next one is a photo whose box is on the screen,
   * when there is one, and else the one that was asked for first.
   */
  private async fetchNext(): Promise<void> {
    try {
      for (;;) {
        for (const one of [...this.asked.values()]) {
          if (one.boxes.some((box) => box.wanted())) continue;
          this.asked.delete(one.messageId);
          one.done('again');
        }
        const waiting = [...this.asked.values()];
        const next = waiting.find((one) => one.boxes.some((box) => box.wanted() && box.onScreen())) ?? waiting[0];
        if (next === undefined) return;
        const look = await this.fetch(next.room, next.messageId, next.pod).catch((): ChatPhotoLook => 'again');
        if (this.asked.get(next.messageId) === next) this.asked.delete(next.messageId);
        next.done(look);
      }
    } finally {
      this.fetching = false;
    }
  }

  /** Fetches one photo and decrypts it: the answer's first 32 bytes are the photo's id, from which and from the room's key the photo's key pair is worked out, and the rest is the encrypted photo. What opens and is a JPEG is held in the page's memory. */
  private async fetch(room: RoomItem, messageId: string, pod: string | null): Promise<ChatPhotoLook> {
    if (pod === null || this.session.anopodId() !== pod) return 'again';
    if (this.held.has(messageId)) return 'here';
    const res = await this.api.getChatPhoto(messageId, CHAT_PHOTO_GET_MS).catch(() => null);
    if (res === null || this.session.anopodId() !== pod) return 'again';
    if (!res.ok) return res.status === 404 || res.status === 400 ? 'none' : 'again';
    const bytes = res.body;
    if (!(bytes instanceof Uint8Array) || bytes.length <= 32) return 'none';
    try {
      const roomKey = await this.chat.roomKeyOf(room);
      if (roomKey === null) return 'none';
      const photoId = this.crypto.toHex(bytes.subarray(0, 32));
      const pair = await this.crypto.chatPhotoPair(roomKey, photoId);
      let jpeg: Uint8Array;
      try {
        jpeg = await this.crypto.openChatPhoto(bytes.subarray(32), pair, photoId);
      } finally {
        pair.p256Secret.fill(0);
        pair.kemSeed.fill(0);
        pair.kemSecret.fill(0);
      }
      if (pictureTypeOf(jpeg) !== 'image/jpeg' || this.session.anopodId() !== pod) return 'none';
      this.put(messageId, jpeg);
      return 'here';
    } catch {
      return 'none';
    }
  }
}
