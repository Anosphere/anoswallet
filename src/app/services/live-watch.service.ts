import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import type { DisconnectReason, RemoteTrackPublication, Room, Track } from 'livekit-client';
import { LIVE_COUNT_EVERY_MS, LIVE_IDLE_MS, LIVE_RETRY_MS, LIVE_START_AFTER_MS } from '../constants';
import { refusalOf } from '../sites';
import { MasterpodApiService } from './masterpod-api.service';
import { SessionService } from './session.service';
import { SiteKeysService } from './site-keys.service';

/** livekit-client, the library of LiveKit's makers for browsers. It is fetched the first time a live picture is about to start on this device, and not before. */
type Library = typeof import('livekit-client');

/**
 * What the place of a live picture shows. idle: nothing is asked for yet,
 * because the place is not in sight or has not been for long enough.
 * starting: the masterpod and the media server are being asked. playing:
 * the streamer's picture, or the screen that the streamer shares.
 * cameraOff: the streamer is there with the camera off and shares no
 * screen. away: the streamer is not at the media server, or this wallet's
 * own connection to it is being made again. full: the live stream has as
 * many viewers as it takes. unavailable: it cannot be shown right now,
 * and the wallet tries again by itself. cannot: it cannot be shown on
 * this device at all. paused: a play button, after five minutes without
 * a touch, on a phone that lets no picture start by itself, or because
 * this member watches in another window. over: the live stream has
 * ended.
 */
export type LiveView = 'idle' | 'starting' | 'playing' | 'cameraOff' | 'away' | 'full' | 'unavailable' | 'cannot' | 'paused' | 'over';

/** What a viewer is told about the live stream that it shows. */
export interface LiveTarget {
  liveStreamId: string;
  /** The site's pod id: the id under which the streamer is at the media server. */
  siteId: string;
  /** True for a personal site's live stream, which is encrypted with a key of the site. */
  personal: boolean;
}

/** How often the service looks whether a live picture with no sound has been left alone for LIVE_IDLE_MS. */
const IDLE_LOOK_MS = 15_000;

/**
 * The viewers' side of the live streams of the sites (the plan is
 * forclaude/live-streams-plan-1.md): what the place of a live picture in
 * a post (components/live-post.component.ts) needs. Each such place has
 * a LiveViewer of its own, made here; this service holds what they share:
 * the library, which of them has its sound on, and when the page was last
 * touched.
 *
 * A viewer's wallet asks the masterpod for a place (/watch-live-stream)
 * once the place of the live picture has been in sight for a second. The
 * answer has the media server's address and an access token that names
 * the member by a made-up id, receives, and sends nothing. The wallet
 * then connects to the media server directly and draws the streamer's
 * picture, without sound. It takes the picture and the sound of one
 * person alone, the one who is there under the site's pod id, and on a
 * personal site only what is encrypted with the live stream's key
 * (site-keys.service's liveKey). The sound is asked for when the member
 * turns it on, and of two live pictures on the screen one has it.
 *
 * While the streamer shares a screen (the plan is
 * forclaude/call-and-live-additions-plan-1.md), the wallet asks the media
 * server for one picture, the shared screen, in the place of the
 * camera's, so the member sees the shared screen where they saw the
 * streamer. With the sound on it plays the streamer's microphone and
 * the sound of the shared screen. When the streamer stops sharing, the
 * camera's picture is asked for again.
 *
 * The wallet leaves a live stream when no part of its post is in sight,
 * when another page opens, and when the wallet is no longer on the
 * phone's screen. Nothing of a live stream is written into the browser's
 * storage.
 */
@Injectable({ providedIn: 'root' })
export class LiveWatchService {
  readonly api = inject(MasterpodApiService);
  readonly siteKeys = inject(SiteKeysService);
  private readonly session = inject(SessionService);

