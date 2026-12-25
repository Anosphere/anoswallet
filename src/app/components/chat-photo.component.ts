import { Component, DestroyRef, ElementRef, effect, inject, input, output, signal, untracked } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { CHAT_PHOTO_AGAIN_MS, CHAT_PHOTO_NEAR_PX } from '../constants';
import { ChatPhotosService } from '../services/chat-photos.service';
import { LanguageService } from '../services/language.service';
import { RoomItem } from '../services/masterpod-api.service';

/**
 * The box of a photo message in a conversation, where the message's
 * bubble stands (forclaude/chat-photos-plan-1.md). A photo message is a
 * chat message whose whole text is "[photo]" (chat-photo.ts). The
 * conversation hands this part the chat and the message's id; for a
 * photo that this wallet is still sending it hands over the address of
 * the wallet's own JPEG instead (`sending`), and nothing is asked.
 *
 * Every box has the same height, from the moment it is drawn, whether
 * its photo is there or not, so that nothing in the conversation moves
 * when a photo arrives. Its width follows the photo's shape once the
 * photo is there, between a least and a most width; a photo that is
 * much wider than it is high is cut at its sides here, and the box that
 * a tap opens shows it whole.
 *
 * The box asks for its photo when its place comes within
 * CHAT_PHOTO_NEAR_PX pixels of the part of the conversation that is on
 * the screen (chat-photos.service's look, which fetches one photo at a
 * time and one that is on the screen first), and shows the word "Photo"
 * until the photo is there. The reader taps nothing for it. When no
 * answer came, it asks again CHAT_PHOTO_AGAIN_MS later, for as long as
 * its place is near the screen. When its place is further away than
 * that again, it lets the picture go and shows the word "Photo" in its
 * place, with its width unchanged, so that a long conversation of
 * photos draws only the ones near the screen.
 *
 * The box is a button, so that it takes the focus and the Enter key and
 * a reader who does not see it hears that it can be opened. `opened` is
 * told when the box is tapped, with its photo or with the word still in
 * it; a photo that is still being sent takes no tap. `none` is told when
 * the masterpod has no photo for the message, or what it handed out did
 * not open: the conversation then draws the message's text as it is.
 *
 * A photo that this wallet has just sent keeps its picture while the box
 * changes from the wallet's own JPEG to the photo that the page's memory
 * holds under the message's id: the box shows the JPEG that it showed
 * last until the other one is there, so that it never shows the word in
 * between.
 */
@Component({
  selector: 'app-chat-photo',
  imports: [MatIconModule],
  template: `
    <button type="button" class="frame" [style.--shape]="shape()" [attr.aria-label]="t().chatRoom.photo" (click)="tap()">
      @if (sending() ?? shown() ?? kept(); as address) {
        <img [src]="address" alt="" (load)="drawn($event)" />
      } @else {
        <span class="word"><mat-icon>image</mat-icon>{{ t().chatRoom.photo }}</span>
      }
    </button>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .frame { --high: min(200px, 46vw); height: var(--high); width: clamp(96px, calc(var(--high) * var(--shape)), min(280px, 62vw)); border: 0; padding: 0; font: inherit; color: inherit; border-radius: 12px; overflow: hidden; background: var(--mat-sys-surface-container-high); display: flex; align-items: center; justify-content: center; cursor: pointer; }
    img { display: block; width: 100%; height: 100%; object-fit: cover; }
    .word { display: inline-flex; align-items: center; gap: 6px; color: var(--mat-sys-on-surface-variant); font-size: 13px; }
    .word mat-icon { flex: none; }
  `,
})
export class ChatPhotoComponent {
  /** The chat that the message stands in. */
  readonly room = input.required<RoomItem>();
  /** The message that the photo was sent with: its id. */
  readonly messageId = input.required<string>();
  /** For a photo that this wallet is still sending: the address of the wallet's own JPEG. Null for every other. */
  readonly sending = input<string | null>(null);
  /** Told when the photo is tapped. */
  readonly opened = output<void>();
  /** Told when the message has no photo that this wallet can show. */
  readonly none = output<void>();

