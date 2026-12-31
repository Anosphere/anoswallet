import { Component, DestroyRef, ElementRef, effect, inject, input, signal, untracked } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { LanguageService } from '../services/language.service';
import { MasterpodApiService } from '../services/masterpod-api.service';
import { videoLength } from '../video-file';

/** A play that the member has paused is ended by this part after this long, and the still picture stands again: the masterpod deletes a play five minutes after the player's last request, and Safari's player tells a page nothing when its play is gone. */
const PAUSE_MS = 240_000;

/** A play is given a new one at this age: the masterpod deletes a play thirty minutes after its start. */
const PLAY_AGE_MS = 29 * 60_000;

/** How often this part looks whether a video that should be playing moves, and after how long without a move it starts a new play at the same second. */
const WATCH_EVERY_MS = 2_000;
const STALL_MS = 15_000;

/** How many new plays in a row are started for a video that does not move, before the part says that the video cannot be played. */
const RENEWALS = 2;

/** How long the wallet waits for the masterpod's answer to the end of a play. */
const END_TIMEOUT_MS = 30_000;

/** The part that has the page's one place for a video: the part whose video is playing or stands paused in its player, or whose play is being started, when there is one. A page can show several videos, and the masterpod keeps one play for a pod: the start of a second one ends the first. So when the play button of another part is tapped, that part takes the place at once, before the masterpod is asked, and the part that had it goes back to its still picture. */
let playing: VideoPlayerComponent | null = null;

/** The starts of plays on this page, one after the other. Two starts that travelled at the same moment could reach the masterpod in either order, and the later one ends the other's play. */
let lastStart: Promise<void> = Promise.resolve();

/**
 * A video on a page of the wallet: its still picture with a play button
 * and the video's length, and, from the tap on the play button, the
 * browser's own player with its own controls.
 *
 * The page hands this part the still picture as an address of the
 * browser's own (`poster`), the video's length (`milliseconds`), the
 * words for a reader who does not see the picture (`label`), the shape
 * of the picture's place while it is not there (`ratio`), and `start`:
 * a function that starts a play at the masterpod and answers the play's
 * id, or null when no play was started. For a video keeper that is
 * keeper-videos.service's startPlay, which hands the masterpod the
 * video's key for this one play, for a post's video
 * site-videos.service's, and for a chat's video
 * chat-videos.service's. The player then asks this wallet's
 * server for /video-play/<the play's id>, range after range, and the
 * masterpod decrypts what it sends of an encrypted video.
 *
 * This part ends a play, so that the masterpod deletes the key: when the
 * video has reached its end, when the part leaves the page, when the
 * video has stood paused for PAUSE_MS, and when another video on the
 * page is started: one video plays at a time. The still picture with the
 * play button then stands again, and the next tap starts a new play at
 * the second where the video stood. A play that is PLAY_AGE_MS old gets a
 * new one in its place, at the same second. So the player never holds
 * the address of a play that the masterpod has deleted: Safari's player
 * would ask such an address again without end and tell the page
 * nothing. For what this part cannot foresee, it looks every
 * WATCH_EVERY_MS whether a video that should be playing moves, and after
 * STALL_MS without a move, or at the player's own error, it starts a new
 * play at the same second. After RENEWALS new plays in a row during
 * which the video did not move either, it says that the video cannot be
 * played right now.
 *
 * A page whose video is no video keeper, post's video or chat's video
 * hands this part three things more. The editor's page of anoCut does,
 * for the video that anoCut made: `address`, the address at this
 * wallet's server under which a play of that video is asked for; `end`,
 * the request that tells the masterpod that such a play is over; and
 * `held`, true while the page itself reads the video through a play of
 * its own, for a download. The masterpod keeps one such play for a pod,
 * so while `held` is true this part's own play is ended, and its play
 * button is off.
 */