  private lib: Promise<Library> | null = null;
  private readonly viewers = new Set<LiveViewer>();
  /** When the page was last touched: a tap, a key, a scroll. At the wallet's start it counts as touched. */
  private touched = Date.now();

  constructor() {
    // The session ended, or another pod unlocked in this tab: every live picture leaves its live stream.
    effect(() => {
      this.session.anopodId();
      untracked(() => this.leaveAll());
    });
    // The page's touches, and a look every IDLE_LOOK_MS: a live picture whose sound is off and that plays stops when the page was not touched for LIVE_IDLE_MS. Both run from the wallet's start, for which the shell makes this service (app.ts): "not touched" is then true of the page, and not of how long ago the first post of a live stream was drawn.
    const touch = (): void => {
      this.touched = Date.now();
    };
    for (const name of ['pointerdown', 'keydown', 'wheel', 'touchstart']) document.addEventListener(name, touch, { capture: true, passive: true });
    document.addEventListener('scroll', touch, { capture: true, passive: true });
    setInterval(() => {
      if (!this.idle()) return;
      for (const viewer of this.viewers) viewer.leftAlone();
    }, IDLE_LOOK_MS);
  }

  /** A viewer for one place of a live picture. The place calls its `close` when it is taken off the screen. */
  viewer(target: LiveTarget): LiveViewer {
    const viewer = new LiveViewer(this, target);
    this.viewers.add(viewer);
    return viewer;
  }

  /** Every live picture of this wallet leaves its live stream: at the end of a login, before the box that says so. */
  leaveAll(): void {
    for (const viewer of this.viewers) viewer.leave('idle');
  }

  /** The library, fetched once. A fetch that failed is tried again by the next live picture. */
  library(): Promise<Library> {
    this.lib ??= import('livekit-client').catch((err: unknown) => {
      this.lib = null;
      throw err;
    });
    return this.lib;
  }

  /** One live picture has its sound on: every other one's goes off. */
  soundTo(owner: LiveViewer): void {
    for (const viewer of this.viewers) if (viewer !== owner) viewer.setSound(false);
  }

  closed(viewer: LiveViewer): void {
    this.viewers.delete(viewer);
  }

  /** The page was not touched for LIVE_IDLE_MS. */
  idle(): boolean {
    return Date.now() - this.touched >= LIVE_IDLE_MS;
  }
}

/**
 * One place of a live picture: its connection to the media server, and
 * what the place draws. The place tells it what is in sight (seen) and
 * hands it the picture's element (screen); it reads `view`, `sound`,
 * `count` and `ended`.
 */
export class LiveViewer {
  /** What the place shows. */
  readonly view = signal<LiveView>('idle');
  /** The sound is on. */
  readonly sound = signal(false);
  /** The picture is the streamer's shared screen, and not the camera's. */
  readonly shot = signal(false);
  /** How many are watching by the media server's own number, while this wallet is connected; null while it is not. */
  readonly count = signal<number | null>(null);

  private room: Room | null = null;
  private worker: Worker | null = null;
  private lib: Library | null = null;
  private screen: HTMLVideoElement | null = null;
  private track: Track | null = null;
  /** The streamer's sounds that play while the member has the sound on, by the id of each one's track: the microphone's, and a shared screen's. Each with the element that plays it. */
  private readonly voices = new Map<string, { track: Track; element: HTMLMediaElement }>();
  private placeInSight = false;
  private postInSight = false;
  private onScreen = document.visibilityState === 'visible';
  private startTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private counter: ReturnType<typeof setInterval> | null = null;
  /** Counts the starts, so that what an earlier start still awaits is dropped. */
  private run = 0;
  private closed = false;
  /** The phone lets no picture start by itself: the play button stands for the library's own start of the picture. */
  private needsTap = false;
  /** This wallet's own connection to the media server is being made again: no picture arrives meanwhile. */
  private remaking = false;
  /** On a personal site: the person under the site's id has shown a publication that is not marked as encrypted, in this connection (refresh). */
  private plain = false;