  private readonly photos = inject(ChatPhotosService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly t = inject(LanguageService).words;

  /** The photo's address, while the box holds the photo; null until it is there, and while the box's place is far from the screen. */
  protected readonly shown = signal<string | null>(null);
  /** The wallet's own JPEG that the box showed last, for a photo that this wallet has just sent, until the photo from the page's memory is there. */
  protected readonly kept = signal<string | null>(null);
  /** The photo's width divided by its height, once a picture was drawn; four to three until then. */
  protected readonly shape = signal(4 / 3);
  /** The box's place is near the part of the conversation that is on the screen. */
  private readonly near = signal(false);
  private watcher: IntersectionObserver | null = null;
  /** The message whose photo the box holds, so that it is released under the same id. */
  private holds: string | null = null;
  /** The questions counted, so that an answer for a message that this box no longer shows is dropped. */
  private asks = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private left = false;

  constructor() {
    // The masterpod is asked once the box is near the screen; the picture is let go when the box is far from it, and when the box is handed another message.
    effect(() => {
      const near = this.near();
      const messageId = this.messageId();
      const sending = this.sending();
      untracked(() => {
        this.watch();
        if (sending !== null) this.kept.set(sending);
        else if (!near) this.kept.set(null);
        if (this.holds !== null && (this.holds !== messageId || !near || sending !== null)) this.letGo();
        if (near && sending === null && this.holds === null && this.timer === null) void this.ask(messageId);
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.left = true;
      this.watcher?.disconnect();
      this.letGo();
    });
  }

  /** A picture was drawn: the box takes its shape, so its width follows the photo. */
  protected drawn(event: Event): void {
    const picture = event.target as HTMLImageElement;
    if (picture.naturalWidth > 0 && picture.naturalHeight > 0) this.shape.set(picture.naturalWidth / picture.naturalHeight);
  }

  /** A tap on the box. A photo that is still being sent takes none. */
  protected tap(): void {
    if (this.sending() === null) this.opened.emit();
  }

  /** Watches the box's place for as long as the box lives: a conversation scrolls inside its own frame, the thread, which is named as the root, so that the pixels are counted from the thread's edges. */
  private watch(): void {
    if (this.watcher !== null) return;
    const watcher = new IntersectionObserver((entries) => this.near.set(entries[entries.length - 1].isIntersecting), { root: this.host.nativeElement.closest('.thread'), rootMargin: `${CHAT_PHOTO_NEAR_PX}px` });
    this.watcher = watcher;
    watcher.observe(this.host.nativeElement);
  }

  /** True while a part of the box is inside the part of the conversation that is on the screen. The photos are fetched one at a time, and one whose box is on the screen goes first. */
  private onScreen(): boolean {
    const box = this.host.nativeElement.getBoundingClientRect();
    const thread = this.host.nativeElement.closest('.thread')?.getBoundingClientRect();
    return thread === undefined ? box.bottom > 0 && box.top < window.innerHeight : box.bottom > thread.top && box.top < thread.bottom;
  }

  /** Lets go of what the box held: the question that waits, and the photo, which the page's memory can then let go too. */
  private letGo(): void {
    this.asks += 1;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    if (this.holds !== null) this.photos.release(this.holds);
    this.holds = null;
    if (!this.left) this.shown.set(null);
  }

  /** Asks for the photo and shows it. A question that got no answer is asked again CHAT_PHOTO_AGAIN_MS later, while the box's place is near the screen. */
  private async ask(messageId: string): Promise<void> {
    const ask = ++this.asks;
    const mine = () => !this.left && ask === this.asks && untracked(() => this.near());
    const look = await this.photos.look(untracked(() => this.room()), messageId, mine, () => this.onScreen());
    if (!mine()) return;
    if (look === 'none') {
      this.none.emit();
      return;
    }
    const address = look === 'here' ? this.photos.hold(messageId) : null;
    if (address !== null) {
      this.holds = messageId;
      this.shown.set(address);
      this.kept.set(null);
      return;
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      if (mine()) void this.ask(messageId);
    }, CHAT_PHOTO_AGAIN_MS);
  }
}
