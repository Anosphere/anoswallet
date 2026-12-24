import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import type { DisconnectReason, LocalAudioTrack, LocalTrack, LocalVideoTrack, Room } from 'livekit-client';
import { CALL_NOTICE_MS, LIVE_ANNOUNCE_EVERY_MS, LIVE_ANNOUNCE_FOR_MS, LIVE_CAMERA, LIVE_COUNT_EVERY_MS, LIVE_STREAMER_COMMENTS, SCREEN_SOUND } from '../constants';
import { refusalOf } from '../sites';
import { stickerNamed } from '../stickers';
import { LiveStatusService } from './live-status.service';
import { ApiResponse, reasonOf } from './log.service';
import { LiveEntry, MasterpodApiService, SiteCommentItem } from './masterpod-api.service';
import { SessionService } from './session.service';
import { SiteKeysService } from './site-keys.service';

/** livekit-client, the library of LiveKit's makers for browsers. It is fetched when a person opens the page of a live stream and not before. */
type Library = typeof import('livekit-client');

/**
 * Where the streamer's page stands. before: the page before the live
 * stream, with the person's own picture and the button that starts.
 * starting: that button was tapped, and the masterpod and the media
 * server are being asked. live: the live stream runs. reconnecting: the
 * connection was cut and the library is bringing it back. lost: it did
 * not come back. over: the live stream has ended.
 */
export type LivePhase = 'before' | 'starting' | 'live' | 'reconnecting' | 'lost' | 'over';

/**
 * Why a live stream did not start, or what its page has to say: live
 * streams are off or the media server gives no answer (unavailable); the
 * streamer's picture and sound did not reach the media server in time, or
 * the start failed in another way (notStarted); the business's license is
 * not paid; the site has posted as often as a site can in a day; this
 * wallet does not hold the personal site's keys (noKey); the live
 * stream that the streamer wanted back into has ended (ended); this
 * device's screen could not be shared (notShared), which the streamer's
 * screen says for some seconds; or the masterpod's own words for any
 * other refusal.
 */
export type LiveSaid = 'unavailable' | 'notStarted' | 'licenseNotPaid' | 'tooManyPosts' | 'noKey' | 'ended' | 'notShared' | { reason: string };

/** One of the newest comments under the live stream's post, as the streamer's screen draws it: who wrote it and its text; `text` is null for one that this wallet could not open, and `sticker` says that the whole text names a sticker. */
export interface LiveComment {
  commentId: string;
  name: string;
  text: string | null;
  sticker: boolean;
}

/** How many whole minutes lie between two moments, 1 at the least: what "Was live for 45 minutes" counts. */
export function liveMinutes(startedAt: string, endedAt: string): number {
  return Math.max(1, Math.round((Date.parse(endedAt) - Date.parse(startedAt)) / 60_000));
}

/**
 * The streamer's side of a live stream of a site (the plan is
 * forclaude/live-streams-plan-1.md). A live stream is one session in
 * which the owner of a site sends the camera's picture and the
 * microphone's sound to members who only watch. One live stream at a
 * time, and only while its page (pages/go-live.page.ts) is on the
 * screen: the page calls prepare when it opens and close when it is
 * left.
 *
 * Going live takes two requests of the masterpod, so that the post is
 * written only once picture or sound is at the media server.
 * /start-live-stream answers with the live stream's id, the media
 * server's address and the streamer's access token. The page then
 * connects to the media server directly, with livekit-client, and hands
 * it this device's picture and sound; they pass neither the wallet's
 * server nor the masterpod. Then /announce-live-stream is sent, again
 * every second for a quarter of a minute at the most, until the
 * masterpod has seen the streamer at the media server and written the
 * post. A live stream that is not announced in that time is ended by
 * this wallet at once, and nobody was told of it.
 *
 * On a personal site every frame of picture and sound is encrypted
 * before it leaves the browser, with a key that this service has
 * derived from the site's secret and the live stream's id
 * (site-keys.service's liveKey), in the worker of the video calls
 * (call-e2ee.worker.ts). The masterpod and the media server have no
 * site's secret, so neither can decrypt a frame. A business's site is
 * public, and its live stream is sent as the media server passes it on.
 *
 * The streamer's token sends and receives nothing, so this page shows
 * the streamer's own picture and never a viewer's. How many are watching
 * is the media server's number of the people in the live stream, less
 * the streamer. The newest comments under the post come by the status
 * request that the shell sends every five seconds (live-status.service):
 * when it says that the comments have changed, the newest three are
 * read.
 *
 * The connection ends when the page is left, when the wallet is closed
 * or loaded again, and when the login ends; the live stream itself then
 * runs on, and the masterpod ends it when the streamer has been gone for
 * two minutes. Within that time the same request brings the streamer
 * back into it. The red button ends it for everybody (/end-live-stream).
 * Nothing of a live stream is written into the browser's storage.
 *
 * The camera and the microphone are this service's, not a connection's,
 * as in a call: they are given back to the phone when the live stream is
 * over, and when the page is left (releaseDevices, close).
 *
 * A streamer at a computer can share a screen (the plan is
 * forclaude/call-and-live-additions-plan-1.md): the whole screen, one
 * window or one browser tab, which the browser itself lets them pick,
 * with its sound where the browser hands one over. It goes to the media
 * server beside the camera's picture and the microphone's sound, and on
 * a personal site encrypted as they are. The viewers then see the shared
 * screen where they saw the streamer, and go on hearing the streamer
 * (live-watch.service). A shared screen is a connection's: the library
 * is told to stop nothing by itself, so this service stops the browser's
 * capture at its own button and whenever the connection ends
 * (stopSharing, drop).
 */
