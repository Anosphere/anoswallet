import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { videoCode } from '../chat-video';
import { imageObjectUrl, pictureTypeOf } from '../images';
import { sendVideoFile } from '../video-upload';
import { ChatService } from './chat.service';
import { CryptoService } from './crypto.service';
import { ApiError, ApiResponse } from './log.service';
import { ChatVideoSettings, MasterpodApiService, RoomItem } from './masterpod-api.service';
import { SessionService } from './session.service';

/**
 * The one video that is being sent into a chat, as that chat's page
 * shows it over its message box: the id that the wallet made for it; the
 * chat that it is for; how many bytes the file has and how many of them
 * the masterpod has; where it stands; and the numbers that the page's
 * sentences name.
 *
 * `uploading`: parts are on their way. `waiting`: a part did not get
 * through, and the wallet sends it again by itself. `sending`: the file
 * is whole at the masterpod, and the wallet sends the chat message that
 * names the video. When that message is sent, the upload is put away:
 * from then on the message's own box in the chat says where the video
 * stands. `ended`: the upload was stopped before the file was whole, by
 * another upload of this pod or an hour after its last part. `failed`:
 * the upload could not go on, or the chat took no message. `limit`: the
 * pod has sent its videos of 24 hours. `tooLarge`: the file has more
 * bytes than the masterpod takes.
 */
export interface ChatVideoUpload {
  videoId: string;
  chatRoomId: string;
  bytes: number;
  sent: number;
  state: 'uploading' | 'waiting' | 'sending' | 'ended' | 'failed' | 'limit' | 'tooLarge';
  minutesLeft: number | null;
  nextAt: string | null;
  perDay: number;
  maxFileBytes: number;
}

/**
 * What the box of a video message shows, as the masterpod's answer to
 * /get-video makes it. `coming`: the video is on its way, uploaded or
 * being converted and checked. `saved`: it can be played; `url` is its
 * still picture as an address of the browser's own, which the caller
 * hands back to the browser when it is done with it, or null when the
 * picture did not open. `refused`: it was not saved; `reason` is the
 * masterpod's word for why, which only the sender is told, and null for
 * everybody else. `gone`: it is not available: deleted, ended, not this
 * chat's, or this pod is not handed it. `again`: the masterpod gave no
 * answer that says where the video stands, and the question is asked
 * again.
 */
export type ChatVideoLook =
  | { state: 'coming' }
  | { state: 'saved'; url: string | null; milliseconds: number; width: number; height: number }
  | { state: 'refused'; reason: string | null }
  | { state: 'gone' }
  | { state: 'again' };

/** How long the wallet waits for the masterpod's answer to the question where a video stands, to the start of a play and to a delete. */
const ANSWER_TIMEOUT_MS = 30_000;

/** A chat message that did not get through is sent again after this long. */
const RESEND_WAIT_MS = 5_000;

/** How many of a chat's rows the wallet reads at a time to see whether its message arrived, before it sends the message a second time: the most that the masterpod hands out for one request. */
const ROWS_A_READ = 200;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** True for an answer after which the chat message is sent again: none at all, a server on the way that answered in the masterpod's place, and a server that could not take the request at this moment or failed while it wrote, which is every answer from 500 on. A message that such a failure wrote all the same is found by the read of the chat's rows before the next send. */
function again(status: number): boolean {
  return status === 0 || status === 408 || status === 429 || status >= 500;
}

/** The answer of a request, or null when none came in ANSWER_TIMEOUT_MS or the request failed: a request that hangs does not hold the next try. */
function limited<T>(request: Promise<T>): Promise<T | null> {
  return Promise.race([request.catch(() => null), sleep(ANSWER_TIMEOUT_MS).then(() => null)]);
}

