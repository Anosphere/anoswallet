import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { filmedAt } from '../video-file';
import { sendVideoFile } from '../video-upload';
import { CryptoService } from './crypto.service';
import { KeepersService, ownDayAndTime } from './keepers.service';
import { MasterpodApiService, VideoLimits } from './masterpod-api.service';
import { SessionService } from './session.service';

/**
 * The one video that is being saved as a keeper, as the Upload keepers
 * page shows it: the id that the wallet made for it; how many bytes the
 * file has and how many of them the masterpod has; where it stands; and
 * the numbers that the page's sentences name.
 *
 * `uploading`: parts are on their way. `waiting`: a part did not get
 * through, and the wallet sends it again by itself. `converting`: the
 * file is whole at the masterpod, and the video is converted and saved
 * there with no help of this wallet. `saved`: it is among the keepers.
 * `refused`: it was not saved, and `reason` says why: `not a video`,
 * `too long` or `failed`. `ended`: the upload was stopped before the
 * file was whole, by another upload of this pod or an hour after its
 * last part. `failed`: the upload could not go on. `limit`: the pod has
 * its video keepers of 24 hours. `tooLarge`: the file has more bytes
 * than the masterpod takes.
 */
export interface VideoUpload {
  videoId: string;
  bytes: number;
  sent: number;
  state: 'uploading' | 'waiting' | 'converting' | 'saved' | 'refused' | 'ended' | 'failed' | 'limit' | 'tooLarge';
  reason: 'not a video' | 'too long' | 'failed' | null;
  minutesLeft: number | null;
  nextAt: string | null;
  perDay: number;
  maxSeconds: number;
  maxFileBytes: number;
}

/** How long the wallet waits for the masterpod's answer to the question where a video stands, and to the start of a play. */
const ANSWER_TIMEOUT_MS = 30_000;

/** While a video is converted, the wallet asks this often whether it is saved. */
const ASK_EVERY_MS = 5_000;

