import { Component, DestroyRef, ElementRef, effect, inject, input, signal, untracked } from '@angular/core';
import { imageObjectUrl, pictureTypeOf } from '../images';
import { LanguageService } from '../services/language.service';
import { SiteKeysService } from '../services/site-keys.service';
import { sitePictureSrc } from '../sites';

/**
 * One picture of a personal site's post (wallet spec 19; masterpod spec
 * 43.5). A business site's picture is a plain picture tag: the browser
 * fetches its address and shows it. A personal site's picture is fetched
 * from the same kind of address, /site-pictures/<post id>/<number>, but
 * what comes is no picture to a browser: the masterpod encrypted it to
 * the site's key, right after the picture check. So this component
 * fetches the bytes itself, has site-keys.service open them with the
 * site's secret, which only the owner's and the followers' wallets hold,
 * and gives a picture tag the opened picture, as an address of the
 * browser's own. The browser keeps the fetched bytes, as it keeps a
 * business site's picture, so a second look fetches nothing; what it
 * keeps is the encrypted bytes. The opened picture is in the page's
 * memory alone, while the picture is on the page.
 *
 * The picture is fetched when its place comes near the screen: within 800
 * pixels of the box that the wallet's pages scroll in. Until it is there
 * its place is kept, by the width and the height that the list of posts
 * names. A picture that did not come has one line of words in its place
 * and is asked for again when `again` changes: the page counts its reads
 * there, so Refresh asks again. A picture that this wallet cannot open,
 * because it does not hold the site's keys or because the bytes are not
 * that picture, has another line; without the site's keys the bytes are
 * not fetched at all.
 */
@Component({
  selector: 'app-locked-picture',
  template: `
    @if (url(); as address) {
      <img [src]="address" [attr.width]="width()" [attr.height]="height()" [alt]="alt()" />
    } @else if (failed(); as why) {
      <p class="missing">{{ why === 'open' ? t().site.pictureCannotOpen : t().site.pictureFailed }}</p>
    } @else {
      <span class="place" [style.aspect-ratio]="width() + ' / ' + height()"></span>
    }
  `,
  styles: `
    :host { display: block; min-width: 0; }
    img { width: 100%; height: auto; max-height: min(720px, 70vh); object-fit: contain; display: block; border-radius: 8px; background: var(--mat-sys-surface-container); }
    .place { display: block; width: 100%; max-height: min(720px, 70vh); border-radius: 8px; background: var(--mat-sys-surface-container); }
    .missing { margin: 0; padding: 12px; border-radius: 8px; font-size: 13px; background: var(--mat-sys-surface-container); color: var(--mat-sys-on-surface-variant); }
  `,
})
export class LockedPictureComponent {
  /** The personal site the post is on: the id of its anoPod. Its keys open the picture. */
  readonly siteId = input.required<string>();
  /** The post, and the picture's number in it, 1 to 4: the two parts of the picture's address. */
  readonly postId = input.required<string>();
  readonly number = input.required<number>();
  /** The picture's width and height in pixels, as the list of posts names them. */
  readonly width = input.required<number>();
  readonly height = input.required<number>();
  /** The words for a reader who does not see the picture. */
  readonly alt = input('');
  /** A number that the page changes when it reads its list again: a picture that is not there is then asked for once more. */
  readonly again = input(0);

  private readonly siteKeys = inject(SiteKeysService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly t = inject(LanguageService).words;

  /** The opened picture as an address of the browser's own, once it is there. */
  protected readonly url = signal<string | null>(null);
  /** Why there is no picture: 'load' when its bytes did not come, 'open' when this wallet could not open them; null while there is a picture or its place. */
  protected readonly failed = signal<'load' | 'open' | null>(null);
  /** The picture's place has come near the screen. */
  private readonly near = signal(false);
  /** What watches the picture's place until it comes near the screen; null until the effect's first run. Once the place is near it is disconnected and not used again. */
  private watcher: IntersectionObserver | null = null;
  /** The loads counted, so an answer for a picture that this component no longer shows is dropped. */
  private loads = 0;
  /** Which picture the address above is of, as its address: when the inputs name another picture, the one that stands is dropped. */
  private shown = '';
  private left = false;

  constructor() {
    // The picture is loaded once its place is near, and again when the picture it stands for or `again` changes: then only when it is not there.
    effect(() => {
      const near = this.near();
      const siteId = this.siteId();
      const postId = this.postId();
      const number = this.number();
      this.again();
      untracked(() => {
        this.watch();
        const wanted = sitePictureSrc(postId, number);
        if (wanted !== this.shown) {
          this.shown = wanted;
          this.loads += 1;
          this.drop();
          this.failed.set(null);
        }
        if (near && this.url() === null) void this.load(siteId, postId, number);
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.left = true;
      this.watcher?.disconnect();
      this.drop();
    });
  }

  /**
   * Begins to watch the picture's place, once: until it comes near the
   * screen. The wallet's pages scroll inside the shell's own box and not
   * in the window, and a margin around the window does not reach through
   * such a box: so the box is named as the root, and the margin goes
   * around it. It is called at the effect's first run and not in the
   * constructor: while the constructor runs, Angular has not put this
   * element into the page yet, and the box could not be found from it.
   */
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

  /** Hands the opened picture's address back to the browser, which then frees the picture's memory. */
  private drop(): void {
    const address = this.url();
    if (address !== null) URL.revokeObjectURL(address);
    this.url.set(null);
  }

  /** Fetches the picture's bytes by their address, opens them with the site's keys, reads the picture's type off its first bytes and hands the picture tag an address for it. Without the site's keys nothing is fetched. Whatever goes wrong shows as one of the two lines of words. */
  private async load(siteId: string, postId: string, number: number): Promise<void> {
    const load = ++this.loads;
    this.failed.set(null);
    let address: string | null = null;
    let why: 'load' | 'open' = 'open';
    try {
      if (this.siteKeys.has(siteId)) {
        why = 'load';
        const res = await fetch(sitePictureSrc(postId, number));
        if (res.ok) {
          const locked = new Uint8Array(await res.arrayBuffer());
          why = 'open';
          const bytes = await this.siteKeys.openPicture(siteId, postId, number, locked);
          const type = bytes === null ? null : pictureTypeOf(bytes);
          if (bytes !== null && type !== null) address = imageObjectUrl(bytes, type);
        }
      }
    } catch {
      address = null;
    }
    if (this.left || load !== this.loads) {
      if (address !== null) URL.revokeObjectURL(address);
      return;
    }
    this.url.set(address);
    this.failed.set(address === null ? why : null);
  }
}