@Injectable({ providedIn: 'root' })
export class LiveService {
  private readonly api = inject(MasterpodApiService);
  private readonly session = inject(SessionService);
  private readonly siteKeys = inject(SiteKeysService);
  private readonly status = inject(LiveStatusService);

  readonly phase = signal<LivePhase>('before');
  /** What the page says above its button, or null. */
  readonly said = signal<LiveSaid | null>(null);
  /** The phone is being asked for the camera and the microphone. */
  readonly asking = signal(false);
  /** The phone, or its owner, refused the camera and the microphone. A device that has neither has refused nothing. */
  readonly refused = signal(false);
  /** This device's own picture, or null while its camera is off or it has none. */
  readonly ownVideo = signal<LocalVideoTrack | null>(null);
  readonly hasMic = signal(false);
  readonly hasCamera = signal(false);
  readonly micOn = signal(false);
  readonly cameraOn = signal(false);
  /** The front camera is the one in use: its picture is shown mirrored on this page, as a mirror shows a face. The viewers get it as the camera took it. */
  readonly front = signal(true);
  /** This device has more than one camera: only then does the streamer's screen have the button that switches between them. */
  readonly twoCameras = signal(false);
  /** A switch is being changed, or the end is being asked for. */
  readonly busy = signal(false);
  /** This browser can share a screen: it has getDisplayMedia. Only then does the streamer's screen have the button for it. */
  readonly canShare = typeof navigator.mediaDevices?.getDisplayMedia === 'function';
  /** This device shares its screen. */
  readonly sharing = signal(false);
  /** The browser is asking the streamer what to share, or the shared screen is on its way to the media server. */
  readonly askingScreen = signal(false);
  /** This device's own shared screen, as the streamer's screen draws it; null while it shares none. */
  readonly ownScreen = signal<LocalVideoTrack | null>(null);
  /** How many are watching: the media server's number of the people in the live stream, less the streamer. */
  readonly watching = signal(0);
  /** The newest comments under the live stream's post, the newest first, LIVE_STREAMER_COMMENTS at the most. */
  readonly comments = signal<LiveComment[]>([]);
  /** After the end: for how many minutes the streamer was live and how many different members watched; null when the masterpod did not say. */
  readonly summary = signal<{ minutes: number; watched: number } | null>(null);
  /** The live stream that this page is in, or that it lost and can come back into; null before a start and after an end. */
  readonly liveStreamId = signal<string | null>(null);

  private lib: Library | null = null;
  private room: Room | null = null;
  private worker: Worker | null = null;
  private siteId: string | null = null;
  private personal = false;
  /** The live stream's post and its start, once the masterpod has written them. */
  private postId: string | null = null;
  private startedAt: string | null = null;
  private audioTrack: LocalAudioTrack | null = null;
  private videoTrack: LocalVideoTrack | null = null;
  /** What the browser handed over for a shared screen: its picture and, where the browser gave one, its sound. Empty while this device shares none. */
  private screenTracks: LocalTrack[] = [];
  private screenLock: WakeLockSentinel | null = null;
  private counter: ReturnType<typeof setInterval> | null = null;
  /** Takes this live stream out of the status request again (live-status.service's show). */
  private offStatus: (() => void) | null = null;
  /** Where the comments stood when they were last read: how many, and the newest one's running number. */
  private commentsAt: string | null = null;
  private commentReads = 0;
  /** Counts the page's openings, so that what an earlier opening still awaits is dropped. */
  private opening = 0;