/** The reasons that the masterpod names for a video that was not saved. */
const REASONS = ['not a video', 'too long', 'failed'] as const;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Video keepers in this wallet: the upload of one video, and the start
 * of a play. A video keeper is a keeper whose pictures are
 * the video's still picture; the list, the search and the keeper's own
 * page are keepers.service's.
 *
 * THE UPLOAD. The wallet sends the file that the phone hands over for a
 * picked video, as it is, in parts (video-upload.ts, which the uploads
 * of a keeper's, a post's and a chat's video share): a connection that is lost costs one
 * part, which is sent again every few seconds until it gets through.
 * The wallet converts nothing, and for the upload it reads nothing of
 * the video but its first bytes, for its date (video-file.ts). The
 * start of the upload names the moment of the video's still picture
 * when the member chose one on the Upload keepers page, where a player
 * shows the video's pictures from the file on the phone. When the file
 * is whole, the masterpod has it
 * converted and saves the keeper by itself, also with this wallet
 * closed; while the wallet is open it asks every few seconds whether
 * that is done. A pod sends one video at a time.
 *
 * The upload goes on while the wallet is open, whatever page of it is on
 * the screen, and it is held in the page's memory alone: a wallet that
 * is loaded anew has forgotten it, and the masterpod ends what it had of
 * it an hour later. While parts are on their way the wallet asks the
 * phone to keep its screen on, where the browser lets a page ask.
 *
 * A PLAY. The browser's own player plays a video, and it can sign no
 * request. So the wallet starts a play: it asks for the video's head,
 * works the video's key out from it with the pod's chat keys
 * (CryptoService.videoKey), and hands the key to the masterpod, which
 * answers the play's id. The player then asks this wallet's server for
 * /video-play/<that id>, range after range, and the masterpod decrypts
 * what it sends. The masterpod deletes the key when the wallet says
 * that the play is over, five minutes after the player's last request,
 * and thirty minutes after the start. The player is video-player's
 * (components/video-player.component), which also says when a play is
 * over; this service starts a play of a keeper's video for it.
 *
 * When the session ends, by Lock, by a logout or because another pod
 * unlocks in this tab, everything here is dropped.
 */
@Injectable({ providedIn: 'root' })
export class KeeperVideosService {
  private readonly api = inject(MasterpodApiService);
  private readonly crypto = inject(CryptoService);
  private readonly session = inject(SessionService);
  private readonly keepers = inject(KeepersService);

  /** The pod whose upload this is. Another pod in the same tab starts with nothing. */
  private pod: string | null = null;

  /** The video that is being saved, or that ended and was not put away yet; null when there is none. */
  readonly upload = signal<VideoUpload | null>(null);
  /** The uploads counted, so that the work of an upload that was put away ends at its next step. */
  private uploads = 0;

  /** The heads of the videos that were played, by the video's id: a second play of the same video asks the masterpod for nothing but the play. A head is no secret. */
  private readonly heads = new Map<string, Uint8Array>();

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
    this.pod = pod;
  }

  /** True while parts are on their way, or wait to be sent again. */
  private sending(): boolean {
    const state = this.upload()?.state;
    return state === 'uploading' || state === 'waiting';
  }

  // --- the upload -----------------------------------------------------------------

  /**
   * Save: one picked video becomes the upload. `tags` go on the keeper,
   * and `limits` is what /list-keeper-tags said about videos.
   * `stillMilliseconds` is the moment that the member chose for the
   * video's still picture, in thousandths of a second from the video's
   * start, or null when they chose none: the converting server then
   * takes the picture one second into the video. The upload that was
   * held before is put away.
   */
  start(file: File, tags: string[], limits: VideoLimits, stillMilliseconds: number | null): void {
    const me = this.session.anopodId();
    if (me !== this.pod) this.drop(me);
    this.clear();
    const upload = this.uploads;
    const videoId = this.crypto.randomHex(32);
    this.upload.set({ videoId, bytes: file.size, sent: 0, state: 'uploading', reason: null, minutesLeft: null, nextAt: null, perDay: limits.perDay, maxSeconds: limits.maxSeconds, maxFileBytes: limits.maxFileBytes });
    void this.keepScreenOn();
    void this.send(upload, this.pod, videoId, file, [...tags], stillMilliseconds).catch(() => this.change(upload, { state: 'failed' }));
  }

  /**
   * Shows where a video of this pod's stands that this wallet did not
   * just send: the notification that a video was not saved leads here.
   * Nothing is shown while an upload is held, or when the masterpod no
   * longer knows the video.
   */
  async look(videoId: string): Promise<void> {
    const me = this.session.anopodId();
    if (me !== this.pod) this.drop(me);
    if (this.upload() !== null || !/^[0-9a-f]{64}$/.test(videoId)) return;
    const upload = this.uploads;
    const res = await this.api.getVideo(videoId, ANSWER_TIMEOUT_MS);
    if (upload !== this.uploads || this.upload() !== null || !res.ok) return;
    const stands = res.body;
    const held: VideoUpload = { videoId, bytes: 0, sent: 0, state: 'converting', reason: null, minutesLeft: null, nextAt: null, perDay: 0, maxSeconds: 0, maxFileBytes: 0 };
    if (stands.state === 'saved') this.upload.set({ ...held, state: 'saved' });
    else if (stands.state === 'refused') this.upload.set({ ...held, state: 'refused', reason: REASONS.find((one) => one === stands.reason) ?? 'failed' });
    else if (stands.state === 'ended') this.upload.set({ ...held, state: 'ended' });
    else if (stands.state === 'uploaded') {
      this.upload.set(held);
      void this.untilSaved(upload, this.pod, videoId);
    }
  }

  /** Puts the upload away: at Upload more, and when the session ends. Parts that are on their way are not waited for. */
  clear(): void {
    this.uploads += 1;
    this.upload.set(null);
    this.letScreenGo();
  }

  /** Changes the held upload, unless it was put away meanwhile. */
  private change(upload: number, change: Partial<VideoUpload>): void {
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

  /**
   * The upload's work: the file is sent in parts (sendVideoFile,
   * video-upload.ts), and when it is whole at the masterpod, the wallet
   * asks until the video is saved or refused. The day and time that go
   * with the start are the video's own, as far as the phone says them
   * (filmedAt, video-file.ts). The moment of the still picture goes with
   * the start only when the member chose one.
   */
  private async send(upload: number, pod: string | null, videoId: string, file: File, tags: string[], stillMilliseconds: number | null): Promise<void> {
    const filmed = await filmedAt(file);
    const start = { uploadId: videoId, purpose: 'keeper' as const, fileBytes: file.size, takenAt: ownDayAndTime(filmed ?? new Date()), takenKnown: filmed !== null, tags, ...(stillMilliseconds === null ? {} : { stillMilliseconds }) };
    const sent = await sendVideoFile(this.api, this.crypto, start, file, {
      mine: () => this.mine(upload, pod),
      stands: (state, bytes, minutesLeft) => this.change(upload, bytes === null ? { state, minutesLeft } : { state, sent: bytes, minutesLeft }),
    });
    if (sent.end === 'left') return;
    if (sent.end === 'limit') return this.change(upload, { state: 'limit', nextAt: sent.nextAt });
    if (sent.end !== 'uploaded') return this.change(upload, { state: sent.end });
    this.change(upload, { state: 'converting', sent: file.size, minutesLeft: null });
    await this.untilSaved(upload, pod, videoId);
  }

  /** Asks every ASK_EVERY_MS where the video stands, until the masterpod has saved it, has refused it, or the upload is put away. An answer that does not come is asked for again. */
  private async untilSaved(upload: number, pod: string | null, videoId: string): Promise<void> {
    for (;;) {
      await sleep(ASK_EVERY_MS);
      if (!this.mine(upload, pod)) return;
      const res = await this.api.getVideo(videoId, ANSWER_TIMEOUT_MS, true);
      if (!this.mine(upload, pod)) return;
      if (!res.ok) {
        if (res.status === 404) return this.change(upload, { state: 'failed' });
        continue;
      }
      const stands = res.body;
      if (stands.state === 'saved') {
        // The list of keepers that is held is of before this one: the Your keepers page has it read anew when it opens next.
        this.keepers.savedElsewhere();
        return this.change(upload, { state: 'saved' });
      }
      if (stands.state === 'refused') return this.change(upload, { state: 'refused', reason: REASONS.find((one) => one === stands.reason) ?? 'failed' });
      if (stands.state === 'ended') return this.change(upload, { state: 'ended' });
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

  // --- a play ---------------------------------------------------------------------

  /**
   * Starts a play of a video keeper of this pod's: the play's id, under
   * which the player asks this wallet's server for the video, or null
   * when the video did not come, the pod's chat keys are not held, or the
   * masterpod did not start the play. The key is worked out anew for
   * every play and is held nowhere in this wallet.
   */
  async startPlay(videoId: string): Promise<string | null> {
    const pod = this.session.anopodId();
    const chat = this.session.getChatKeys();
    if (pod === null || chat === null) return null;
    try {
      let head = this.heads.get(videoId);
      if (head === undefined) {
        const res = await this.api.getVideo(videoId, ANSWER_TIMEOUT_MS);
        if (!res.ok || res.body.state !== 'saved' || res.body.head === null || this.session.anopodId() !== pod) return null;
        head = this.crypto.fromBase64(res.body.head);
        this.heads.set(videoId, head);
      }
      const key = await this.crypto.videoKey(head, chat);
      if (this.session.anopodId() !== pod) return null;
      const res = await this.api.startVideoPlay(videoId, this.crypto.toHex(key), ANSWER_TIMEOUT_MS);
      key.fill(0);
      return res.ok && /^[0-9a-f]{64}$/.test(res.body.playId) ? res.body.playId : null;
    } catch {
      return null;
    }
  }
}
