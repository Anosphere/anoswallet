import { Component, DestroyRef, ElementRef, effect, inject, input, output, signal, untracked } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { ChatVideoLook, ChatVideosService } from '../services/chat-videos.service';
import { LanguageService } from '../services/language.service';
import { RoomItem } from '../services/masterpod-api.service';
import { SessionService } from '../services/session.service';
import { videoLength } from '../video-file';
import { VideoPlayerComponent } from './video-player.component';

/** How the masterpod names a video that the picture check stopped: the rule's name is the first group. */
const STOPPED = /^picture stopped: ([a-z]{2,20})$/;

/** While a video is on its way, and after a question that got no answer, the box asks this often where the video stands. */
const ASK_EVERY_MS = 5_000;

/** How wide a video is drawn in a conversation at the most, in pixels, and how high one that is higher than it is wide. */
const WIDTH_PX = 280;
const HEIGHT_PX = 360;

/**
 * The box of a video message in a conversation, where the message's
 * bubble stands (forclaude/video-in-the-wallet-plan-3.md). A video
 * message is a chat message whose whole text is a video's code
 * (chat-video.ts). The conversation hands this part the chat, the
 * video's id and whether the message is this pod's own.
 *
 * The box asks the masterpod where the video stands when its place
 * comes near the part of the conversation that is on the screen: within
 * 800 pixels of the thread's frame (chat-videos.service's look).
 *
 * While the video is on its way, uploaded and being converted and
 * checked, the box says "A video is on its way." and asks again every
 * ASK_EVERY_MS, for as long as it is on the page. That is how every
 * member's wallet learns that a video is ready or was stopped.
 *
 * A video that is ready shows its still picture with a play button and
 * the video's length, and from the tap on the play button the browser's
 * own player (video-player.component). Nothing of the video itself is
 * fetched before that tap.
 *
 * A video that was not saved says why to its sender: the file was no
 * video, it is too long, the conversion failed, or the picture check
 * stopped it, with a sentence for nudity, for violence and for a hate
 * sign and a general one for any other rule. Everybody else reads "This
 * video is not available.", which also stands for a video that its
 * sender has deleted and for one that this pod is not handed.
 *
 * `changed` is told right before what the box shows changes its size,
 * so that the conversation can keep a reader at the thread's end there.
 */
@Component({
  selector: 'app-chat-video',
  imports: [MatIconModule, VideoPlayerComponent],
  template: `
    @if (shown(); as look) {
      @if (look.state === 'saved') {
        <div class="frame" [style.width]="shownWidth(look.width, look.height)" [style.min-height]="shownHeight(look.width, look.height)">
          <app-video-player [poster]="look.url" [milliseconds]="look.milliseconds" [label]="t().site.videoAlt(length(look.milliseconds))" [start]="start" [ratio]="look.width + ' / ' + look.height" />
        </div>
      } @else if (look.state === 'coming') {
        <p class="line"><mat-icon>movie</mat-icon><span>{{ t().chatRoom.videoComing }}</span></p>
      } @else if (look.state === 'refused' && mine()) {
        <p class="line">{{ why(look.reason) }}</p>
      } @else {
        <p class="line">{{ t().chatRoom.videoGone }}</p>
      }
    } @else {
      <p class="line"><mat-icon>movie</mat-icon><span>{{ t().chatRoom.video }}</span></p>
    }
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .frame { max-width: 100%; }
    .line { display: flex; align-items: center; gap: 8px; margin: 4px 8px; }
    .line mat-icon { flex: none; color: var(--mat-sys-on-surface-variant); }
  `,
})
export class ChatVideoComponent {
  /** The chat that the message stands in. */
  readonly room = input.required<RoomItem>();
  /** The video that the message names: its id, 64 small hex characters. */
  readonly videoId = input.required<string>();
  /** True for a message of this pod's own: its sender is told why a video was not saved. */
  readonly mine = input(false);
  /** Told right before the box changes what it shows. */
  readonly changed = output<void>();