@Component({
  selector: 'app-video-player',
  imports: [MatIconModule, MatProgressBarModule],
  template: `
    <div class="stage">
      @if (playId(); as id) {
        <video
          #player
          class="picture"
          controls
          playsinline
          preload="auto"
          [src]="address() + id"
          [poster]="poster()"
          (loadedmetadata)="onLoaded(player)"
          (play)="onPlay()"
          (playing)="onPlay()"
          (pause)="onPause(player)"
          (ended)="onEnded()"
          (error)="renew(player)"
        ></video>
      } @else {
        @if (poster(); as address) {
          <img class="picture" [src]="address" [alt]="label()" />
        } @else {
          <div class="picture none" [style.aspect-ratio]="ratio()"></div>
        }
        <button type="button" class="play" (click)="play()" [disabled]="starting() || held()" [attr.aria-label]="t().keepers.play"><mat-icon>play_arrow</mat-icon></button>
        <span class="length">{{ length() }}</span>
      }
    </div>
    @if (starting()) {
      <mat-progress-bar mode="indeterminate" />
    }
    @if (playFailed()) {
      <p class="error">{{ t().keepers.videoNotPlayed }}</p>
    }
  `,
  styles: `
    :host { display: block; }
    .stage { position: relative; }
    .picture { display: block; max-width: 100%; height: auto; max-height: 80vh; margin: 0 auto; border-radius: 8px; background: var(--mat-sys-surface-container); }
    .picture.none { width: 100%; }
    video.picture { width: 100%; }
    .play { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); display: flex; align-items: center; justify-content: center; width: 72px; height: 72px; padding: 0; border: none; border-radius: 50%; color: #fff; background: rgba(0, 0, 0, 0.55); cursor: pointer; }
    .play:disabled { opacity: 0.6; cursor: default; }
    .play mat-icon { width: 44px; height: 44px; font-size: 44px; }
    .length { position: absolute; right: 8px; bottom: 8px; padding: 1px 6px; border-radius: 4px; font-size: 13px; color: #fff; background: rgba(0, 0, 0, 0.6); }
    .error { color: var(--mat-sys-error); }
  `,
})
export class VideoPlayerComponent {
  /** The still picture, as an address of the browser's own; null when the page has none to show. */
  readonly poster = input<string | null>(null);
  /** How long the video is, in thousandths of a second. */
  readonly milliseconds = input.required<number>();
  /** What the still picture is called for a reader who does not see it. */
  readonly label = input('');
  /** The shape of the still picture's place while the page has no picture to show there, as CSS takes it: the video's width, a slash and its height. */
  readonly ratio = input('16 / 9');
  /** Starts a play at the masterpod and answers the play's id, 64 hex characters, or null when none was started. */
  readonly start = input.required<() => Promise<string | null>>();
  /** The address at this wallet's server under which the player asks for the video of a play, as far as the play's id: that of a video's play, unless the page names another. */
  readonly address = input('/video-play/');
  /** Tells the masterpod that a play is over. Null stands for the end of a video's play; a page that names another address hands the end that belongs to it. */
  readonly end = input<((playId: string) => Promise<unknown>) | null>(null);
  /** True while the page reads the video through a play of its own: this part's own play is ended then, and its play button is off. */
  readonly held = input(false);