  constructor() {
    // The wallet was locked, or another pod unlocked in this tab: the page's connection ends at that moment.
    effect(() => {
      const pod = this.session.anopodId();
      untracked(() => {
        if (pod === null) void this.close();
      });
    });
    // The status request says where the comments under the live stream's post stand: when that has changed, the newest ones are read.
    effect(() => {
      const id = this.liveStreamId();
      const news = id === null ? undefined : this.status.news().get(id);
      untracked(() => {
        if (!news || !this.isLive()) return;
        const at = `${news.comments}/${news.newestComment}`;
        if (at === this.commentsAt) return;
        this.commentsAt = at;
        if (news.newestComment === null) this.comments.set([]);
        else void this.readComments();
      });
    });
  }

  /**
   * The page has opened for the site of this pod: the library is fetched,
   * and the phone is asked for the camera and the microphone, once for
   * both. Nothing is sent to the masterpod or to the media server here,
   * and nobody is told. A phone that gives neither cannot start a live
   * stream. When the library does not arrive, the page says that live
   * streams are not available, and the phone is not asked.
   */
  async prepare(siteId: string, personal: boolean): Promise<void> {
    await this.close();
    const opening = (this.opening += 1);
    this.siteId = siteId;
    this.personal = personal;
    this.asking.set(true);
    try {
      try {
        this.lib ??= await import('livekit-client');
      } catch {
        if (opening === this.opening) this.said.set('unavailable');
        return;
      }
      // The page was left while the library was fetched: the phone is not asked.
      if (opening !== this.opening) return;
      const { tracks, refused } = await this.ownTracks(this.lib);
      const cameras = tracks.length > 0 ? await this.cameras() : 0;
      if (opening !== this.opening) {
        tracks.forEach((track) => track.stop());
        return;
      }
      for (const track of tracks) {
        if (track.kind === this.lib.Track.Kind.Audio) this.audioTrack = track as LocalAudioTrack;
        else this.videoTrack = track as LocalVideoTrack;
      }
      this.hasMic.set(this.audioTrack !== null);
      this.micOn.set(this.audioTrack !== null);
      this.hasCamera.set(this.videoTrack !== null);
      this.cameraOn.set(this.videoTrack !== null);
      this.ownVideo.set(this.videoTrack);
      this.front.set(true);
      this.twoCameras.set(this.videoTrack !== null && cameras > 1);
      this.refused.set(refused);
    } catch {
      // The page stays as it is, with no picture and no start.
    } finally {
      if (opening === this.opening) this.asking.set(false);
    }
  }

  /** The camera and the microphone of this device, asked for in one question, as the page of a call asks (call.service). A device that lacks one of the two gives the other alone. */
  private async ownTracks(lib: Library): Promise<{ tracks: LocalTrack[]; refused: boolean }> {
    const video = { facingMode: 'user', resolution: LIVE_CAMERA } as const;
    for (const wanted of [{ audio: true, video }, { audio: true, video: false }, { audio: false, video }]) {
      try {
        return { tracks: await lib.createLocalTracks(wanted), refused: false };
      } catch (err) {
        if ((err as Partial<DOMException> | null)?.name === 'NotAllowedError') return { tracks: [], refused: true };
      }
    }
    return { tracks: [], refused: false };
  }

  /** How many cameras this device has. A browser names them all only once the phone has allowed the camera. */
  private async cameras(): Promise<number> {
    try {
      return (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === 'videoinput').length;
    } catch {
      return 0;
    }
  }

  /** True when this device has given the camera or the microphone: only then can a live stream start. */
  canStart(): boolean {
    return this.hasMic() || this.hasCamera();
  }