  private readonly videos = inject(ChatVideosService);
  private readonly session = inject(SessionService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly t = inject(LanguageService).words;

  /** What the box shows, as the masterpod last answered; null until the first answer, when the box holds the word "Video". */
  protected readonly shown = signal<Exclude<ChatVideoLook, { state: 'again' }> | null>(null);
  /** The video's place has come near the part of the conversation that is on the screen. */
  private readonly near = signal(false);
  private watcher: IntersectionObserver | null = null;
  /** The questions counted, so an answer for a video that this part no longer shows is dropped. */
  private asks = 0;
  /** Which video the box is of: when the inputs name another one, what stands is dropped. */
  private of = '';
  private timer: ReturnType<typeof setTimeout> | null = null;
  private left = false;

  /** Starts a play of this video at the masterpod, for the player. When no play was started, the video may be gone meanwhile, deleted by its sender or no longer handed to this pod: the masterpod is asked once more where it stands, and the box shows what it says. */
  protected readonly start = async (): Promise<string | null> => {
    const videoId = this.videoId();
    const playId = await this.videos.startPlay(this.room(), videoId);
    if (playId === null && !this.left && videoId === this.of && this.timer === null) void this.ask(videoId);
    return playId;
  };

  constructor() {
    // The masterpod is asked once the box is near the screen, and anew when the box is handed another video.
    effect(() => {
      const near = this.near();
      const videoId = this.videoId();
      untracked(() => {
        this.watch();
        if (videoId !== this.of) {
          this.of = videoId;
          this.forget();
        }
        if (near && this.shown() === null && this.timer === null) void this.ask(videoId);
      });
    });
    // This wallet has had the masterpod delete the video: the box says so at once, whatever became of the message's own delete.
    effect(() => {
      const removed = this.videos.removed().has(this.videoId());
      untracked(() => {
        const held = this.shown();
        if (removed && held !== null && held.state !== 'gone') this.show({ state: 'gone' });
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.left = true;
      this.watcher?.disconnect();
      this.forget();
    });
  }

  /** The video's length as it stands on the still picture: 3:00. */
  protected length(milliseconds: number): string {
    return videoLength(milliseconds);
  }

  /** How wide the video is drawn: WIDTH_PX, and for a video that is higher than it is wide no wider than keeps it inside HEIGHT_PX; never wider than 62 percent of the screen, which is what a bubble has on a narrow phone. */
  protected shownWidth(width: number, height: number): string {
    const px = height > width ? Math.min(WIDTH_PX, Math.round((HEIGHT_PX * width) / height)) : WIDTH_PX;
    return `min(${px}px, 62vw)`;
  }

  /** How high the still picture is drawn at that width. The frame has this height from the start, before the browser has loaded the picture, so that a conversation which scrolls to its end right after the box has changed scrolls to the real end. */
  protected shownHeight(width: number, height: number): string {
    return width > 0 && height > 0 ? `calc(${this.shownWidth(width, height)} * ${height} / ${width})` : 'auto';
  }

  /** Why a video was not sent, for its sender. */
  protected why(reason: string | null): string {
    const words = this.t().chatRoom;
    if (reason === 'not a video') return words.videoNotAVideo;
    if (reason === 'too long') return words.videoRefusedTooLong(Math.floor((this.session.chatVideo()?.maxSeconds ?? 0) / 60));
    const stopped = STOPPED.exec(reason ?? '');
    if (stopped === null) return words.videoRefusedFailed;
    if (stopped[1] === 'sexual') return words.videoStoppedSexual;
    if (stopped[1] === 'violence') return words.videoStoppedViolence;
    if (stopped[1] === 'hate') return words.videoStoppedHate;
    return words.videoStopped;
  }

  /** Begins to watch the box's place, once, until it comes near the screen: a conversation scrolls inside its own frame, the thread, which is named as the root, so that the 800 pixels are counted from the thread's edges. */
  private watch(): void {
    if (this.watcher !== null || this.near()) return;
    const watcher = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          this.near.set(true);
          watcher.disconnect();
        }
      },
      { root: this.host.nativeElement.closest('.thread'), rootMargin: '800px' },
    );
    this.watcher = watcher;
    watcher.observe(this.host.nativeElement);
  }

  /** Lets go of what the box held: the question that waits, and the still picture's address, which the browser then frees. */
  private forget(): void {
    this.asks += 1;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    const held = this.shown();
    if (held !== null && held.state === 'saved' && held.url !== null) URL.revokeObjectURL(held.url);
    if (!this.left && held !== null) this.shown.set(null);
  }

  /** Shows another thing than the box showed: the conversation is told first, and the address of a still picture that was shown is handed back to the browser. */
  private show(look: Exclude<ChatVideoLook, { state: 'again' }>): void {
    const held = this.shown();
    if (held !== null && held.state === 'saved' && held.url !== null) URL.revokeObjectURL(held.url);
    this.changed.emit();
    this.shown.set(look);
  }

  /** Asks where the video stands and shows the answer. A video that is on its way, and a question that got no answer, is asked about again ASK_EVERY_MS later. */
  private async ask(videoId: string): Promise<void> {
    const ask = ++this.asks;
    const look = await this.videos.look(untracked(() => this.room()), videoId);
    if (this.left || ask !== this.asks) {
      if (look.state === 'saved' && look.url !== null) URL.revokeObjectURL(look.url);
      return;
    }
    if (look.state !== 'again' && look.state !== this.shown()?.state) {
      this.show(look);
    } else if (look.state === 'saved' && look.url !== null) {
      URL.revokeObjectURL(look.url);
    }
    if (look.state === 'coming' || look.state === 'again') {
      this.timer = setTimeout(() => {
        this.timer = null;
        if (!this.left && ask === this.asks) void this.ask(videoId);
      }, ASK_EVERY_MS);
    }
  }
}