  private readonly api = inject(MasterpodApiService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly t = inject(LanguageService).words;

  /** The play that is under way: its id, under which the player asks for the video. Null while the still picture stands. */
  protected readonly playId = signal<string | null>(null);
  /** A play is being started: the play button is off. */
  protected readonly starting = signal(false);
  /** The video could not be played right now. */
  protected readonly playFailed = signal(false);
  /** The second at which the next play begins: where the video stood when its last play was ended. */
  private resumeAt = 0;
  /** The member wants the video to play: set by the player's own play, taken back by its pause. */
  private wanted = false;
  /** Where the video stood at the last look, when it last moved, and how many new plays in a row were started because it did not. */
  private seenAt = -1;
  private movedAt = 0;
  private renewals = 0;
  /** The timers of a play: the end of a long pause, the play's age, and the look whether the video moves. */
  private pauseTimer: ReturnType<typeof setTimeout> | null = null;
  private ageTimer: ReturnType<typeof setTimeout> | null = null;
  private watch: ReturnType<typeof setInterval> | null = null;
  /** True once the part has left the page: a play that was being started then is ended at once. */
  private gone = false;

  constructor() {
    // The page begins to read the video through a play of its own: this part's play is ended, and the still picture stands again at the second where the video stood.
    effect(() => {
      if (this.held()) untracked(() => this.rest());
    });
    inject(DestroyRef).onDestroy(() => {
      this.gone = true;
      this.endPlay();
    });
  }

  /** The video's length as it stands on the still picture: 3:00. */
  protected length(): string {
    return videoLength(this.milliseconds());
  }

  /** The play button: a play is started, and the player takes the still picture's place. It begins at the second where the last play of this part stood. */
  protected async play(): Promise<void> {
    if (this.starting() || this.playId() !== null || this.held()) return;
    // Another video of the page that plays, stands paused or is being started goes back to its still picture, and its play is ended. This part takes the page's one place now, so a tap on a third video in the next moment finds it taken.
    if (playing !== null && playing !== this) playing.rest();
    playing = this;
    this.starting.set(true);
    this.playFailed.set(false);
    // The start waits for the start before it, if one is still on its way.
    const before = lastStart;
    let done = (): void => {};
    lastStart = new Promise<void>((resolve) => (done = resolve));
    await before;
    // Another video was tapped while this one waited: nothing is started for this one.
    const id = playing === this ? await this.startOne() : null;
    done();
    this.starting.set(false);
    if (playing !== this) {
      // Another video has taken the place meanwhile: a play that was started for this one is ended, and the still picture stays.
      if (id !== null) this.tellEnd(id);
      return;
    }
    if (id === null) {
      playing = null;
      if (!this.gone) this.playFailed.set(true);
      return;
    }
    this.renewals = 0;
    this.begin(id);
  }

  /** Starts a play through the page's function. A play that was started while the part left the page is ended at once, and none is answered. */
  private async startOne(): Promise<string | null> {
    let id: string | null = null;
    try {
      id = await this.start()();
    } catch {
      id = null;
    }
    if (id !== null && this.gone) {
      this.tellEnd(id);
      return null;
    }
    return id;
  }

  /** A play has been started: the player gets its address, and the play's timers begin. */
  private begin(id: string): void {
    this.clearTimers();
    playing = this;
    this.wanted = true;
    this.seenAt = -1;
    this.movedAt = Date.now();
    this.playId.set(id);
    this.ageTimer = setTimeout(() => this.old(), PLAY_AGE_MS);
    this.watch = setInterval(() => this.look(), WATCH_EVERY_MS);
  }

  /** The player knows the video: it is put at the second where the last play stood, and plays. A browser that does not let a page start a video leaves it standing with the player's own play button. */
  protected onLoaded(player: HTMLVideoElement): void {
    if (this.resumeAt > 0 && this.resumeAt < player.duration) player.currentTime = this.resumeAt;
    if (this.wanted) void player.play().catch(() => {});
  }

  /** The video plays: a pause that was counted is over. */
  protected onPlay(): void {
    this.wanted = true;
    this.movedAt = Date.now();
    if (this.pauseTimer !== null) clearTimeout(this.pauseTimer);
    this.pauseTimer = null;
  }

  /** The member has paused the video: after PAUSE_MS the play is ended and the still picture stands again, at this second. A video that has reached its end, a player that looks for another place in the video, and a player that has just been given a new play pause too and are not meant. */
  protected onPause(player: HTMLVideoElement): void {
    if (player.ended || player.seeking || player.readyState === 0) return;
    this.wanted = false;
    if (this.pauseTimer !== null) clearTimeout(this.pauseTimer);
    this.pauseTimer = setTimeout(() => this.rest(), PAUSE_MS);
  }

  /** The video has reached its end: the play is over, and the next one begins at the start. */
  protected onEnded(): void {
    this.resumeAt = 0;
    this.endPlay();
  }

  /** The look whether a video that should be playing moves. */
  private look(): void {
    const player = this.player();
    if (player === null || !this.wanted || player.paused || player.ended) return;
    if (player.currentTime !== this.seenAt) {
      this.seenAt = player.currentTime;
      this.movedAt = Date.now();
      this.renewals = 0;
      return;
    }
    if (Date.now() - this.movedAt > STALL_MS) void this.renew(player);
  }

  /** The play is PLAY_AGE_MS old: a video that plays gets a new play, and one that stands paused goes back to its still picture. */
  private old(): void {
    const player = this.player();
    if (player !== null && this.wanted) void this.renew(player);
    else this.rest();
  }

  /** Ends the play and shows the still picture again, at the second where the video stands. */
  private rest(): void {
    const player = this.player();
    if (player !== null && !player.ended) this.resumeAt = player.currentTime;
    this.endPlay();
  }

  /**
   * Starts a new play in the place of the one that the player has, at the
   * second where the video stands: at the player's own error, when a
   * video that should be playing has not moved for STALL_MS, and at the
   * play's age. The masterpod ends the old play at the start of the new
   * one. After RENEWALS new plays in a row during which the video did not
   * move, the part says that the video cannot be played right now.
   */
  protected async renew(player: HTMLVideoElement): Promise<void> {
    if (this.playId() === null || this.starting()) return;
    if (player.currentTime > 0) this.resumeAt = player.currentTime;
    if (this.renewals >= RENEWALS) {
      this.endPlay();
      this.playFailed.set(true);
      return;
    }
    this.renewals += 1;
    this.starting.set(true);
    const id = await this.startOne();
    this.starting.set(false);
    if (playing !== this) {
      // Another video was tapped while the new play was being started: this part was put to rest then, and it stays so.
      if (id !== null) this.tellEnd(id);
      return;
    }
    if (id === null) {
      this.endPlay();
      if (!this.gone) this.playFailed.set(true);
      return;
    }
    this.begin(id);
  }

  /** The player that is on the page, or null while the still picture stands. */
  private player(): HTMLVideoElement | null {
    return this.host.nativeElement.querySelector('video');
  }

  /** Ends the play that is under way, if there is one: the masterpod is told, the timers stop, and the still picture stands again. */
  private endPlay(): void {
    this.clearTimers();
    this.wanted = false;
    if (playing === this) playing = null;
    const id = this.playId();
    if (id === null) return;
    this.playId.set(null);
    this.tellEnd(id);
  }

  /** Tells the masterpod that a play is over, so that it deletes the key now and not minutes later: with the page's own request when it handed one, and as the end of a video's play otherwise. The answer is not waited for. */
  private tellEnd(playId: string): void {
    const end = this.end();
    void (end === null ? this.api.endVideoPlay(playId, END_TIMEOUT_MS) : end(playId)).catch(() => {});
  }

  private clearTimers(): void {
    if (this.pauseTimer !== null) clearTimeout(this.pauseTimer);
    if (this.ageTimer !== null) clearTimeout(this.ageTimer);
    if (this.watch !== null) clearInterval(this.watch);
    this.pauseTimer = null;
    this.ageTimer = null;
    this.watch = null;
  }
}
