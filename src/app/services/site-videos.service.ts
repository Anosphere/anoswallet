import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { imageObjectUrl, pictureTypeOf } from '../images';
import { sendVideoFile } from '../video-upload';
import { CryptoService } from './crypto.service';
import { MasterpodApiService, VideoLimits, VideoUploadStart } from './masterpod-api.service';
import { SessionService } from './session.service';
import { SiteKeysService } from './site-keys.service';

/**
 * The one video that is being sent for a post on this pod's own site, as
 * the site's page shows it: the id that the wallet made for it; the text
 * of the post that it is for; how many bytes the file has and how many
 * of them the masterpod has; where it stands; and the numbers that the
 * page's sentences name.
 *
 * `uploading`: parts are on their way. `waiting`: a part did not get
 * through, and the wallet sends it again by itself. `converting`: the
 * file is whole at the masterpod, and the video is converted, checked
 * and posted there with no help of this wallet. `saved`: the post is
 * written, and `postId` names it. `refused`: the video was not posted,
 * and `reason` says why: `not a video`, `too long`, `failed`, or
 * `picture stopped: ` and the name of the rule under which the picture
 * check stopped it. `ended`: the upload was stopped before the file was
 * whole, by another upload of this pod or an hour after its last part.
 * `failed`: the upload could not go on; `reason` is then the masterpod's
 * own word when it refused the start, such as `license not paid`.
 * `limit`: the pod has sent its videos of 24 hours. `tooLarge`: the file
 * has more bytes than the masterpod takes.
 */
export interface PostVideoUpload {
  videoId: string;
  text: string;
  bytes: number;
  sent: number;
  state: 'uploading' | 'waiting' | 'converting' | 'saved' | 'refused' | 'ended' | 'failed' | 'limit' | 'tooLarge';
  reason: string | null;
  postId: string | null;
  minutesLeft: number | null;
  nextAt: string | null;
  perDay: number;
  maxSeconds: number;
  maxFileBytes: number;
}

/** How long the wallet waits for the masterpod's answer to the question where a video stands, and to the start of a play. */
const ANSWER_TIMEOUT_MS = 30_000;

/** While a video is converted and checked, the wallet asks this often whether its post is written. */
const ASK_EVERY_MS = 5_000;

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Videos in the posts of sites, in this wallet: the upload of one video
 * for a post on this pod's own site, the still picture of a post's video,
 * and the start of a play. A post has one video or pictures. The site's
 * own page and the anoBox show a post's video with post-video.component.
 *
 * THE UPLOAD. The wallet sends the file that the phone hands over for a
 * picked video, as it is, in parts (video-upload.ts, which the uploads
 * of a keeper's, a post's and a chat's video share). The post's text goes with the
 * upload's start, because the masterpod writes the post by itself: when
 * the file is whole, the masterpod has the video converted, has six
 * pictures of it checked as the pictures of a post are, and then writes
 * the post, also with this wallet closed. While the wallet is open it
 * asks every few seconds whether that is done. For a personal site the
 * text is sealed under the site's text key, as for any post there, and
 * the start names the public halves of the key pair that the video is
 * encrypted to, which this wallet works out from the site's secret and
 * the video's id (site-keys.service's videoPair). A pod sends one video
 * at a time.
 *
 * The upload goes on while the wallet is open, whatever page of it is on
 * the screen, and it is held in the page's memory alone: a wallet that
 * is loaded anew has forgotten it, and the masterpod ends what it had of
 * it an hour later. While parts are on their way the wallet asks the
 * phone to keep its screen on, where the browser lets a page ask.
 *
 * THE STILL PICTURE. A list of posts names a post's video by its id, its
 * length and its size, and no more. The still picture comes by
 * /get-video when the post's place comes near the screen. A business
 * site's is a JPEG. A personal site's is encrypted under the video's
 * key: this wallet works the video's key pair out from the site's secret
 * and the video's id, works the video's key out from the video's head
 * with it (CryptoService.videoKey), and opens the picture.
 *
 * A PLAY. The browser's own player plays a video, and it can sign no
 * request. So the wallet starts a play, which the masterpod checks: a
 * business site's video is for every member who is logged in, a personal
 * site's for the owner and the followers. For a personal site's video
 * the wallet hands the masterpod the video's key for this one play; a
 * business site's video is not encrypted and has none. The masterpod
 * answers the play's id, and the player asks this wallet's server for
 * /video-play/<that id>, range after range. The player is video-player's
 * (components/video-player.component), which also says when a play is
 * over.
 *
 * When the session ends, by Lock, by a logout or because another pod
 * unlocks in this tab, everything here is dropped.
 */