  /**
   * "Start the live stream" or "Back to your live stream" was tapped. In
   * the tap the browser is asked to keep the screen on. Then the
   * masterpod is asked (/start-live-stream), which starts a live stream
   * or hands back the site's running one; on a personal site the live
   * stream's key is derived; the page connects to the media server and
   * hands it this device's picture and sound; and for a live stream that
   * has no post yet the masterpod is asked to write it, with `text` as
   * the post's text (announce). When the site's running live stream is
   * gone at the media server, as after its restart, the masterpod
   * writes its end with its answer. After "Start the live stream" the
   * request is then sent once more, which starts a new one. After "Back
   * to your live stream" (`back`) nothing new is started: the page says
   * that the live stream has ended, also when it ended before the tap
   * arrived and the masterpod has answered with a new one, which is
   * then ended at once, before anybody was told of it. On a page that
   * could not fetch the library, the tap fetches it once more and asks
   * the phone, as the page does when it opens.
   */
  async start(text: string, back = false): Promise<void> {
    const lib = this.lib;
    const siteId = this.siteId;
    const phase = this.phase();
    if (lib === null) {
      if (siteId !== null && !this.asking()) await this.prepare(siteId, this.personal);
      return;
    }
    if (siteId === null || phase === 'starting' || phase === 'live' || phase === 'reconnecting' || !this.canStart()) return;
    // On a personal site the post's text goes out as ciphertext and picture and sound are encrypted: both need the site's keys.
    if (this.personal && !this.siteKeys.has(siteId)) {
      this.said.set('noKey');
      return;
    }
    const opening = this.opening;
    // The live stream that "Back to your live stream" leads into: the one that this page was in, or the one that the status request names.
    const wanted = !back ? null : this.postId !== null ? this.liveStreamId() : (this.status.siteLive()?.liveStreamId ?? null);
    this.phase.set('starting');
    this.said.set(null);
    this.summary.set(null);
    void this.keepScreenOn();
    try {
      let answer = await this.api.startLiveStream();
      if (!answer.ok && answer.status === 409 && refusalOf(answer) === 'live stream ended') {
        if (opening !== this.opening) return;
        if (back) {
          await this.wasOver(wanted);
          return;
        }
        answer = await this.api.startLiveStream();
      }
      if (opening !== this.opening) return;
      if (!answer.ok) {
        await this.giveUp(this.refusal(answer));
        return;
      }
      const entry = answer.body;
      if (back && entry.postId === null) {
        // The live stream that the streamer wanted back into ended before this request arrived, and the masterpod has started a new one, which has no post yet. "Back to your live stream" starts nothing new: the new one is ended before anybody was told of it.
        await this.api.endLiveStream(entry.liveStreamId).catch(() => null);
        if (opening === this.opening) await this.wasOver(wanted);
        return;
      }
      this.liveStreamId.set(entry.liveStreamId);
      this.postId = entry.postId;
      this.startedAt = entry.startedAt;
      const made = await this.connect(lib, siteId, entry);
      if (opening !== this.opening) {
        void made.room.disconnect(false).catch(() => undefined);
        made.worker?.terminate();
        return;
      }
      this.room = made.room;
      this.worker = made.worker;
      for (const track of [this.audioTrack, this.videoTrack]) {
        if (track !== null) await made.room.localParticipant.publishTrack(track);
      }
      if (this.room !== made.room) return;
      if (this.postId === null && !(await this.announce(opening, siteId, entry.liveStreamId, text))) return;
      if (opening !== this.opening) return;
      if (this.room !== made.room) {
        // The media server put this wallet out for good while the post was being written, as when the same pod goes live in a second window. The live stream has its post and runs: the screen says that it was lost, with the button that leads back.
        if (this.phase() === 'starting') this.phase.set('lost');
        return;
      }
      this.phase.set('live');
      this.follow(made.room, entry.liveStreamId);
    } catch {
      if (opening === this.opening) await this.giveUp('notStarted');
    }
  }

  /** "Back to your live stream" led to a live stream that is over: the page says that it has ended, with its numbers when this page was in it. */
  private async wasOver(wanted: string | null): Promise<void> {
    if (this.liveStreamId() !== null && this.postId !== null) {
      await this.finish();
      return;
    }
    if (wanted !== null) this.status.ended(wanted);
    await this.giveUp('ended');
  }

  /** What the page says after the masterpod refused a start. */
  private refusal(answer: ApiResponse<unknown>): LiveSaid {
    const reason = refusalOf(answer);
    if (answer.status === 503 || answer.status === 0 || answer.status === 502 || answer.status === 504) return 'unavailable';
    if (reason === 'license not paid') return 'licenseNotPaid';
    if (reason === 'too many posts today') return 'tooManyPosts';
    return { reason: reasonOf(answer) };
  }