  constructor(
    private readonly shared: LiveWatchService,
    private readonly target: LiveTarget,
  ) {}

  /** The picture's element of the place. */
  setScreen(screen: HTMLVideoElement | null): void {
    if (this.screen === screen) return;
    if (this.screen !== null && this.track !== null) this.track.detach(this.screen);
    this.screen = screen;
    if (screen !== null && this.track !== null) this.track.attach(screen);
  }

  /**
   * What is in sight: the place of the live picture (at least half of
   * it), any part of its post, and the wallet itself on the phone's
   * screen. The live picture starts once its place has been in sight for
   * LIVE_START_AFTER_MS, and the wallet leaves the live stream when no
   * part of the post is in sight or the wallet is not on the screen.
   */
  seen(what: { place?: boolean; post?: boolean; onScreen?: boolean }): void {
    if (what.place !== undefined) this.placeInSight = what.place;
    if (what.post !== undefined) this.postInSight = what.post;
    if (what.onScreen !== undefined) this.onScreen = what.onScreen;
    if (this.closed) return;
    if (!this.postInSight || !this.onScreen) {
      // A play button after five minutes without a touch, and one of a second window, stay until the member taps them.
      if (this.view() !== 'over' && this.view() !== 'cannot') this.leave(this.view() === 'paused' && this.room === null ? 'paused' : 'idle');
      return;
    }
    this.wait();
  }

  /** Starts the picture LIVE_START_AFTER_MS from now, when its place is in sight and nothing stands against it; a place that leaves sight before then starts nothing. */
  private wait(): void {
    const idle = this.view() === 'idle';
    if (!this.placeInSight || !this.onScreen) {
      if (this.startTimer !== null) clearTimeout(this.startTimer);
      this.startTimer = null;
      return;
    }
    if (!idle || this.room !== null || this.startTimer !== null) return;
    this.startTimer = setTimeout(() => {
      this.startTimer = null;
      if (this.placeInSight && this.onScreen && this.view() === 'idle' && this.room === null && !this.closed) this.byItself();
    }, LIVE_START_AFTER_MS);
  }

  /**
   * A start with no tap. On a page that was not touched for LIVE_IDLE_MS
   * nothing is started: the place shows the play button, as it does when
   * a live picture is stopped after that time. A page that lies open with
   * nobody at it would otherwise connect for the seconds until the next
   * look, and its member would be counted among those who watched.
   */
  private byItself(): void {
    if (this.shared.idle()) {
      this.clearTimers();
      this.view.set('paused');
      return;
    }
    void this.start();
  }