@Injectable({ providedIn: 'root' })
export class SiteVideosService {
  private readonly api = inject(MasterpodApiService);
  private readonly crypto = inject(CryptoService);
  private readonly session = inject(SessionService);
  private readonly siteKeys = inject(SiteKeysService);

  /** The pod whose upload this is. Another pod in the same tab starts with nothing. */
  private pod: string | null = null;

  /** The video that is being sent for a post, or that ended and was not put away yet; null when there is none. */
  readonly upload = signal<PostVideoUpload | null>(null);
  /** The uploads counted, so that the work of an upload that was put away ends at its next step. */
  private uploads = 0;
  /** The video whose text was handed back to the box "New post", by its id: a text goes back once, whatever page was open when the video ended. */
  private textBack = '';
  /** How many posts this service has seen written from a video, counted: a page that shows this pod's own site reads its posts again when the number changes. */
  readonly posted = signal(0);

  /** The heads of the encrypted videos that were shown or played, by the video's id: a play asks the masterpod for nothing but the play. A head is no secret. */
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
    this.textBack = '';
    this.pod = pod;
  }

  /** True while parts are on their way, or wait to be sent again. */
  sending(): boolean {
    const state = this.upload()?.state;
    return state === 'uploading' || state === 'waiting';
  }

  /** True while a video of this wallet is on its way: its parts, or its converting and checking at the masterpod. The box for a new post offers no second video then: a pod sends one video at a time, and the upload that is held here is the one whose end the page shows. */
  busy(): boolean {
    return this.sending() || this.upload()?.state === 'converting';
  }

  // --- the upload -----------------------------------------------------------------

  /**
   * Post: one picked video becomes the upload, for a post with `text` on
   * this pod's own site. `limits` is what /get-site said about videos.
   * The upload that was held before is put away.
   */
  start(file: File, text: string, limits: VideoLimits): void {
    const me = this.session.anopodId();
    if (me !== this.pod) this.drop(me);
    this.clear();
    const upload = this.uploads;
    const videoId = this.crypto.randomHex(32);
    this.upload.set({ videoId, text, bytes: file.size, sent: 0, state: 'uploading', reason: null, postId: null, minutesLeft: null, nextAt: null, perDay: limits.perDay, maxSeconds: limits.maxSeconds, maxFileBytes: limits.maxFileBytes });
    void this.keepScreenOn();
    void this.send(upload, this.pod, videoId, file, text).catch(() => this.change(upload, { state: 'failed' }));
  }

  /**
   * Shows where a video of this pod's stands that this wallet did not
   * just send: the notification that a video was not posted leads to the
   * pod's own site with the video's id, and the site's page asks here.
   * Nothing is shown while an upload is held, or when the masterpod no
   * longer knows the upload.
   */
  async look(videoId: string): Promise<void> {
    const me = this.session.anopodId();
    if (me !== this.pod) this.drop(me);
    if (this.upload() !== null || !/^[0-9a-f]{64}$/.test(videoId)) return;
    const upload = this.uploads;
    const res = await this.api.getVideo(videoId, ANSWER_TIMEOUT_MS);
    if (upload !== this.uploads || this.upload() !== null || !res.ok) return;
    const stands = res.body;
    const held: PostVideoUpload = { videoId, text: '', bytes: 0, sent: 0, state: 'converting', reason: null, postId: null, minutesLeft: null, nextAt: null, perDay: 0, maxSeconds: 0, maxFileBytes: 0 };
    if (stands.state === 'saved') this.upload.set({ ...held, state: 'saved', postId: stands.postId ?? null });
    else if (stands.state === 'refused') this.upload.set({ ...held, state: 'refused', reason: stands.reason ?? 'failed' });
    else if (stands.state === 'ended') this.upload.set({ ...held, state: 'ended' });
    else if (stands.state === 'uploaded') {
      this.upload.set(held);
      void this.untilPosted(upload, this.pod, videoId);
    }
  }

  /**
   * The text of the held upload, when its video was not posted and its
   * text was not handed back yet; null otherwise. The page of this pod's
   * own site asks when it shows the upload, and puts the text back into
   * the box "New post" when the box is empty. It is handed out once: the
   * mark is kept here and not in a page, because the owner has often left
   * the site's page when a video ends, and a page that is opened anew
   * knows nothing of the page before it.
   */
  takeTextBack(): string | null {
    const held = this.upload();
    if (held === null || held.text === '' || held.videoId === this.textBack) return null;
    if (['uploading', 'waiting', 'converting', 'saved'].includes(held.state)) return null;
    this.textBack = held.videoId;
    return held.text;
  }

  /** Puts the upload away: when its outcome is closed, at the next upload, and when the session ends. Parts that are on their way are not waited for. */
  clear(): void {
    this.uploads += 1;
    this.upload.set(null);
    this.letScreenGo();
  }

  /** Changes the held upload, unless it was put away meanwhile. */
  private change(upload: number, change: Partial<PostVideoUpload>): void {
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

  /** What the start of the upload says: the post's text as it is for a business pod; for a personal anoPod the text sealed under the site's text key, and the public halves of the video's key pair. Throws when this wallet does not hold the keys of its own site. */
  private async startOf(pod: string, videoId: string, fileBytes: number, text: string): Promise<VideoUploadStart> {
    if (this.session.business()) return { uploadId: videoId, purpose: 'post', fileBytes, body: text };
    const sealed = await this.siteKeys.seal(pod, text);
    const pair = await this.siteKeys.videoPair(pod, videoId);
    if (pair === null) throw new Error('the keys of the site are not held');
    const publicKey = { p256: this.crypto.toHex(pair.p256Public), mlkem: this.crypto.toHex(pair.kemPublic) };
    pair.p256Secret.fill(0);
    pair.kemSeed.fill(0);
    pair.kemSecret.fill(0);
    return { uploadId: videoId, purpose: 'post', fileBytes, sealed, publicKey };
  }

  /** The upload's work: the file is sent in parts (sendVideoFile, video-upload.ts), and when it is whole at the masterpod, the wallet asks until the post is written or the video refused. */
  private async send(upload: number, pod: string | null, videoId: string, file: File, text: string): Promise<void> {
    if (pod === null) return;
    const start = await this.startOf(pod, videoId, file.size, text);
    const sent = await sendVideoFile(this.api, this.crypto, start, file, {
      mine: () => this.mine(upload, pod),
      stands: (state, bytes, minutesLeft) => this.change(upload, bytes === null ? { state, minutesLeft } : { state, sent: bytes, minutesLeft }),
    });
    if (sent.end === 'left') return;
    if (sent.end === 'limit') return this.change(upload, { state: 'limit', nextAt: sent.nextAt });
    if (sent.end === 'failed') return this.change(upload, { state: 'failed', reason: sent.reason ?? null });
    if (sent.end !== 'uploaded') return this.change(upload, { state: sent.end });
    this.change(upload, { state: 'converting', sent: file.size, minutesLeft: null });
    await this.untilPosted(upload, pod, videoId);
  }

  /** Asks every ASK_EVERY_MS where the video stands, until the masterpod has written the post, has refused the video, or the upload is put away. An answer that does not come is asked for again. */
  private async untilPosted(upload: number, pod: string | null, videoId: string): Promise<void> {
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
        this.posted.update((n) => n + 1);
        return this.change(upload, { state: 'saved', postId: stands.postId ?? null });
      }
      if (stands.state === 'refused') return this.change(upload, { state: 'refused', reason: stands.reason ?? 'failed' });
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

  // --- the still picture and a play -------------------------------------------------

  /** The key of a personal site's video, 32 bytes, worked out from the video's head with the video's key pair, which comes from the site's secret; null when this wallet does not hold the site's keys. The pair is let go here. */
  private async keyOf(siteId: string, videoId: string, head: Uint8Array): Promise<Uint8Array | null> {
    const pair = await this.siteKeys.videoPair(siteId, videoId);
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
   * The still picture of the video `videoId`, which stands in a post on
   * the site of `siteId`, as an address of the browser's own that the
   * caller hands back to the browser when it is done with it
   * (URL.revokeObjectURL). `personal` says that the site is a personal
   * site: its still picture is opened with the video's key. Answers
   * { url }, or { why }: 'open' when this wallet does not hold the site's
   * keys or the picture does not open with them, and 'load' when the
   * masterpod did not hand the picture out.
   */
  async still(siteId: string, videoId: string, personal: boolean): Promise<{ url: string } | { why: 'load' | 'open' }> {
    const pod = this.session.anopodId();
    if (pod === null) return { why: 'load' };
    if (personal && !this.siteKeys.has(siteId)) return { why: 'open' };
    try {
      const res = await this.api.getVideo(videoId, ANSWER_TIMEOUT_MS, true);
      if (!res.ok || res.body.state !== 'saved' || res.body.postId === undefined || this.session.anopodId() !== pod) return { why: 'load' };
      let bytes = this.crypto.fromBase64(res.body.still);
      if (res.body.head !== null) {
        const head = this.crypto.fromBase64(res.body.head);
        this.heads.set(videoId, head);
        const key = await this.keyOf(siteId, videoId, head);
        if (key === null) return { why: 'open' };
        try {
          bytes = await this.crypto.openVideoStill(bytes, key, videoId);
        } catch {
          return { why: 'open' };
        } finally {
          key.fill(0);
        }
      }
      const type = pictureTypeOf(bytes);
      const url = type === null ? null : imageObjectUrl(bytes, type);
      return url === null ? { why: 'open' } : { url };
    } catch {
      return { why: 'load' };
    }
  }

  /**
   * Starts a play of a post's video: the play's id, under which the
   * player asks this wallet's server for the video, or null when the
   * masterpod did not start the play, or, for a personal site's video,
   * this wallet does not hold the site's keys. A business site's video
   * has no key. A personal site's key is worked out anew for every play
   * and is held nowhere in this wallet.
   */
  async startPlay(siteId: string, videoId: string, personal: boolean): Promise<string | null> {
    const pod = this.session.anopodId();
    if (pod === null) return null;
    try {
      let key: Uint8Array | null = null;
      if (personal) {
        let head = this.heads.get(videoId);
        if (head === undefined) {
          const res = await this.api.getVideo(videoId, ANSWER_TIMEOUT_MS, true);
          if (!res.ok || res.body.state !== 'saved' || res.body.head === null || this.session.anopodId() !== pod) return null;
          head = this.crypto.fromBase64(res.body.head);
          this.heads.set(videoId, head);
        }
        key = await this.keyOf(siteId, videoId, head);
        if (key === null || this.session.anopodId() !== pod) return null;
      }
      const res = await this.api.startVideoPlay(videoId, key === null ? null : this.crypto.toHex(key), ANSWER_TIMEOUT_MS);
      if (key !== null) key.fill(0);
      return res.ok && /^[0-9a-f]{64}$/.test(res.body.playId) ? res.body.playId : null;
    } catch {
      return null;
    }
  }
}