  /**
   * A start did not go through. A live stream that has a post runs on
   * at the masterpod: the page says that it was lost, with the button
   * that brings the streamer back. One that has no post yet is ended at
   * once, so that the site can start anew, and the page says why it did
   * not start.
   */
  private async giveUp(said: LiveSaid): Promise<void> {
    const id = this.liveStreamId();
    const announced = this.postId !== null;
    await this.drop();
    if (announced) {
      this.phase.set('lost');
      return;
    }
    if (id !== null) void this.api.endLiveStream(id);
    this.liveStreamId.set(null);
    this.releaseScreen();
    this.said.set(said);
    this.phase.set('before');
  }

  /** The connection to the media server for one live stream: on a personal site with the live stream's key and the worker that encrypts each frame. Throws when it cannot be made. */
  private async connect(lib: Library, siteId: string, entry: LiveEntry): Promise<{ room: Room; worker: Worker | null }> {
    const keys = this.personal ? new lib.ExternalE2EEKeyProvider() : null;
    const worker = keys === null ? null : new Worker(new URL('../call-e2ee.worker', import.meta.url), { type: 'module' });
    // stopLocalTrackOnUnpublish: the library must not stop the camera and the microphone when this connection ends. They are stopped in close.
    const room = new lib.Room({
      dynacast: true,
      stopLocalTrackOnUnpublish: false,
      videoCaptureDefaults: { resolution: LIVE_CAMERA },
      ...(keys !== null && worker !== null ? { encryption: { keyProvider: keys, worker } } : {}),
    });
    try {
      if (keys !== null) {
        const key = await this.siteKeys.liveKey(siteId, entry.liveStreamId);
        if (key === null) throw new Error('no site key');
        await keys.setKey(key.buffer.slice(key.byteOffset, key.byteOffset + key.byteLength) as ArrayBuffer);
        await room.setE2EEEnabled(true);
      }
      this.listen(lib, room);
      await room.connect(entry.url, entry.token);
      return { room, worker };
    } catch (err) {
      void room.disconnect(false).catch(() => undefined);
      worker?.terminate();
      throw err;
    }
  }

  /**
   * Asks the masterpod to write the live stream's post, with `text` as
   * its text: as it was typed on a business's site, and as ciphertext
   * under the site's text key on a personal site, also when it is empty.
   * While the masterpod answers that the media server does not have the
   * streamer yet, or gives no answer, the request is sent again every
   * LIVE_ANNOUNCE_EVERY_MS, for LIVE_ANNOUNCE_FOR_MS at the most. True
   * when the post is written. False when it is not: the live stream is
   * then ended and the page says why (giveUp).
   */
  private async announce(opening: number, siteId: string, liveStreamId: string, text: string): Promise<boolean> {
    const words = this.personal ? { sealed: await this.siteKeys.seal(siteId, text) } : { body: text };
    const until = Date.now() + LIVE_ANNOUNCE_FOR_MS;
    for (;;) {
      const told = await this.api.announceLiveStream(liveStreamId, words);
      if (opening !== this.opening) return false;
      if (told.ok) {
        this.postId = told.body.postId;
        this.startedAt = told.body.startedAt;
        return true;
      }
      const again = (told.status === 409 && refusalOf(told) === 'streamer not connected') || told.status === 503 || told.status === 0 || told.status === 502 || told.status === 504;
      if (!again || Date.now() >= until) {
        const said = this.refusal(told);
        await this.giveUp(again || said === 'unavailable' ? 'notStarted' : said);
        return false;
      }
      await new Promise((done) => setTimeout(done, LIVE_ANNOUNCE_EVERY_MS));
      if (opening !== this.opening) return false;
    }
  }

  private listen(lib: Library, room: Room): void {
    const event = lib.RoomEvent;
    room
      .on(event.Reconnecting, () => this.reconnecting(room))
      .on(event.SignalReconnecting, () => this.reconnecting(room))
      .on(event.Reconnected, () => {
        if (this.room === room && this.phase() === 'reconnecting') this.phase.set('live');
      })
      .on(event.LocalTrackUnpublished, (publication) => {
        // The browser's own control ended the shared screen, and the library took it out of the live stream: what is left of it is stopped.
        if (publication.source === lib.Track.Source.ScreenShare && this.room === room && this.screenTracks.some((track) => track === publication.track)) void this.stopSharing();
      })
      .on(event.Disconnected, (reason) => void this.disconnected(lib, room, reason));
  }