  /**
   * Asks the masterpod for a place and connects to the media server. The
   * masterpod's refusals: the live stream has ended, or is gone (over);
   * it is full (full: the place asks again when the status request says
   * that it no longer is); this pod does not follow the personal site
   * (cannot). No answer, or the media server's refusal, shows that the
   * live stream cannot be shown right now, and the start is tried again
   * LIVE_RETRY_MS later while the post is in sight.
   */
  private async start(): Promise<void> {
    const run = (this.run += 1);
    const mine = (): boolean => run === this.run && !this.closed;
    this.clearTimers();
    this.view.set('starting');
    let room: Room | null = null;
    let worker: Worker | null = null;
    try {
      const lib = await this.shared.library();
      const key = this.target.personal ? await this.shared.siteKeys.liveKey(this.target.siteId, this.target.liveStreamId) : null;
      if (!mine()) return;
      if (this.target.personal && key === null) {
        this.view.set('cannot');
        return;
      }
      const answer = await this.shared.api.watchLiveStream(this.target.liveStreamId);
      if (!mine()) return;
      if (!answer.ok) {
        const reason = refusalOf(answer);
        if (answer.status === 404 || (answer.status === 409 && reason === 'live stream ended')) this.view.set('over');
        else if (answer.status === 409 && reason === 'live stream full') this.view.set('full');
        else if (answer.status === 403) this.view.set('cannot');
        else this.again();
        return;
      }
      const keys = key === null ? null : new lib.ExternalE2EEKeyProvider();
      worker = keys === null ? null : new Worker(new URL('../call-e2ee.worker', import.meta.url), { type: 'module' });
      room = new lib.Room({ adaptiveStream: true, ...(keys !== null && worker !== null ? { encryption: { keyProvider: keys, worker } } : {}) });
      if (keys !== null && key !== null) {
        await keys.setKey(key.buffer.slice(key.byteOffset, key.byteOffset + key.byteLength) as ArrayBuffer);
        await room.setE2EEEnabled(true);
      }
      this.listen(lib, room, answer.body.streamer);
      // autoSubscribe false: nothing is received until this wallet asks for it: the streamer's picture now, and the sound when the member turns it on.
      await room.connect(answer.body.url, answer.body.token, { autoSubscribe: false });
      if (!mine()) {
        void room.disconnect().catch(() => undefined);
        worker?.terminate();
        return;
      }
      this.lib = lib;
      this.room = room;
      this.worker = worker;
      const connected = room;
      this.counter = setInterval(() => this.counted(connected, answer.body.streamer), LIVE_COUNT_EVERY_MS);
      this.refresh(lib, room, answer.body.streamer);
    } catch (err) {
      if (room !== null) void room.disconnect().catch(() => undefined);
      worker?.terminate();
      if (!mine()) return;
      // The media server no longer has the live stream: it ended between the masterpod's answer and this connection.
      if ((err as { status?: number } | null)?.status === 404) this.view.set('over');
      else this.again();
    }
  }