/**
 * Videos in chats, in this wallet: the upload of one video into a chat
 * with one person, a group chat or a public room; the chat message that
 * names it; what the box of such a message shows; the start of a play;
 * and the delete (forclaude/video-in-the-wallet-plan-3.md). A
 * conversation draws a video message with chat-video.component.
 *
 * THE UPLOAD. The wallet sends the file that the phone hands over for a
 * picked video, as it is, in parts (video-upload.ts, which the uploads
 * of a keeper's, a post's and a chat's video share). The start names the chat and the
 * public halves of the key pair that the video is encrypted to, which
 * this wallet works out from the room's key and the video's id
 * (CryptoService.chatVideoPair). A pod sends one video at a time.
 *
 * THE MESSAGE. When the file is whole at the masterpod, this wallet
 * sends the chat message itself: a message whose whole text is the
 * video's code (chat-video.ts), encrypted under the room's key as every
 * message is. The masterpod does not write it: it has no room's key
 * but an event room's. A message that did not get through is sent again every
 * few seconds for as long as the wallet is open; before a second send
 * the wallet reads the chat's rows since the pick, so that a message
 * whose answer was lost is not sent twice, and while those rows cannot
 * be read it sends nothing. A chat that refuses the message, as it does
 * when this pod has left it meanwhile, leaves a video that no message
 * would name: the wallet has the masterpod delete it. A wallet that is
 * closed between the last part and the message leaves such a video too,
 * and nothing deletes that one.
 *
 * The upload goes on while the wallet is open, whatever page of it is on
 * the screen, and it is held in the page's memory alone: a wallet that
 * is loaded anew has forgotten it, and the masterpod ends what it had of
 * it an hour later. While parts are on their way the wallet asks the
 * phone to keep its screen on, where the browser lets a page ask.
 *
 * THE BOX. Every wallet that reads a video message asks the masterpod
 * where the video stands (/get-video), which the masterpod answers to
 * the members of the chat that the video was sent into. While the video
 * is on its way the box asks again every few seconds. A saved video
 * comes with its head and its still picture, which is encrypted under
 * the video's key: this wallet works the video's key pair out from the
 * room's key and the video's id, works the video's key out from the head
 * with it (CryptoService.videoKey), and opens the picture.
 *
 * A PLAY. The browser's own player plays a video, and it can sign no
 * request. So the wallet starts a play, which the masterpod checks: a
 * chat's video is for the members of its chat. The wallet hands the
 * masterpod the video's key for this one play, the masterpod answers the
 * play's id, and the player asks this wallet's server for
 * /video-play/<that id>, range after range. The player is video-player's
 * (components/video-player.component), which also says when a play is
 * over.
 *
 * THE DELETE. The sender's Delete on a video message sends two
 * requests: /delete-video, which deletes the video for everybody, and
 * then the chat's own /delete-message. The video goes first, so that a
 * delete that broke off in the middle leaves a message whose box says
 * that the video is not available, on which Delete can be tapped again,
 * and never a video that no message names. This wallet's own boxes of a
 * video that it has had deleted say so at once (`removed`); a box in
 * another member's wallet that still shows the still picture says so at
 * the next tap on its play button, when no play is started.
 *
 * When the session ends, by Lock, by a logout or because another pod
 * unlocks in this tab, everything here is dropped.
 */
@Injectable({ providedIn: 'root' })
export class ChatVideosService {
  private readonly api = inject(MasterpodApiService);
  private readonly chat = inject(ChatService);
  private readonly crypto = inject(CryptoService);
  private readonly session = inject(SessionService);

  /** The pod whose upload this is. Another pod in the same tab starts with nothing. */
  private pod: string | null = null;

  /** The video that is being sent into a chat, or whose upload ended without a message and was not put away yet; null when there is none. */
  readonly upload = signal<ChatVideoUpload | null>(null);
  /** The uploads counted, so that the work of an upload that was put away ends at its next step. */
  private uploads = 0;
  /** How many video messages this service has sent, counted: the conversation that is open reads its chat's new messages when the number changes, so that the sender sees the message at once. */
  readonly sent = signal(0);

  /** The heads of the videos that were shown or played, by the video's id: a play asks the masterpod for nothing but the play. A head is no secret. */
  private readonly heads = new Map<string, Uint8Array>();

  /** The videos that this wallet has had the masterpod delete, by id: a box that shows one of them says at once that the video is not available, whatever became of the message's own delete. */
  readonly removed = signal<ReadonlySet<string>>(new Set());

  /** The screen is asked to stay on while parts are on their way: what the browser handed out for that, until it is given back. */
  private screen: { release(): Promise<void> } | null = null;