  private reconnecting(room: Room): void {
    if (this.room === room && this.phase() === 'live') this.phase.set('reconnecting');
  }

  /**
   * The connection to the media server is gone for good. When the media
   * server has closed the live stream, it has ended: a moderator took
   * its post down, the post was deleted, or the masterpod ended it. The
   * page then asks the masterpod for the end's numbers and says them. In
   * every other case the connection did not come back, and the page says
   * that the live stream was lost; the live stream itself runs on for
   * two minutes, and "Back to your live stream" brings the streamer back
   * into it.
   */
  private async disconnected(lib: Library, room: Room, reason: DisconnectReason | undefined): Promise<void> {
    if (this.room !== room) return;
    const ended = reason === lib.DisconnectReason.ROOM_DELETED || reason === lib.DisconnectReason.ROOM_CLOSED;
    const live = this.phase() === 'live' || this.phase() === 'reconnecting';
    await this.drop();
    if (!live) return;
    if (ended) await this.finish();
    else this.phase.set('lost');
  }

  /** The live stream has ended: the masterpod is asked when, and how many watched, with the request that ends a live stream, which writes nothing for one that has ended. */
  private async finish(): Promise<void> {
    const id = this.liveStreamId();
    // The start is taken before the request: the red button's own request can come back first and forget it (end).
    const startedAt = this.startedAt;
    const opening = this.opening;
    const res = id === null ? null : await this.api.endLiveStream(id).catch(() => null);
    if (opening !== this.opening) return;
    // The numbers stay as they are when this request fails: the red button's own request may have brought them already.
    if (res?.ok && startedAt !== null) this.summary.set({ minutes: liveMinutes(startedAt, res.body.endedAt), watched: res.body.watched });
    this.forget(id);
    this.releaseScreen();
    this.releaseDevices();
    this.phase.set('over');
  }

  /** The camera and the microphone are given back to the phone: when the live stream is over, whose page shows no own picture and has no button that starts one, and when the page is left. */
  private releaseDevices(): void {
    this.audioTrack?.stop();
    this.videoTrack?.stop();
    this.audioTrack = null;
    this.videoTrack = null;
    this.ownVideo.set(null);
    this.hasMic.set(false);
    this.hasCamera.set(false);
    this.micOn.set(false);
    this.cameraOn.set(false);
    this.twoCameras.set(false);
  }

  /** This wallet has seen the live stream `id` end: the page is in none any more, and the status service is told, which may still hold an answer that names it as the site's running one. */
  private forget(id: string | null): void {
    if (id !== null) this.status.ended(id);
    this.liveStreamId.set(null);
    this.postId = null;
    this.startedAt = null;
  }

  /** What runs while the live stream does: the number of viewers is read from the media server's own number every LIVE_COUNT_EVERY_MS, and the status request names this live stream, for the comments. */
  private follow(room: Room, liveStreamId: string): void {
    this.offStatus?.();
    this.offStatus = this.status.show(liveStreamId);
    if (this.counter !== null) clearInterval(this.counter);
    const count = (): void => {
      if (this.room === room) this.watching.set(Math.max(0, room.numParticipants - 1));
    };
    this.counter = setInterval(count, LIVE_COUNT_EVERY_MS);
    count();
  }

  /** The newest comments under the live stream's post, read quietly, as the shell's own reads are: the ones that answer none, with their texts opened on a personal site. An answer that a later read overtook is dropped. */
  private async readComments(): Promise<void> {
    const postId = this.postId;
    const siteId = this.siteId;
    if (postId === null || siteId === null) return;
    const read = (this.commentReads += 1);
    const opening = this.opening;
    try {
      const res = await this.api.listSiteComments(postId, { limit: LIVE_STREAMER_COMMENTS }, true);
      if (!res.ok) return;
      const shown: LiveComment[] = [];
      for (const comment of res.body.comments.filter((one) => one.replyTo === null).slice(0, LIVE_STREAMER_COMMENTS)) {
        const text = comment.sealed !== undefined ? await this.siteKeys.openText(siteId, comment.sealed) : (comment.body ?? null);
        shown.push({ commentId: comment.commentId, name: nameOf(comment.from), text, sticker: text !== null && stickerNamed(text) !== null });
      }
      if (read === this.commentReads && opening === this.opening) this.comments.set(shown);
    } catch {
      // The comments stay as they are until the status request says again that they have changed.
    }
  }