  /** The live picture cannot be shown right now: the place says so, and the start is tried again LIVE_RETRY_MS later while the post is in sight. */
  private again(): void {
    this.view.set('unavailable');
    if (this.retryTimer !== null) clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.closed || this.view() !== 'unavailable') return;
      if (this.postInSight && this.onScreen) this.byItself();
      else this.view.set('idle');
    }, LIVE_RETRY_MS);
  }

  /** The status request says that the live stream is no longer full: a place that was refused asks again. */
  notFull(): void {
    if (this.view() === 'full' && !this.closed && this.postInSight && this.onScreen) this.byItself();
  }

  private listen(lib: Library, room: Room, streamer: string): void {
    const event = lib.RoomEvent;
    const again = (): void => {
      if (this.room === room) this.refresh(lib, room, streamer);
    };
    room
      .on(event.ParticipantConnected, again)
      .on(event.ParticipantDisconnected, again)
      .on(event.TrackPublished, again)
      .on(event.TrackUnpublished, again)
      .on(event.TrackMuted, again)
      .on(event.TrackUnmuted, again)
      .on(event.TrackSubscribed, again)
      .on(event.TrackUnsubscribed, again)
      .on(event.VideoPlaybackStatusChanged, again)
      .on(event.Reconnecting, () => this.remade(lib, room, streamer, true))
      .on(event.Reconnected, () => this.remade(lib, room, streamer, false))
      .on(event.Disconnected, (reason) => this.disconnected(lib, room, reason));
  }

  /** The library says that this wallet's own connection to the media server is being made again, or that it is back. Meanwhile the place shows the site's picture and the sentence that the connection was lost, in place of a picture that stands still. */
  private remade(lib: Library, room: Room, streamer: string, remaking: boolean): void {
    if (this.room !== room) return;
    this.remaking = remaking;
    this.refresh(lib, room, streamer);
  }

  /**
   * Reads from the library what this place shows. Only the person who is
   * there under the site's pod id is looked at, and on a personal site
   * only what is encrypted: the library would also pass on a picture that
   * says of itself that it is not, which no wallet sends. One picture is
   * asked for at once: the shared screen while the streamer shares one,
   * and the camera's otherwise. The streamer's sounds, the microphone's
   * and a shared screen's, are asked for while the member has the sound
   * on.
   */
  private refresh(lib: Library, room: Room, streamer: string): void {
    const person = room.remoteParticipants.get(streamer);
    // On a personal site nothing of this person is taken for the rest of this connection once one of their publications is not marked as encrypted. The library decides by a person's newest publication whether it decrypts that person's frames at all, so beside a publication that is marked as plain, a plain picture that is marked as encrypted would be shown as it comes. No wallet sends so: it takes the media server's own secret to be there under a site's id.
    if (this.target.personal && person !== undefined && Array.from(person.trackPublications.values()).some((publication) => !publication.isEncrypted)) this.plain = true;
    if (this.plain && person !== undefined) for (const publication of person.trackPublications.values()) if (publication.isDesired) publication.setSubscribed(false);
    const taken = (publication: RemoteTrackPublication | undefined): RemoteTrackPublication | undefined => (publication !== undefined && (!this.target.personal || (publication.isEncrypted && !this.plain)) ? publication : undefined);
    const camera = taken(person?.getTrackPublication(lib.Track.Source.Camera));
    const shot = taken(person?.getTrackPublication(lib.Track.Source.ScreenShare));
    const sounds = [taken(person?.getTrackPublication(lib.Track.Source.Microphone)), taken(person?.getTrackPublication(lib.Track.Source.ScreenShareAudio))].filter((one): one is RemoteTrackPublication => one !== undefined);
    // The one picture that this place draws: the shared screen while the streamer shares one, and the camera's otherwise. The camera's picture is then no longer taken, so the phone receives one picture and not two.
    const shown = shot ?? camera;
    if (shown !== undefined && !shown.isDesired) shown.setSubscribed(true);
    if (shot !== undefined && camera !== undefined && camera.isDesired) camera.setSubscribed(false);
    for (const sound of sounds) if (sound.isDesired !== this.sound()) sound.setSubscribed(this.sound());
    const picture = shown !== undefined && !shown.isMuted ? (shown.videoTrack ?? null) : null;
    this.shot.set(shot !== undefined);
    if (picture !== this.track) {
      if (this.track !== null && this.screen !== null) this.track.detach(this.screen);
      this.track = picture;
      if (picture !== null && this.screen !== null) picture.attach(this.screen);
    }
    // The sounds that play: each of the streamer's sounds that has come, while the member has the sound on.
    const playing = new Map<string, Track>();
    if (this.sound()) for (const sound of sounds) if (sound.audioTrack) playing.set(sound.trackSid, sound.audioTrack);
    for (const [sid, held] of this.voices) {
      if (playing.get(sid) === held.track) continue;
      held.track.detach(held.element);
      held.element.remove();
      this.voices.delete(sid);
    }
    for (const [sid, track] of playing) if (!this.voices.has(sid)) this.voices.set(sid, { track, element: track.attach() });
    this.counted(room, streamer);
    if (person === undefined || this.remaking) {
      this.view.set('away');
      return;
    }
    // A picture that has been asked for and has not come yet: the place waits as it is.
    if (shown !== undefined && !shown.isMuted && picture === null) return;
    if (picture === null) {
      this.view.set('cameraOff');
      return;
    }
    this.needsTap = !room.canPlaybackVideo;
    this.view.set(this.needsTap ? 'paused' : 'playing');
  }

  /** The media server's number of the people in the live stream, less the streamer while the streamer is there. */
  private counted(room: Room, streamer: string): void {
    if (this.room !== room) return;
    this.count.set(Math.max(0, room.numParticipants - (room.remoteParticipants.has(streamer) ? 1 : 0)));
  }

  /** The elements that play the streamer's sounds are let go. */
  private silence(): void {
    for (const held of this.voices.values()) {
      held.track.detach(held.element);
      held.element.remove();
    }
    this.voices.clear();
  }

  /**
   * The connection to the media server is gone for good. The media
   * server closed the live stream: it is over. This member connected in
   * another window, which took this one's place: a play button, and no
   * try by itself, so that two windows do not take the place from each
   * other. Every other case: it cannot be shown right now, and the start
   * is tried again by itself.
   */
  private disconnected(lib: Library, room: Room, reason: DisconnectReason | undefined): void {
    if (this.room !== room) return;
    const reasons = lib.DisconnectReason;
    this.drop();
    if (reason === reasons.ROOM_DELETED || reason === reasons.ROOM_CLOSED) this.view.set('over');
    else if (reason === reasons.DUPLICATE_IDENTITY) this.view.set('paused');
    else if (this.postInSight && this.onScreen) this.again();
    else this.view.set('idle');
  }

  /**
   * A tap on the live picture. On a play button it starts the picture:
   * on a phone that lets none start by itself the library is told to
   * start it, inside the tap, and otherwise the place asks for the live
   * stream anew. On a live picture it turns the sound on, and a second
   * tap turns it off; the sound of every other live picture goes off.
   * The browser lets sound play only when a tap asks, so the library is
   * told to start it inside the tap.
   */
  tap(): void {
    if (this.closed) return;
    if (this.view() === 'paused') {
      if (this.room !== null && this.needsTap) void this.room.startVideo().catch(() => undefined);
      else if (this.room === null) void this.start();
      return;
    }
    if (this.view() === 'playing' || this.view() === 'cameraOff') this.setSound(!this.sound(), true);
  }

  /** Turns the sound on or off. `tapped` says that a tap asked, which lets the browser play it. */
  setSound(on: boolean, tapped = false): void {
    if (this.sound() === on) return;
    if (on && (this.room === null || !tapped)) return;
    this.sound.set(on);
    const room = this.room;
    if (on && room !== null) {
      this.shared.soundTo(this);
      void room.startAudio().catch(() => undefined);
    }
    if (room !== null && this.lib !== null) this.refresh(this.lib, room, this.target.siteId);
  }

  /** The page was not touched for LIVE_IDLE_MS: a live picture that plays with its sound off stops, its place shows a play button, and the wallet leaves the live stream. */
  leftAlone(): void {
    if (this.room !== null && !this.sound() && (this.view() === 'playing' || this.view() === 'cameraOff' || this.view() === 'away')) this.leave('paused');
  }

  /** The live stream has ended, by the status request or by the list of posts. */
  over(): void {
    if (this.view() !== 'over') this.leave('over');
  }

  /** Leaves the live stream, if this place is in it, and shows `view`. */
  leave(view: LiveView): void {
    this.run += 1;
    this.clearTimers();
    this.drop();
    this.view.set(view);
  }

  /** The place is taken off the screen. */
  close(): void {
    this.closed = true;
    this.run += 1;
    this.clearTimers();
    this.drop();
    this.shared.closed(this);
  }

  private clearTimers(): void {
    if (this.startTimer !== null) clearTimeout(this.startTimer);
    if (this.retryTimer !== null) clearTimeout(this.retryTimer);
    this.startTimer = null;
    this.retryTimer = null;
  }

  /** Ends this place's connection to the media server, if it has one, and everything that hangs on it. */
  private drop(): void {
    const room = this.room;
    const worker = this.worker;
    this.room = null;
    this.worker = null;
    if (this.counter !== null) clearInterval(this.counter);
    this.counter = null;
    if (this.track !== null && this.screen !== null) this.track.detach(this.screen);
    this.track = null;
    this.shot.set(false);
    this.silence();
    this.needsTap = false;
    this.remaking = false;
    this.plain = false;
    this.sound.set(false);
    this.count.set(null);
    if (room !== null) void room.disconnect().catch(() => undefined);
    worker?.terminate();
  }
}
