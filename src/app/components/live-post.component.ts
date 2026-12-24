import { Location } from '@angular/common';
import { Component, DestroyRef, ElementRef, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { COMMENT_MAX_CHARS, LIVE_PLACE_IN_SIGHT, LIVE_STREAMER_COMMENTS, LIVE_WHOLE_TAP_MS } from '../constants';
import { refusalOf } from '../sites';
import { stickerNamed } from '../stickers';
import { AnoToolOpeningService } from '../services/anotool-opening.service';
import { LanguageService } from '../services/language.service';
import { LiveStatusService } from '../services/live-status.service';
import { LiveViewer, LiveWatchService } from '../services/live-watch.service';
import { LiveComment, liveMinutes, nameOf } from '../services/live.service';
import { ApiResponse, reasonOf } from '../services/log.service';
import { LiveStreamItem, MasterpodApiService } from '../services/masterpod-api.service';
import { SiteKeysService } from '../services/site-keys.service';
import { keyboardUp, seenBox } from '../visual-viewport';
import { AvatarComponent } from './avatar.component';

/** The shape of the place of a live picture until the picture has come: as wide as high pictures of a camera that lies on its side. */
const FIRST_SHAPE = '16 / 9';

/**
 * What a post of a live stream has beside its text (the plan is
 * forclaude/live-streams-plan-1.md). It stands in the post on a
 * business's site, on a personal site and in the anoBox, and is the same
 * in all three.
 *
 * While the live stream runs the post says "Live now", and under it is
 * the place of the live picture. Until the picture starts, the place
 * shows the site's own picture. Once at least half of the place has been
 * in sight for a second, in a wallet that is on the phone's screen, the
 * wallet asks the masterpod for a place and connects to the media server
 * (live-watch.service), and the picture starts by itself, without sound.
 * On the picture are the number of viewers, a loudspeaker, and the
 * button for the whole screen. A tap on the picture turns the sound on,
 * a second tap turns it off. The whole-screen view is this same place
 * drawn over the whole screen, with the site's name, the word "LIVE" and
 * a button that goes back to the post; it turns the sound on, and it
 * closes by itself when the live stream ends. It is a step of its own in
 * the browser's history: the page's address names the live stream while
 * the view is open (?live=<its id>), so the phone's own step back closes
 * the view and leaves the member at the post.
 *
 * In the whole-screen view the newest LIVE_STREAMER_COMMENTS comments
 * under the post stand in its lower part, each with its writer's name,
 * as on the streamer's screen, and under them a box in which the member
 * writes a comment (the plan is
 * forclaude/call-and-live-additions-plan-1.md). They are the post's own
 * comments: read with /list-site-comments when the view opens and each
 * time the status request says that the comments have changed, and sent
 * with /create-site-comment, on a personal site as ciphertext under the
 * site's text key, as the box under the post sends one. A tap on the
 * comments or on the box turns no sound on or off. While the view is
 * open it ends where a phone's keyboard begins, so the box stands above
 * the keyboard.
 *
 * The member counts as a viewer while any part of the post is in sight:
 * the wallet leaves the live stream when the whole post is out of sight,
 * when the page is left, and when the wallet is no longer on the phone's
 * screen. While only the comments under the picture are in sight, the
 * media server sends no picture, and the sound goes on.
 *
 * In the place of the picture stands the site's own picture, with a
 * sentence under it where one is due: while the streamer's connection is
 * lost, while the live stream is full, and while it cannot be shown. A
 * streamer who has switched the camera off is the site's picture with no
 * sentence. A play button stands on it after five minutes without a
 * touch on a picture whose sound is off, on a phone that lets no picture
 * start by itself, and when this member watches in another window.
 *
 * The number of viewers is the media server's while this wallet is
 * connected, and the masterpod's otherwise; the end, with the number of
 * members who watched, comes by the status request that the shell sends
 * every five seconds (live-status.service), so the post changes to "Was
 * live" by itself. The site's own pod has no live picture here: its post
 * says how many are watching and leads back to the streamer's page.
 */
@Component({
  selector: 'app-live-post',
  imports: [RouterLink, FormsModule, MatButtonModule, MatIconModule, AvatarComponent],
  template: `
    @if (!over()) {
      <p class="state on"><span class="dot" aria-hidden="true"></span>{{ t().live.liveNow }}</p>
      @if (own()) {
        <div class="mine">
          <span class="muted">{{ t().live.watching(watching()) }}</span>
          <a mat-stroked-button [routerLink]="liveLink()">{{ t().live.backToLive }}</a>
        </div>
      } @else {
        @if (whole()) {
          <div class="held" [style.aspect-ratio]="shape()"></div>
        }
        <div #place class="place" [class.whole]="whole()" [class.talks]="whole() && postId() !== null" [class.typing]="typing()" [style.aspect-ratio]="whole() ? null : shape()" [style.top.px]="box()?.top" [style.height.px]="box()?.height" [style.bottom]="box() ? 'auto' : null" role="button" tabindex="0" [attr.aria-label]="tapLabel()" (click)="tap()" (keydown.enter)="tap()">
          <video #screen playsinline [muted]="true" [class.away]="view() !== 'playing'" [class.shot]="shot()" (loadedmetadata)="sized()" (resize)="sized()"></video>
          @if (view() !== 'playing') {
            <span class="face"><app-avatar [anopodId]="siteId()" [username]="username()" [size]="96" /></span>
          }
          @if (view() === 'paused') {
            <span class="play"><mat-icon>play_arrow</mat-icon></span>
          }
          @if (whole()) {
            <span class="top">
              <button mat-icon-button type="button" class="light" (click)="toggleWhole($event)" [attr.aria-label]="t().live.backToPost"><mat-icon>arrow_back</mat-icon></button>
              <span class="badge">{{ t().live.live }}</span>
              <span class="name">{{ siteName() }}</span>
            </span>
            @if (sentence(); as text) {
              <span class="words over">{{ text }}</span>
            }
            @if (postId() !== null) {
              <div class="talk" (click)="$event.stopPropagation()" (keydown.enter)="$event.stopPropagation()">
                <div class="said">
                  @for (comment of comments(); track comment.commentId) {
                    <p class="comment"><span class="two"><span class="who">{{ comment.name }}</span> {{ comment.sticker ? t().chatRoom.sticker : (comment.text ?? t().site.commentCannotRead) }}</span></p>
                  }
                </div>
                @if (commentLine(); as line) {
                  <p class="line" role="status">{{ line }}</p>
                }
                <form class="write" (submit)="sendComment($event)">
                  <input type="text" name="comment" [placeholder]="t().site.commentLabel" [attr.aria-label]="t().site.commentLabel" [maxlength]="commentMax" [ngModel]="commentText()" (ngModelChange)="commentText.set($event)" autocomplete="off" enterkeyhint="send" />
                  <button mat-icon-button type="submit" class="light" [disabled]="commentBusy() || !commentText().trim()" [attr.aria-label]="t().common.send"><mat-icon>send</mat-icon></button>
                </form>
              </div>
            }
          }
          <span class="foot">
            <span class="pill">{{ t().live.watching(watching()) }}</span>
            @if (connected()) {
              <span class="pill tools">
                <mat-icon>{{ sound() ? 'volume_up' : 'volume_off' }}</mat-icon>
                @if (!whole()) {
                  <button mat-icon-button type="button" class="light" (click)="toggleWhole($event)" [attr.aria-label]="t().live.wholeScreen"><mat-icon>fullscreen</mat-icon></button>
                }
              </span>
            }
          </span>
        </div>
        @if (!whole()) {
          @if (sentence(); as text) {
            <p class="muted words">{{ text }}</p>
          }
        }
      }
    } @else if (minutes(); as lasted) {
      <p class="state">{{ t().live.wasLive(lasted) }}@if (watched() !== null) { {{ t().live.watched(watched()!) }} }</p>
    } @else {
      <p class="state">{{ t().live.thisEnded }}</p>
    }
  `,
  styles: `
    :host { display: block; margin: 4px 0 8px; }
    .state { margin: 0 0 6px; font-size: 13px; color: var(--mat-sys-on-surface-variant); }
    .state.on { display: flex; align-items: center; gap: 6px; font-weight: 700; color: var(--mat-sys-error); }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
    .mine { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .words { margin: 6px 0 0; font-size: 13px; }
    .place { position: relative; width: 100%; max-height: min(720px, 70vh); overflow: hidden; border-radius: 8px; background: #111318; color: #fff; cursor: pointer; }
    .place video { width: 100%; height: 100%; object-fit: contain; display: block; }
    /* While the whole-screen view is open, the place's room in the post is held: the post keeps its height and stays where it is on the page. A post that grew shorter could leave the screen, and the wallet leaves a live stream whose post is out of sight. */
    .held { width: 100%; max-height: min(720px, 70vh); }
    .place video.away { visibility: hidden; }
    .face, .play { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; }
    .play mat-icon { font-size: 56px; width: 56px; height: 56px; border-radius: 50%; background: rgba(0, 0, 0, 0.6); }
    .foot { position: absolute; left: 8px; right: 8px; bottom: 8px; display: flex; align-items: center; justify-content: space-between; gap: 8px; pointer-events: none; }
    .pill { display: inline-flex; align-items: center; gap: 2px; min-height: 28px; padding: 0 10px; border-radius: 14px; background: rgba(0, 0, 0, 0.6); font-size: 13px; }
    .tools { padding-right: 0; }
    .tools mat-icon { font-size: 20px; width: 20px; height: 20px; }
    .tools button { pointer-events: auto; }
    .light { color: #fff; }
    /* The whole-screen view: the same place over the whole screen, as the screen of a video call is drawn. */
    .place.whole { position: fixed; inset: 0; z-index: 5; max-height: none; border-radius: 0; cursor: default; }
    /* A shared screen in the whole-screen view: the element is as large as the picture is drawn, and not as high as the phone's screen. The media server hands a phone the size that fits the element, so an upright phone, which draws a wide shared screen small, is handed the smaller size. */
    .place.whole video.shot { position: absolute; left: 0; top: 50%; transform: translateY(-50%); height: auto; max-height: 100%; }
    .place.whole .foot { left: calc(env(safe-area-inset-left) + 12px); right: calc(env(safe-area-inset-right) + 12px); bottom: calc(env(safe-area-inset-bottom) + 16px); }
    .top { position: absolute; top: calc(env(safe-area-inset-top) + 8px); left: calc(env(safe-area-inset-left) + 4px); right: calc(env(safe-area-inset-right) + 12px); display: flex; align-items: center; gap: 8px; text-shadow: 0 1px 3px #000; }
    .badge { flex: none; padding: 1px 8px; border-radius: 4px; background: #d93025; font-size: 12px; font-weight: 700; text-shadow: none; }
    .name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .words.over { position: absolute; left: 24px; right: 24px; bottom: 96px; margin: 0; text-align: center; font-size: 15px; text-shadow: 0 1px 3px #000; }
    /* The whole-screen view with the comments: the number of viewers and the loudspeaker move up under the site's name, and the comments with their box take the lower edge. */
    .place.whole.talks .foot { bottom: auto; top: calc(env(safe-area-inset-top) + 56px); }
    .place.whole.talks .words.over { bottom: 200px; }
    .talk { position: absolute; left: calc(env(safe-area-inset-left) + 12px); right: calc(env(safe-area-inset-right) + 12px); bottom: calc(env(safe-area-inset-bottom) + 12px); display: flex; flex-direction: column; gap: 6px; cursor: default; }
    .said { display: flex; flex-direction: column-reverse; gap: 4px; }
    .comment { margin: 0; align-self: flex-start; max-width: 100%; box-sizing: border-box; padding: 6px 10px; border-radius: 12px; background: rgba(0, 0, 0, 0.55); font-size: 14px; line-height: 1.3; overflow-wrap: anywhere; }
    /* A comment takes two lines at the most; a longer one ends in three dots. */
    .two { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .who { font-weight: 700; }
    /* While a phone's keyboard is up the view is short: the newest comment alone is shown, so that the live picture stays in sight. */
    .place.whole.typing .comment:not(:first-child) { display: none; }
    .line { margin: 0; padding: 4px 10px; border-radius: 12px; background: rgba(0, 0, 0, 0.7); font-size: 13px; color: #ffb4ab; }
    .write { display: flex; align-items: center; gap: 4px; }
    /* 16 pixels: an iPhone makes the whole page larger at a tap on a box whose letters are smaller. */
    .write input { flex: 1; min-width: 0; height: 40px; padding: 0 14px; border: 1px solid rgba(255, 255, 255, 0.45); border-radius: 20px; background: rgba(0, 0, 0, 0.55); color: #fff; font: inherit; font-size: 16px; outline: none; }
    .write input:focus { border-color: #fff; }
    .write input::placeholder { color: rgba(255, 255, 255, 0.75); }
  `,
})
export class LivePostComponent {
  /** The post's live stream, as the list of posts brought it. */
  readonly live = input.required<LiveStreamItem>();
  /** The site: its pod's id, its name and its username. */
  readonly siteId = input.required<string>();
  readonly siteName = input('');
  readonly username = input('');
  /** True on a personal site, whose live stream is encrypted with a key of the site. */
  readonly personal = input(false);
  /** True when the site is this pod's own. */
  readonly own = input(false);
  /** The post that the live stream is, by its id: the whole-screen view reads and writes the comments under it. Null when the page does not name it: the view then has no comments and no box. */
  readonly postId = input<string | null>(null);

  private readonly api = inject(MasterpodApiService);
  private readonly siteKeys = inject(SiteKeysService);
  private readonly status = inject(LiveStatusService);
  private readonly watch = inject(LiveWatchService);
  private readonly opening = inject(AnoToolOpeningService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly t = inject(LanguageService).words;

  private readonly place = viewChild<ElementRef<HTMLElement>>('place');
  private readonly screen = viewChild<ElementRef<HTMLVideoElement>>('screen');

  /** This place's connection to the live stream; null for the site's own pod and for a live stream that had ended when the list came. */
  private readonly viewer = signal<LiveViewer | null>(null);
  /** What the status request said last of this live stream, kept once it has ended: when, and how many watched; `endedAt` is null for one that the masterpod no longer hands out. Null while it runs. */
  private readonly ended = signal<{ endedAt: string | null; watched: number | null } | null>(null);
  /** The whole-screen view is open. */
  protected readonly whole = signal(false);
  /** The live stream that the page's address names as the one in the whole-screen view, or null. */
  private readonly named = toSignal(this.route.queryParamMap.pipe(map((params) => params.get('live'))), { initialValue: null });
  /** This place has put the whole-screen view's step into the browser's history, by a tap on its button, and has not taken it back. */
  private stepped = false;
  /** When the whole-screen view opened last. */
  private wholeAt = 0;
  /** The shape of the place: the picture's own once it has come. */
  protected readonly shape = signal(FIRST_SHAPE);

  /** What of the page a phone shows, while the whole-screen view is open: the view then ends where the keyboard begins, so the box for a comment stands above the keyboard. Null otherwise. */
  private readonly seen = seenBox(inject(DestroyRef));
  protected readonly box = computed(() => (this.whole() ? this.seen() : null));
  /** A phone's keyboard is up while the whole-screen view is open. */
  protected readonly typing = computed(() => keyboardUp(this.box()));
  /** The newest comments under the post, as the whole-screen view draws them: the newest first, LIVE_STREAMER_COMMENTS at the most, the ones that answer none. */
  protected readonly comments = signal<LiveComment[]>([]);
  protected readonly commentText = signal('');
  protected readonly commentBusy = signal(false);
  /** What the view says above its box after a comment that was not sent, or null. */
  protected readonly commentLine = signal<string | null>(null);
  protected readonly commentMax = COMMENT_MAX_CHARS;
  /** Where the comments stood when the view last read them: how many, and the newest one's running number. */
  private commentsAt: string | null = null;
  private commentReads = 0;

  private readonly liveStreamId = computed(() => this.live().liveStreamId);
  /** The list of posts brought the live stream with its end. */
  private readonly endedInList = computed(() => this.live().endedAt !== null);
  private readonly news = computed(() => this.status.news().get(this.liveStreamId()));
  protected readonly view = computed(() => this.viewer()?.view() ?? 'idle');
  protected readonly sound = computed(() => this.viewer()?.sound() ?? false);
  /** The live picture is the streamer's shared screen. */
  protected readonly shot = computed(() => this.viewer()?.shot() ?? false);
  /** True while this wallet is connected to the live stream. */
  protected readonly connected = computed(() => this.viewer()?.count() !== null && this.viewer() !== null);
  /** The live stream is over: the list said so, the status request said so, or the media server closed it. */
  protected readonly over = computed(() => this.live().endedAt !== null || this.ended() !== null || this.view() === 'over');
  /** For how many minutes it was live, once its end is known; null for one whose end the masterpod has not said yet, or no longer says. */
  protected readonly minutes = computed(() => {
    const endedAt = this.live().endedAt ?? this.ended()?.endedAt ?? null;
    return endedAt === null ? null : liveMinutes(this.live().startedAt, endedAt);
  });
  protected readonly watched = computed(() => this.live().watched ?? this.ended()?.watched ?? null);
  /** How many are watching: the media server's number while this wallet is connected, and otherwise the number that the masterpod last counted. */
  protected readonly watching = computed(() => this.viewer()?.count() ?? this.news()?.watching ?? this.live().watching);
  /** The sentence under the site's picture, or null. */
  protected readonly sentence = computed(() => {
    const words = this.t().live;
    switch (this.view()) {
      case 'away':
        return words.waitingForStreamer;
      case 'full':
        return words.full;
      case 'unavailable':
      case 'cannot':
        return words.cannotShow;
      default:
        return null;
    }
  });
  /** What a tap on the place does, in words. */
  protected readonly tapLabel = computed(() => (this.view() === 'paused' ? this.t().live.play : this.sound() ? this.t().live.soundOff : this.t().live.soundOn));
  /** The streamer's page of this site. */
  protected readonly liveLink = computed(() => (this.personal() ? ['/sites', 'personal', this.siteId(), 'live'] : ['/sites', this.siteId(), 'live']));

  constructor() {
    // While the live stream runs, the status request names it; and a viewer's place has its connection. A new read of the page's list brings the same live stream again and changes nothing here.
    effect((onCleanup) => {
      const target = { liveStreamId: this.liveStreamId(), siteId: this.siteId(), personal: this.personal() };
      const own = this.own();
      if (this.endedInList()) return;
      const off = untracked(() => this.status.show(target.liveStreamId));
      const viewer = own ? null : untracked(() => this.watch.viewer(target));
      untracked(() => this.viewer.set(viewer));
      onCleanup(() => {
        off();
        viewer?.close();
        untracked(() => this.viewer.set(null));
      });
    });
    // What the status request says: the end, and that the live stream is no longer full.
    effect(() => {
      const news = this.news();
      untracked(() => {
        if (news === undefined) return;
        if (news === null) this.ended.set({ endedAt: null, watched: null });
        else if (news.endedAt !== null) this.ended.set({ endedAt: news.endedAt, watched: news.watched });
        else if (!news.full) this.viewer()?.notFull();
      });
    });
    // The live stream is over: the place leaves it, and the whole-screen view closes by itself, by a step back in the browser's history.
    effect(() => {
      const over = this.over();
      const left = this.view() === 'idle' || this.view() === 'paused';
      untracked(() => {
        if (over) this.viewer()?.over();
        if ((over || left) && this.whole()) this.stepBack();
      });
    });
    // The whole-screen view follows the page's address: open while the address names this live stream, after a tap on this place's button, and closed when it no longer does, as after the phone's own step back. An address that names it with no such tap, as after a step forward, has the name taken off again.
    effect(() => {
      const named = this.named() === this.liveStreamId();
      untracked(() => {
        // A live stream that ended between the tap and this moment opens no view: its step is taken back.
        if (named && this.stepped && this.over()) this.stepBack();
        else if (named && this.stepped) this.setWhole(true);
        else if (named) void this.router.navigate([], { relativeTo: this.route, queryParams: { live: null }, queryParamsHandling: 'merge', replaceUrl: true });
        else {
          this.stepped = false;
          if (this.whole()) this.setWhole(false);
        }
      });
    });
    // The picture's element goes to the viewer.
    effect(() => {
      this.viewer()?.setScreen(this.screen()?.nativeElement ?? null);
    });
    // The whole-screen view is open: the newest comments are read when it opens, and again each time the status request says that the comments under the post have changed. When it closes, they are let go.
    effect(() => {
      const open = this.whole() && this.postId() !== null;
      const news = this.news();
      untracked(() => {
        if (!open) {
          this.commentsAt = null;
          this.commentReads += 1;
          this.comments.set([]);
          this.commentLine.set(null);
          return;
        }
        const at = news ? `${news.comments}/${news.newestComment}` : 'not said';
        if (at === this.commentsAt) return;
        this.commentsAt = at;
        void this.readComments();
      });
    });
    // What is in sight: the place of the picture, at least half of it, and any part of the post that it stands in.
    effect((onCleanup) => {
      const viewer = this.viewer();
      const place = this.place()?.nativeElement;
      if (!viewer || !place) return;
      const post = this.host.closest('article') ?? this.host;
      const places = new IntersectionObserver((entries) => viewer.seen({ place: entries.at(-1)!.intersectionRatio >= LIVE_PLACE_IN_SIGHT }), { threshold: [0, LIVE_PLACE_IN_SIGHT, 1] });
      const posts = new IntersectionObserver((entries) => viewer.seen({ post: entries.at(-1)!.isIntersecting }));
      places.observe(place);
      posts.observe(post);
      onCleanup(() => {
        places.disconnect();
        posts.disconnect();
      });
    });
    const front = (): void => this.viewer()?.seen({ onScreen: document.visibilityState === 'visible' });
    document.addEventListener('visibilitychange', front);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('visibilitychange', front);
      if (this.whole()) this.opening.whole.set(false);
    });
  }

  /** The picture has told its width and height: the place takes its shape. */
  protected sized(): void {
    const screen = this.screen()?.nativeElement;
    if (screen && screen.videoWidth > 0 && screen.videoHeight > 0) this.shape.set(`${screen.videoWidth} / ${screen.videoHeight}`);
  }

  /** A tap on the place: it starts a picture that waits behind a play button, and otherwise turns the sound on or off. Right after the whole-screen view has opened it counts for nothing: the second of two quick taps on the button for the whole screen lands here. */
  protected tap(): void {
    if (this.whole() && Date.now() - this.wholeAt < LIVE_WHOLE_TAP_MS) return;
    this.viewer()?.tap();
  }

  /** The button for the whole screen, and the one that goes back to the post. Opening the whole-screen view turns the sound on, in the same tap, and puts a step into the browser's history, whose address names the live stream; the button that goes back takes that step back. */
  protected toggleWhole(event: Event): void {
    event.stopPropagation();
    if (this.whole()) {
      this.stepBack();
      return;
    }
    this.viewer()?.setSound(true, true);
    this.stepped = true;
    void this.router.navigate([], { relativeTo: this.route, queryParams: { live: this.liveStreamId() }, queryParamsHandling: 'merge' });
  }

  /** The newest comments under the post, read quietly: the ones that answer none, with their texts opened on a personal site. An answer that a later read overtook, or that comes after the view has closed, is dropped. */
  private async readComments(): Promise<void> {
    const postId = this.postId();
    if (postId === null) return;
    const read = (this.commentReads += 1);
    try {
      const res = await this.api.listSiteComments(postId, { limit: LIVE_STREAMER_COMMENTS }, true);
      if (!res.ok) return;
      const shown: LiveComment[] = [];
      for (const comment of res.body.comments.filter((one) => one.replyTo === null).slice(0, LIVE_STREAMER_COMMENTS)) {
        const text = comment.sealed !== undefined ? await this.siteKeys.openText(this.siteId(), comment.sealed) : (comment.body ?? null);
        shown.push({ commentId: comment.commentId, name: nameOf(comment.from), text, sticker: text !== null && stickerNamed(text) !== null });
      }
      if (read === this.commentReads) this.comments.set(shown);
    } catch {
      // The comments stay as they are until the status request says again that they have changed.
    }
  }

  /**
   * Send, in the whole-screen view: the box's text is sent as a comment
   * under the post, in the clear for a business's site and for a personal
   * site as ciphertext under the site's text key, which this wallet
   * makes. A good answer empties the box, when it still holds what was
   * sent, and reads the newest comments again, so the new one stands
   * among them at once. A refusal leaves the text in the box and says
   * why in one line, in the words of the box under the post.
   */
  protected async sendComment(event: Event): Promise<void> {
    event.preventDefault();
    const postId = this.postId();
    const text = this.commentText().trim();
    if (postId === null || text === '' || this.commentBusy()) return;
    this.commentBusy.set(true);
    this.commentLine.set(null);
    try {
      const res = this.personal() ? await this.api.createSiteComment(postId, { sealed: await this.siteKeys.seal(this.siteId(), text) }) : await this.api.createSiteComment(postId, { body: text });
      if (!res.ok) {
        this.commentLine.set(this.refusalWords(res));
        return;
      }
      if (this.commentText().trim() === text) this.commentText.set('');
      await this.readComments();
    } catch (err) {
      this.commentLine.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.commentBusy.set(false);
    }
  }

  /** What a refusal of a comment reads as: the sentences of the box under the post for the ones a person can meet, and the masterpod's own words for every other. */
  private refusalWords(res: ApiResponse<unknown>): string {
    const words = this.t().site;
    const refusal = refusalOf(res);
    if (refusal === 'not a follower') return words.commentNotFollower;
    if (refusal === 'post not found') return words.commentPostGone;
    if (refusal === 'too many comments today') return words.commentTooMany;
    if (refusal === 'license not paid') return words.licenseNotPaid;
    if (res.status === 0 || res.status === 502 || res.status === 503 || res.status === 504) return words.commentNotSeen;
    return reasonOf(res);
  }

  private setWhole(open: boolean): void {
    if (open) this.wholeAt = Date.now();
    this.whole.set(open);
    this.opening.whole.set(open);
  }

  /** One step back in the browser's history, which closes the whole-screen view: taken only while this place's own step is there, and once. A second call, as from two quick taps on the arrow or from this place's own effect running again, would take the member a page further back. */
  private stepBack(): void {
    if (!this.stepped) return;
    this.stepped = false;
    this.location.back();
  }
}