  /** Turns this device's microphone on or off. */
  async setMic(on: boolean): Promise<void> {
    const track = this.audioTrack;
    if (track === null || this.busy()) return;
    this.busy.set(true);
    try {
      await (on ? track.unmute() : track.mute());
      this.micOn.set(on);
    } catch {
      // The switch stays where it was.
    } finally {
      this.busy.set(false);
    }
  }

  /** Turns this device's camera on or off. While it is off the viewers see the site's own picture and go on hearing the streamer. */
  async setCamera(on: boolean): Promise<void> {
    const track = this.videoTrack;
    if (track === null || this.busy()) return;
    this.busy.set(true);
    try {
      await (on ? track.unmute() : track.mute());
      this.cameraOn.set(on);
      this.ownVideo.set(on ? track : null);
    } catch {
      // The switch stays where it was.
    } finally {
      this.busy.set(false);
    }
  }

  /** Switches between the front and the back camera. */
  async switchCamera(): Promise<void> {
    const track = this.videoTrack;
    if (track === null || this.busy() || !this.cameraOn()) return;
    this.busy.set(true);
    const front = !this.front();
    try {
      await track.restartTrack({ facingMode: front ? 'user' : 'environment', resolution: LIVE_CAMERA });
      this.front.set(front);
    } catch {
      // The camera that was in use stays.
    } finally {
      this.busy.set(false);
    }
  }

  /**
   * "Share screen" was tapped. The browser itself asks the streamer what
   * to show: the whole screen, one window or one browser tab. The page
   * gets what the streamer picks, and nothing when the streamer closes
   * the browser's dialog: nothing happens then. The
   * shared screen and, where the browser hands one over, its sound go to
   * the media server beside the camera's picture and the microphone's
   * sound, on a personal site encrypted with the live stream's key. When
   * the browser or the media server refuses, the screen says for some
   * seconds that the screen could not be shared.
   */
  async shareScreen(): Promise<void> {
    const lib = this.lib;
    const room = this.room;
    if (lib === null || room === null || !this.canShare || this.phase() !== 'live' || this.sharing() || this.askingScreen()) return;
    this.askingScreen.set(true);
    let tracks: LocalTrack[] = [];
    try {
      tracks = await lib.createLocalScreenTracks({ audio: SCREEN_SOUND });
      if (this.room !== room) {
        tracks.forEach((track) => track.stop());
        return;
      }
      this.screenTracks = tracks;
      for (const track of tracks) await room.localParticipant.publishTrack(track);
      if (this.room !== room || this.screenTracks !== tracks) {
        tracks.forEach((track) => track.stop());
        return;
      }
      this.ownScreen.set((tracks.find((track) => track.kind === lib.Track.Kind.Video) as LocalVideoTrack | undefined) ?? null);
      this.sharing.set(true);
    } catch (err) {
      // What reached the live stream already is taken out of it again, and the browser's capture is stopped.
      if (this.screenTracks === tracks) await this.stopSharing();
      tracks.forEach((track) => track.stop());
      // NotAllowedError: the streamer closed the browser's dialog, or the computer does not let the browser show its screen, which the browser says itself.
      if ((err as Partial<DOMException> | null)?.name !== 'NotAllowedError' && this.room === room) {
        this.said.set('notShared');
        setTimeout(() => {
          if (this.said() === 'notShared') this.said.set(null);
        }, CALL_NOTICE_MS);
      }
    } finally {
      this.askingScreen.set(false);
    }
  }

  /**
   * This device stops sharing its screen: at "Stop sharing", when the
   * browser's own control ended it, and whenever the connection ends
   * (drop). The shared screen and its sound are taken out of the live
   * stream, and the browser's capture is stopped here: the library is
   * told to stop nothing by itself. The viewers then see the camera's
   * picture again.
   */
  async stopSharing(): Promise<void> {
    const tracks = this.screenTracks;
    const room = this.room;
    this.screenTracks = [];
    this.sharing.set(false);
    this.ownScreen.set(null);
    for (const track of tracks) {
      if (room !== null) await room.localParticipant.unpublishTrack(track, true).catch(() => undefined);
      track.stop();
    }
  }