  constructor() {
    effect(() => {
      const pod = this.session.anopodId();
      untracked(() => {
        if (pod !== this.pod) this.drop(pod);
      });
    });
    // A browser takes the screen's hold back when the page leaves the front: it is asked for again when the page is back and parts are still on their way.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.sending()) void this.keepScreenOn();
    });
  }

  /** Everything that is held for the pod of before is let go. */
  private drop(pod: string | null): void {
    this.clear();
    this.heads.clear();
    this.removed.set(new Set());
    this.pod = pod;
  }

  /** True while parts are on their way, or wait to be sent again. */
  sending(): boolean {
    const state = this.upload()?.state;
    return state === 'uploading' || state === 'waiting';
  }

  /** True while a video of this wallet is on its way into a chat: its parts, or the message that names it. No conversation offers a second video then: a pod sends one video at a time. */
  busy(): boolean {
    return this.sending() || this.upload()?.state === 'sending';
  }

  // --- the upload and the message ----------------------------------------------------

  /**
   * One picked video becomes the upload, for the chat `room`. `settings`
   * is what /list-chat-rooms said about videos. The upload that was held
   * before is put away.
   */
  start(room: RoomItem, file: File, settings: ChatVideoSettings): void {
    const me = this.session.anopodId();
    if (me !== this.pod) this.drop(me);
    this.clear();
    // No session any more: nothing is begun.
    if (me === null) return;
    const upload = this.uploads;
    const videoId = this.crypto.randomHex(32);
    this.upload.set({ videoId, chatRoomId: room.chatRoomId, bytes: file.size, sent: 0, state: 'uploading', minutesLeft: null, nextAt: null, perDay: settings.perDay, maxFileBytes: settings.maxFileBytes });
    void this.keepScreenOn();
    void this.send(upload, this.pod, room, videoId, file).catch(() => this.change(upload, { state: 'failed' }));
  }

  /**
   * The cross on the bar: the upload is stopped while its parts are still
   * on their way, and nothing is sent into the chat. The masterpod is
   * told, so that it ends what it has of the upload and has the
   * converting server delete the file's parts at once. Nothing is
   * stopped once the file is whole: the message is on its way then.
   */
  stop(): void {
    const held = this.upload();
    if (held === null || !this.sending()) return;
    this.clear();
    void this.api.deleteVideo(held.videoId, ANSWER_TIMEOUT_MS).catch(() => {});
  }

  /** Puts the upload away: when its outcome is closed, at the next upload, and when the session ends. Parts that are on their way are not waited for. */
  clear(): void {
    this.uploads += 1;
    this.upload.set(null);
    this.letScreenGo();
  }

  /** Changes the held upload, unless it was put away meanwhile. */
  private change(upload: number, change: Partial<ChatVideoUpload>): void {
    if (upload !== this.uploads) return;
    const held = this.upload();
    if (held === null) return;
    this.upload.set({ ...held, ...change });
    if (!this.sending()) this.letScreenGo();
  }

  /** True while the upload is the one that is held and the pod that began it is the one that is logged in: nothing is sent once either is not so. */
  private mine(upload: number, pod: string | null): boolean {
    return upload === this.uploads && pod !== null && this.session.anopodId() === pod;
  }

  /** The key pair of one video of a chat, from the room's key, which this wallet holds for a chat that it is in; null when this tab has no key for the room. */
  private async pairOf(room: RoomItem, videoId: string) {
    const roomKey = await this.chat.roomKeyOf(room);
    return roomKey === null ? null : this.crypto.chatVideoPair(roomKey, videoId);
  }

  /** The upload's work: the file is sent in parts (sendVideoFile, video-upload.ts), and when it is whole at the masterpod, the chat message that names the video is sent. */
  private async send(upload: number, pod: string | null, room: RoomItem, videoId: string, file: File): Promise<void> {
    if (pod === null) return;
    const roomKey = await this.chat.roomKeyOf(room);
    const pair = await this.pairOf(room, videoId);
    if (roomKey === null || pair === null) throw new Error('the key of the chat is not held');
    const publicKey = { p256: this.crypto.toHex(pair.p256Public), mlkem: this.crypto.toHex(pair.kemPublic) };
    pair.p256Secret.fill(0);
    pair.kemSeed.fill(0);
    pair.kemSecret.fill(0);
    const sent = await sendVideoFile(this.api, this.crypto, { uploadId: videoId, purpose: 'chat', fileBytes: file.size, chatRoomId: room.chatRoomId, publicKey }, file, {
      mine: () => this.mine(upload, pod),
      stands: (state, bytes, minutesLeft) => this.change(upload, bytes === null ? { state, minutesLeft } : { state, sent: bytes, minutesLeft }),
    });
    if (sent.end === 'left') return;
    if (sent.end === 'limit') return this.change(upload, { state: 'limit', nextAt: sent.nextAt });
    if (sent.end !== 'uploaded') return this.change(upload, { state: sent.end });
    this.change(upload, { state: 'sending', sent: file.size, minutesLeft: null });
    await this.sendMessage(upload, pod, room, roomKey, videoId);
  }

  /**
   * Sends the chat message that names the video, until the masterpod has
   * taken it. An answer that says the message did not get through this
   * time, and no answer in ANSWER_TIMEOUT_MS, is followed by a second
   * send RESEND_WAIT_MS later, for as long as the wallet is open, but
   * only when the chat's rows since the pick do not hold the message
   * already; while those rows cannot be read, nothing is sent. When the
   * masterpod refuses the message, as it does when this pod has left the
   * chat meanwhile, the video would stand with no message: the masterpod
   * is asked to delete it, and the upload ends as `failed`.
   */
  private async sendMessage(upload: number, pod: string, room: RoomItem, roomKey: Uint8Array, videoId: string): Promise<void> {
    const text = videoCode(videoId);
    for (let tries = 0; ; tries += 1) {
      if (!this.mine(upload, pod)) return;
      let status = 0;
      if (tries > 0) {
        const stands = await this.messageStands(pod, room, roomKey, text);
        if (!this.mine(upload, pod)) return;
        if (stands === 'unknown') {
          await sleep(RESEND_WAIT_MS);
          continue;
        }
        if (stands === 'stands') status = 201;
      }
      if (status === 0) {
        try {
          const res = await limited(this.api.sendMessage(room.chatRoomId, await this.crypto.encryptText(roomKey, text)));
          // An answer of 2xx that this wallet could not read is no word either way: the rows are read before the next send.
          status = res === null ? 0 : res.ok ? 201 : res.status >= 200 && res.status < 300 ? 0 : res.status;
        } catch {
          status = 0;
        }
      }
      if (status >= 200 && status < 300) {
        // The message stands in the chat: the upload is put away, and the message's own box takes over.
        if (this.mine(upload, pod)) this.clear();
        this.sent.update((count) => count + 1);
        return;
      }
      if (!this.mine(upload, pod)) return;
      if (!again(status)) {
        void this.api.deleteVideo(videoId, ANSWER_TIMEOUT_MS).catch(() => {});
        return this.change(upload, { state: 'failed' });
      }
      await sleep(RESEND_WAIT_MS);
    }
  }

  /**
   * Whether the chat holds a message of the pod `pod` whose text is
   * `text` among the rows that were written since the video was picked:
   * `stands`, `absent`, or `unknown` when the rows could not be read,
   * after which nothing is sent and they are read again. The rows are
   * read from the position that the chat list named at the pick,
   * ROWS_A_READ at a time. A refusal of the read itself, as a pod gets
   * that has left the chat, reads as `absent`: the message is then sent,
   * and its own refusal ends the upload.
   */
  private async messageStands(pod: string, room: RoomItem, roomKey: Uint8Array, text: string): Promise<'stands' | 'absent' | 'unknown'> {
    let after = room.lastPosition;
    for (;;) {
      const res = await limited(this.api.listMessages(room.chatRoomId, { afterPosition: after, limit: ROWS_A_READ }, true));
      if (res === null) return 'unknown';
      if (!res.ok) return again(res.status) || (res.status >= 200 && res.status < 300) ? 'unknown' : 'absent';
      const rows = res.body.messages;
      for (const row of rows) {
        if (row.senderAnopodId !== pod || row.message === null || (row.kind ?? null) !== null) continue;
        const read = await this.crypto.decryptText(roomKey, row.message).catch(() => null);
        if (read !== null && read.trim() === text) return 'stands';
      }
      if (rows.length < ROWS_A_READ) return 'absent';
      after = rows[rows.length - 1].position;
    }
  }

  /** Asks the phone to keep its screen on, where the browser lets a page ask. A browser that refuses is let be. */
  private async keepScreenOn(): Promise<void> {
    if (this.screen !== null || !('wakeLock' in navigator)) return;
    try {
      const held = await navigator.wakeLock.request('screen');
      if (this.screen !== null || !this.sending()) {
        void held.release().catch(() => {});
        return;
      }
      this.screen = held;
      held.addEventListener('release', () => {
        if (this.screen === held) this.screen = null;
      });
    } catch {
      // No hold: the phone's own setting says when the screen goes dark.
    }
  }

  /** Gives the screen's hold back. */
  private letScreenGo(): void {
    const held = this.screen;
    this.screen = null;
    if (held !== null) void held.release().catch(() => {});
  }

  // --- the box, a play and the delete ---------------------------------------------------

  /** The key of a chat's video, 32 bytes, worked out from the video's head with the video's key pair, which comes from the room's key; null when this tab has no key for the room. The pair is let go here. */
  private async keyOf(room: RoomItem, videoId: string, head: Uint8Array): Promise<Uint8Array | null> {
    const pair = await this.pairOf(room, videoId);
    if (pair === null) return null;
    try {
      return await this.crypto.videoKey(head, pair);
    } finally {
      pair.p256Secret.fill(0);
      pair.kemSeed.fill(0);
      pair.kemSecret.fill(0);
    }
  }

  /**
   * Where the video `videoId` stands, for the box of the message that
   * names it in the chat `room` (ChatVideoLook). A video that the
   * masterpod says was sent into another chat is not shown: a message
   * can name any id, and this chat's box is for this chat's videos.
   */
  async look(room: RoomItem, videoId: string): Promise<ChatVideoLook> {
    const pod = this.session.anopodId();
    if (pod === null) return { state: 'again' };
    const res = await this.api.getVideo(videoId, ANSWER_TIMEOUT_MS, true).catch(() => null);
    if (res === null) return { state: 'again' };
    if (this.session.anopodId() !== pod) return { state: 'gone' };
    if (!res.ok) {
      const reason = (res.body as Partial<ApiError> | null)?.error;
      return res.status === 404 || res.status === 400 || reason === 'videos are off' ? { state: 'gone' } : { state: 'again' };
    }
    const stands = res.body;
    if (stands.chatRoomId !== room.chatRoomId) return { state: 'gone' };
    if (stands.state === 'uploading' || stands.state === 'uploaded') return { state: 'coming' };
    if (stands.state === 'refused') return { state: 'refused', reason: stands.reason ?? null };
    if (stands.state !== 'saved' || stands.chatRoomId === undefined) return { state: 'gone' };
    const facts = { milliseconds: stands.milliseconds, width: stands.width, height: stands.height };
    try {
      const head = this.crypto.fromBase64(stands.head);
      this.heads.set(videoId, head);
      const key = await this.keyOf(room, videoId, head);
      if (key === null) return { state: 'saved', url: null, ...facts };
      let bytes: Uint8Array;
      try {
        bytes = await this.crypto.openVideoStill(this.crypto.fromBase64(stands.still), key, videoId);
      } finally {
        key.fill(0);
      }
      const type = pictureTypeOf(bytes);
      return { state: 'saved', url: type === null ? null : imageObjectUrl(bytes, type), ...facts };
    } catch {
      return { state: 'saved', url: null, ...facts };
    }
  }

  /**
   * Starts a play of a chat's video: the play's id, under which the
   * player asks this wallet's server for the video, or null when the
   * masterpod did not start the play or this tab has no key for the
   * room. The video's key is worked out anew for every play and is held
   * nowhere in this wallet.
   */
  async startPlay(room: RoomItem, videoId: string): Promise<string | null> {
    const pod = this.session.anopodId();
    if (pod === null) return null;
    try {
      let head = this.heads.get(videoId);
      if (head === undefined) {
        const res = await this.api.getVideo(videoId, ANSWER_TIMEOUT_MS, true);
        if (!res.ok || res.body.state !== 'saved' || res.body.chatRoomId === undefined || res.body.chatRoomId !== room.chatRoomId || this.session.anopodId() !== pod) return null;
        head = this.crypto.fromBase64(res.body.head);
        this.heads.set(videoId, head);
      }
      const key = await this.keyOf(room, videoId, head);
      if (key === null || this.session.anopodId() !== pod) return null;
      const res = await this.api.startVideoPlay(videoId, this.crypto.toHex(key), ANSWER_TIMEOUT_MS);
      key.fill(0);
      return res.ok && /^[0-9a-f]{64}$/.test(res.body.playId) ? res.body.playId : null;
    } catch {
      return null;
    }
  }

  /** Has the masterpod delete a video that this pod sent into a chat, for everybody: what Delete on a video message sends before the chat's own /delete-message. The answer, so that the conversation can show a refusal; a video that the masterpod no longer knows, 404, is one that is gone already. */
  async remove(videoId: string): Promise<ApiResponse<{ videoId: string; deleted: boolean }>> {
    this.heads.delete(videoId);
    const res = await this.api.deleteVideo(videoId, ANSWER_TIMEOUT_MS);
    if (res.ok || res.status === 404) this.removed.update((ids) => new Set(ids).add(videoId));
    return res;
  }
}
