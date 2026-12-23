import { Component, DestroyRef, ElementRef, effect, inject, input, signal, untracked } from '@angular/core';
import { LanguageService } from '../services/language.service';
import { PostVideo } from '../services/masterpod-api.service';
import { SiteVideosService } from '../services/site-videos.service';
import { videoLength } from '../video-file';
import { VideoPlayerComponent } from './video-player.component';

/**
 * The video of a site's post, where the post's pictures would stand: its
 * still picture with a play button and the video's length, and, from
 * the tap on the play button, the browser's own player
 * (video-player.component). The site's own page, a personal site's page
 * and the anoBox show a post that has a video with it.
 *
 * A list of posts hands this part the video's id, its length and its
 * picture's width and height, so its place is kept before anything of
 * it has come. The still picture is fetched when that place comes near
 * the screen: within 800 pixels of the box that the wallet's pages
 * scroll in, as a personal site's picture is (locked-picture.component).
 * It comes by a signed request, /get-video, which the masterpod answers
 * only to a member who is handed the post; a personal site's still
 * picture is opened here with the site's keys (site-videos.service). The
 * opened picture is in the page's memory alone, while the post is on
 * the page. Nothing of the video itself is fetched before the tap on the
 * play button.
 *
 * A still picture that did not come leaves its place grey, with the
 * play button on it: the video can be played all the same. It is asked
 * for again when `again` changes: the page counts its reads there, so
 * Refresh asks again. A video of a personal site whose keys this wallet
 * does not hold has one line of words in its place, and nothing is
 * fetched for it.
 */
@Component({
  selector: 'app-post-video',
  imports: [VideoPlayerComponent],
  template: `
    @if (cannotOpen()) {
      <p class="missing">{{ t().site.videoCannotOpen }}</p>
    } @else {
      <div class="frame" [style.max-width.px]="shownWidth()">
        <app-video-player [poster]="url()" [milliseconds]="video().milliseconds" [label]="t().site.videoAlt(length())" [start]="start" [ratio]="video().width + ' / ' + video().height" />
      </div>
    }
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .frame { margin: 0 auto; }
    .missing { margin: 0; padding: 12px; border-radius: 8px; font-size: 13px; background: var(--mat-sys-surface-container); color: var(--mat-sys-on-surface-variant); }
  `,
})
export class PostVideoComponent {
  /** The video, as the list of posts names it: its id, its length, and its picture's width and height. */
  readonly video = input.required<PostVideo>();
  /** The site the post is on: the id of its anoPod. */
  readonly siteId = input.required<string>();
  /** True for a post of a personal site: its video is encrypted, and the site's keys open it. */
  readonly personal = input(false);
  /** A number that the page changes when it reads its list again: a still picture that is not there is then asked for once more. */
  readonly again = input(0);

  private readonly videos = inject(SiteVideosService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly t = inject(LanguageService).words;

  /** The still picture as an address of the browser's own, once it is there. */
  protected readonly url = signal<string | null>(null);
  /** This wallet cannot open the video: it does not hold the keys of the personal site. */
  protected readonly cannotOpen = signal(false);
  /** The video's place has come near the screen. */
  private readonly near = signal(false);
  /** What watches the video's place until it comes near the screen; null until the effect's first run. */
  private watcher: IntersectionObserver | null = null;
  /** The loads counted, so an answer for a video that this part no longer shows is dropped. */
  private loads = 0;
  /** Which video the address above is of: when the inputs name another one, the picture that stands is dropped. */
  private shown = '';
  private left = false;

  /** Starts a play of this video at the masterpod, for the player. */
  protected readonly start = (): Promise<string | null> => this.videos.startPlay(this.siteId(), this.video().videoId, this.personal());

  constructor() {
    // The still picture is loaded once its place is near, and again when the video it stands for or `again` changes: then only when it is not there.
    effect(() => {
      const near = this.near();
      const siteId = this.siteId();
      const videoId = this.video().videoId;
      const personal = this.personal();
      this.again();
      untracked(() => {
        this.watch();
        if (videoId !== this.shown) {
          this.shown = videoId;
          this.loads += 1;
          this.drop();
          this.cannotOpen.set(false);
        }
        if (near && this.url() === null && !this.cannotOpen()) void this.load(siteId, videoId, personal);
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.left = true;
      this.watcher?.disconnect();
      this.drop();
    });
  }

  /** The video's length as it stands on the still picture: 3:00. */
  protected length(): string {
    return videoLength(this.video().milliseconds);
  }

  /** How wide the video is drawn at the most: as wide as its place, and for a video that is higher than it is wide no wider than keeps it inside 720 pixels of height. */
  protected shownWidth(): number | null {
    const { width, height } = this.video();
    return height > width ? Math.round((720 * width) / height) : null;
  }

  /** Begins to watch the video's place, once, until it comes near the screen: the wallet's pages scroll inside the shell's own box, which is named as the root (locked-picture.component says why). */
  private watch(): void {
    if (this.watcher !== null || this.near()) return;
    const watcher = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          this.near.set(true);
          watcher.disconnect();
        }
      },
      { root: this.host.nativeElement.closest('mat-sidenav-content'), rootMargin: '800px' },
    );
    this.watcher = watcher;
    watcher.observe(this.host.nativeElement);
  }

  /** Hands the still picture's address back to the browser, which then frees the picture's memory. */
  private drop(): void {
    const address = this.url();
    if (address !== null) URL.revokeObjectURL(address);
    this.url.set(null);
  }

  /** Asks for the still picture and shows it. One that did not come leaves the place grey; a video that this wallet cannot open gets its line of words. */
  private async load(siteId: string, videoId: string, personal: boolean): Promise<void> {
    const load = ++this.loads;
    const got = await this.videos.still(siteId, videoId, personal);
    if (this.left || load !== this.loads) {
      if ('url' in got) URL.revokeObjectURL(got.url);
      return;
    }
    if ('url' in got) this.url.set(got.url);
    else if (got.why === 'open') this.cannotOpen.set(true);
  }
}