  /**
   * The red button, after the person's yes: the live stream ends for
   * everybody (/end-live-stream). The masterpod writes the end and has
   * the media server close the live stream, on which every viewer's
   * wallet is told at once. The page then says for how long the streamer
   * was live and how many watched. When the masterpod refuses or gives
   * no answer, the live stream runs on and the page says why.
   */
  async end(): Promise<void> {
    const id = this.liveStreamId();
    if (id === null || this.busy() || !this.isLive()) return;
    // The start is taken before the request: the masterpod has the media server close the room before it answers, so the media server's word that the room was deleted can come first, and with it the end is seen and the start forgotten (disconnected, finish).
    const startedAt = this.startedAt;
    const opening = this.opening;
    this.busy.set(true);
    this.said.set(null);
    try {
      const res = await this.api.endLiveStream(id);
      if (opening !== this.opening) return;
      if (!res.ok) {
        this.said.set({ reason: reasonOf(res) });
        return;
      }
      await this.drop();
      this.summary.set(startedAt === null ? null : { minutes: liveMinutes(startedAt, res.body.endedAt), watched: res.body.watched });
      this.forget(id);
      this.releaseScreen();
      this.releaseDevices();
      this.phase.set('over');
    } catch (err) {
      if (opening === this.opening) this.said.set({ reason: err instanceof Error ? err.message : String(err) });
    } finally {
      this.busy.set(false);
    }
  }

  /**
   * The page is left, or the login has ended: the connection to the
   * media server ends, and the camera and the microphone are given back
   * to the phone. A live stream that has a post runs on at the
   * masterpod, for the two minutes in which its streamer can come back.
   * One whose post is not written yet is ended, since nobody was told
   * of it.
   */
  async close(): Promise<void> {
    this.opening += 1;
    const id = this.liveStreamId();
    if (id !== null && this.postId === null && this.phase() === 'starting') void this.api.endLiveStream(id);
    await this.drop();
    this.releaseScreen();
    this.releaseDevices();
    this.siteId = null;
    this.postId = null;
    this.startedAt = null;
    this.liveStreamId.set(null);
    this.refused.set(false);
    this.asking.set(false);
    this.busy.set(false);
    this.said.set(null);
    this.summary.set(null);
    this.phase.set('before');
  }

  /** Ends this page's connection to the media server, if it has one, and everything that hangs on it: a shared screen is stopped. */
  private async drop(): Promise<void> {
    const room = this.room;
    const worker = this.worker;
    this.room = null;
    this.worker = null;
    // The browser's capture of a shared screen is stopped here: the library is told to stop nothing when a connection ends.
    for (const track of this.screenTracks) track.stop();
    this.screenTracks = [];
    this.sharing.set(false);
    this.askingScreen.set(false);
    this.ownScreen.set(null);
    if (this.counter !== null) clearInterval(this.counter);
    this.counter = null;
    this.offStatus?.();
    this.offStatus = null;
    this.commentsAt = null;
    this.commentReads += 1;
    this.comments.set([]);
    this.watching.set(0);
    // false: the camera and the microphone are not stopped with the connection.
    if (room !== null) await room.disconnect(false).catch(() => undefined);
    worker?.terminate();
  }

  /** Asks the browser to keep the screen on while the streamer's screen shows. A browser that has no such thing, or refuses, lets the screen go dark as it does on every page. */
  async keepScreenOn(): Promise<void> {
    if (this.screenLock !== null && !this.screenLock.released) return;
    try {
      this.screenLock = (await navigator.wakeLock?.request('screen')) ?? null;
    } catch {
      this.screenLock = null;
    }
  }

  private releaseScreen(): void {
    void this.screenLock?.release().catch(() => undefined);
    this.screenLock = null;
  }

  /** True while this page is connected to the media server as the streamer, or bringing its connection back. */
  isLive(): boolean {
    const phase = this.phase();
    return phase === 'live' || phase === 'reconnecting';
  }
}

/** A pod's name as a comment shows it: a business's name, or a person's first and last name. The streamer's screen and the whole-screen view of a live picture name a comment's writer so. */
export function nameOf(from: SiteCommentItem['from']): string {
  return from.business ? from.firstName : `${from.firstName} ${from.lastName}`.trim();
}
