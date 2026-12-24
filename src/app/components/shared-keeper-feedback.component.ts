import { TextFieldModule } from '@angular/cdk/text-field';
import { Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { COMMENT_MAX_CHARS } from '../constants';
import { AnoShareService, SHARED_COMMENTS_PAGE, SharedComment, shareErrorOf } from '../services/anoshare.service';
import { LanguageService } from '../services/language.service';
import { Profile } from '../services/masterpod-api.service';
import { SessionService } from '../services/session.service';
import { StickersService } from '../services/stickers.service';
import { Sticker, recentStickers, rememberSticker, stickerCode, stickerNamed, stickerSrc } from '../stickers';
import { AvatarComponent } from './avatar.component';
import { askConfirm } from './confirm-dialog.component';

/** A comment as this part draws it: the comment, and the sticker that its whole text names, or null. */
interface Shown extends SharedComment {
  sticker: Sticker | null;
}

/**
 * The likes and the comments of one shared keeper, under its picture on
 * the page of that keeper (shared-keeper.page). They belong to the
 * keeper in one anoCircle: a keeper that its owner shares with two
 * circles has two numbers of likes and two lists of comments, and a
 * person sees the ones of a circle that they are in.
 *
 * Like is a thumb with the number of likes beside it. One tap likes the
 * keeper, a second tap takes the like back; while this pod likes it the
 * thumb and the number have the wallet's main colour, a bold number and
 * a tinted ground, as under a post. Nobody is shown who likes a keeper.
 *
 * Under it are the comments, which stand open: a box to write one, with
 * the chat's stickers button when the masterpod has stickers, two lines
 * that say who can read a comment and that a comment cannot be changed,
 * and the comments, the newest first, SHARED_COMMENTS_PAGE at a time,
 * with older ones by Show older comments. A comment is a text or a
 * sticker, which is a comment whose whole text is the sticker's code
 * (../stickers). A comment has no reply. Its writer has Delete on it,
 * and the keeper's owner has Delete on every comment; Delete asks once
 * in the confirmation box.
 *
 * A comment's text is encrypted by this wallet before it is sent, with
 * a key from the secret of the keeper's circle, and the comments that
 * come are decrypted with it (anoshare.service): the masterpod cannot
 * read them. A comment that could not be decrypted says so.
 *
 * The part updates by itself. It reads the newest comments when it
 * comes onto the page and after each of its own taps, and again when the
 * pod's number of anoShare is another one, which is the case when
 * somebody else liked the keeper or wrote or deleted a comment. Each
 * read brings the two numbers and whether this pod likes the keeper.
 * When the masterpod answers that the keeper is no longer shared with
 * this pod, the part tells its page (`gone`).
 */
@Component({
  selector: 'app-shared-keeper-feedback',
  imports: [FormsModule, TextFieldModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, AvatarComponent],
  template: `
    <div class="bar">
      <button mat-button type="button" class="like" [class.on]="liked()" (click)="toggleLike()" [disabled]="busy()" [attr.aria-pressed]="liked()" [attr.aria-label]="liked() ? t().anoshare.unlike(likes()) : t().anoshare.like(likes())">
        <mat-icon>thumb_up</mat-icon>
        {{ likes() }}
      </button>
      <span class="count"><mat-icon>chat_bubble_outline</mat-icon> {{ t().site.comments(count()) }}</span>
    </div>
    @if (errorAt('like'); as text) {
      <p class="error">{{ text }}</p>
    }
    <div class="thread">
      <div class="composer">
        @if (stickerSets().length > 0) {
          <button mat-icon-button type="button" class="stickers-button" (click)="toggleStickers()" [attr.aria-label]="t().chatRoom.stickers" [attr.aria-expanded]="showStickers()"><mat-icon>mood</mat-icon></button>
        }
        <mat-form-field appearance="outline" class="grow" subscriptSizing="dynamic">
          <mat-label>{{ t().site.commentLabel }}</mat-label>
          <textarea matInput cdkTextareaAutosize cdkAutosizeMinRows="1" cdkAutosizeMaxRows="5" name="comment" [maxlength]="commentMax" [ngModel]="text()" (ngModelChange)="text.set($event)" (focus)="showStickers.set(false)"></textarea>
        </mat-form-field>
        <button mat-mini-fab type="button" class="send" (click)="send()" [disabled]="busy() || !text().trim()" [attr.aria-label]="t().common.send"><mat-icon>send</mat-icon></button>
      </div>
      <p class="muted hint">{{ mine() ? t().anoshare.commentReadersOwner : t().anoshare.commentReaders(owner().username) }}</p>
      <p class="muted hint">{{ t().site.commentNoChange }}</p>
      @if (errorAt('box'); as text) {
        <p class="error">{{ text }}</p>
      }
      @if (showStickers()) {
        <div class="stickers">
          <div class="sets">
            @if (recentShown().length > 0) {
              <button type="button" class="set" [class.on]="stickerTab() === ''" (click)="stickerTab.set('')" [attr.aria-label]="t().chatRoom.stickersSentLately"><mat-icon>schedule</mat-icon></button>
            }
            @for (set of stickerSets(); track set.name) {
              <button type="button" class="set" [class.on]="stickerTab() === set.name" (click)="stickerTab.set(set.name)" [attr.aria-label]="t().chatRoom.stickerSet"><img [src]="set.src" alt="" /></button>
            }
          </div>
          <div class="grid">
            @for (sticker of tabStickers(); track sticker.set + '/' + sticker.number) {
              <button type="button" class="cell" (click)="send(sticker)" [disabled]="busy()" [attr.aria-label]="t().chatRoom.sticker"><img [src]="stickerSrc(sticker)" alt="" /></button>
            }
          </div>
        </div>
      }
      @for (c of comments(); track c.commentId) {
        <div class="comment">
          <app-avatar [anopodId]="c.from.anopodId" [username]="c.from.username" [size]="32" />
          <div class="texts">
            <div class="head"><span class="name">{{ nameOf(c.from) }}</span> <span class="when">{{ lang.dateTime(c.createdAt) }}</span></div>
            @if (c.sticker && !failedPictures().has(stickerSrc(c.sticker))) {
              <img class="sticker" [src]="stickerSrc(c.sticker)" [alt]="t().chatRoom.sticker" width="111" height="96" (error)="pictureFailed(stickerSrc(c.sticker))" />
            } @else if (c.sticker) {
              <p class="text">{{ t().chatRoom.sticker }}</p>
            } @else if (c.text === null) {
              <p class="muted text">{{ t().site.commentCannotRead }}</p>
            } @else {
              <p class="text">{{ c.text }}</p>
            }
            @if (mine() || c.from.anopodId === session.anopodId()) {
              <div class="actions">
                <button mat-button type="button" (click)="remove(c)" [disabled]="busy()">{{ t().site.delete }}</button>
              </div>
            }
            @if (errorAt(c.commentId); as text) {
              <p class="error">{{ text }}</p>
            }
          </div>
        </div>
      }
      @if (loaded() && count() === 0 && comments().length === 0) {
        <p class="muted hint">{{ t().site.noComments }}</p>
      }
      @if (!loaded() && !errorAt('list')) {
        <p class="muted hint">{{ t().site.commentsLoading }}</p>
      }
      @if (errorAt('list'); as text) {
        <p class="error">{{ text }}</p>
        <button mat-button type="button" class="again" (click)="load()">{{ t().common.retry }}</button>
      } @else if (more()) {
        <button mat-button type="button" class="older" (click)="loadOlder()" [disabled]="busy()">{{ t().site.commentsOlder }}</button>
      }
    </div>
  `,
  styles: `
    :host { display: block; }
    .bar { display: flex; align-items: center; gap: 12px; margin: 8px 0 4px -8px; }
    .like:not(.on) { --mat-button-text-label-text-color: var(--mat-sys-on-surface-variant); }
    .like.on { font-weight: 700; background: var(--mat-sys-secondary-container); }
    .count { display: inline-flex; align-items: center; gap: 6px; color: var(--mat-sys-on-surface-variant); font-size: 14px; }
    .count mat-icon { width: 20px; height: 20px; font-size: 20px; }
    .thread { margin: 0 0 8px; padding: 8px 0 0; border-top: 1px dashed var(--mat-sys-outline-variant); }
    .composer { display: flex; gap: 8px; align-items: flex-end; }
    .grow { flex: 1; min-width: 0; }
    .send, .stickers-button { flex: none; margin-bottom: 4px; }
    .hint { margin: 4px 0; font-size: 13px; }
    .stickers { height: 220px; display: flex; flex-direction: column; margin: 8px 0; border: 1px solid var(--mat-sys-outline-variant); border-radius: 12px; }
    .sets { flex: none; display: flex; gap: 4px; overflow-x: auto; scrollbar-width: none; padding: 6px 8px 2px; }
    .set { flex: 0 0 44px; height: 44px; display: flex; align-items: center; justify-content: center; border: 0; padding: 3px; border-radius: 10px; background: none; color: var(--mat-sys-on-surface-variant); cursor: pointer; }
    .set.on { background: var(--mat-sys-surface-container-high); }
    .set img, .cell img { display: block; width: 100%; height: 100%; object-fit: contain; }
    .grid { flex: 1; min-height: 0; overflow-y: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(64px, 1fr)); align-content: start; gap: 4px; padding: 8px; }
    .cell { aspect-ratio: 37 / 32; border: 0; padding: 4px; border-radius: 12px; background: none; cursor: pointer; }
    .comment { display: flex; align-items: flex-start; gap: 8px; padding: 6px 0; }
    .texts { flex: 1; min-width: 0; }
    .head { display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 8px; font-size: 12px; color: var(--mat-sys-on-surface-variant); }
    .name { font-size: 14px; font-weight: 500; color: var(--mat-sys-on-surface); overflow-wrap: anywhere; }
    .text { white-space: pre-wrap; overflow-wrap: anywhere; margin: 2px 0; }
    .sticker { display: block; width: 111px; height: 96px; object-fit: contain; object-position: left bottom; }
    .actions { display: flex; flex-wrap: wrap; margin-left: -12px; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); margin: 4px 0 8px; }
    .again, .older { margin-left: -12px; }
  `,
})
export class SharedKeeperFeedbackComponent {
  /** The shared keeper: the id under which it is shared, and the id of its circle, whose key the comments are under. */
  readonly sharedId = input.required<string>();
  readonly circleId = input.required<string>();
  /** The member who shares the keeper, and whether that is this pod. */
  readonly owner = input.required<Profile>();
  readonly mine = input(false);
  /** The two numbers and whether this pod likes the keeper, as the page had them when the keeper was opened. */
  readonly likesAt = input(0);
  readonly commentsAt = input(0);
  readonly likedAt = input(false);
  /** The masterpod answered that the keeper is no longer shared with this pod. */
  readonly gone = output<void>();

  protected readonly session = inject(SessionService);
  private readonly share = inject(AnoShareService);
  private readonly stickers = inject(StickersService);
  private readonly dialog = inject(MatDialog);
  protected readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  protected readonly commentMax = COMMENT_MAX_CHARS;
  protected readonly stickerSrc = stickerSrc;

  /** The three values as they stand on the screen. */
  protected readonly likes = signal(0);
  protected readonly count = signal(0);
  protected readonly liked = signal(false);
  /** The comments on the screen, the newest first. */
  protected readonly comments = signal<Shown[]>([]);
  /** A read of the comments was answered. */
  protected readonly loaded = signal(false);
  /** Comments are left that are older than the ones on the screen. */
  protected readonly more = computed(() => this.loaded() && this.count() > this.comments().length);
  /** What stands in the comment box. */
  protected readonly text = signal('');
  /** A request of a tap is on its way: the buttons are off. */
  protected readonly busy = signal(false);
  /** The line of a refusal at each place: `like`, `box`, `list`, or a comment's id. */
  private readonly errors = signal<ReadonlyMap<string, string>>(new Map());
  /** The stickers under the comment box: open or not, which part shows (a set's name, or '' for the ones sent lately), and the ones sent lately as they stood when the panel was opened. */
  protected readonly showStickers = signal(false);
  protected readonly stickerTab = signal('');
  protected readonly recentShown = signal<Sticker[]>([]);
  /** The row of sets: each set's name and its small picture, which is the set's first sticker. */
  protected readonly stickerSets = computed(() => this.stickers.sets().map((set) => ({ name: set.name, src: stickerSrc({ set: set.name, number: set.stickers[0].number }) })));
  /** The stickers of the part that shows. */
  protected readonly tabStickers = computed<Sticker[]>(() => {
    const tab = this.stickerTab();
    if (tab === '') return this.recentShown();
    return (this.stickers.sets().find((set) => set.name === tab)?.stickers ?? []).map((entry) => ({ set: tab, number: entry.number }));
  });
  /** The addresses of the stickers' pictures that could not be fetched: the word "Sticker" stands in the place of each. */
  protected readonly failedPictures = signal<ReadonlySet<string>>(new Set());
  /** How many comments the masterpod counted when the comments on the screen were last read: a later read's number is held against it. */
  private listed = 0;
  /** The reads counted, so that an answer that comes after a newer read began, or for another keeper, is dropped. */
  private reads = 0;
  /** The part left the page: an answer that comes now changes nothing. */
  private left = false;

  constructor() {
    // The keeper that the page shows: its values are taken, and its comments read.
    effect(() => {
      this.sharedId();
      untracked(() => {
        this.likes.set(this.likesAt());
        this.count.set(this.commentsAt());
        this.liked.set(this.likedAt());
        this.comments.set([]);
        this.listed = 0;
        this.loaded.set(false);
        this.errors.set(new Map());
        this.text.set('');
        this.showStickers.set(false);
        void this.load();
      });
    });
    // Somebody else liked the keeper, or wrote or deleted a comment: the pod's number of anoShare is another one, and the newest comments are read again, quietly.
    let number = this.share.number();
    effect(() => {
      const now = this.share.number();
      if (now !== number) untracked(() => void this.load(true));
      number = now;
    });
    // The stickers' list is asked for once in a login, as a chat does.
    void this.stickers.load();
    inject(DestroyRef).onDestroy(() => {
      this.left = true;
    });
  }

  /** The refusal that is drawn at that place, or null. */
  protected errorAt(at: string): string | null {
    return this.errors().get(at) ?? null;
  }

  /** Writes or takes away the line at a place. */
  private say(at: string, text: string | null): void {
    this.errors.update((now) => {
      const next = new Map(now);
      if (text === null) next.delete(at);
      else next.set(at, text);
      return next;
    });
  }

  /**
   * Reads the newest comments, with the two numbers and whether this pod
   * likes the keeper. The comments of the answer stand first; older ones
   * that are on the screen stay under them while the masterpod's number
   * of comments agrees with what is then on the screen, and go
   * otherwise, so that a comment which somebody deleted does not stay. A
   * read that the part makes by itself (`quiet`) says nothing when it
   * fails. An answer that the keeper is no longer shared with this pod
   * is told to the page.
   */
  protected async load(quiet = false): Promise<void> {
    const read = ++this.reads;
    if (!quiet) this.say('list', null);
    const res = await this.share.comments(this.sharedId(), this.circleId(), null, quiet);
    if (read !== this.reads || this.left) return;
    if (res === 'gone') {
      this.gone.emit();
      return;
    }
    if (res === null) {
      if (!quiet) this.say('list', this.t().anoshare.commentsFailed);
      return;
    }
    const top = res.comments.map((one) => this.withSticker(one));
    const held = this.comments();
    const heldIds = new Set(held.map((one) => one.commentId));
    const topIds = new Set(top.map((one) => one.commentId));
    const lowest = top.length === 0 ? Infinity : top[top.length - 1].seq;
    const added = top.filter((one) => !heldIds.has(one.commentId)).length;
    const removed = held.filter((one) => one.seq >= lowest && !topIds.has(one.commentId)).length;
    // What stands under the newest comments stays while the masterpod's number agrees with it.
    const agrees = top.length === SHARED_COMMENTS_PAGE && res.total === this.listed + added - removed;
    this.comments.set(agrees ? [...top, ...held.filter((one) => one.seq < lowest)] : top);
    this.listed = res.total;
    this.count.set(res.total);
    this.likes.set(res.likes);
    this.liked.set(res.liked);
    this.loaded.set(true);
    this.say('list', null);
  }

  /** Show older comments: the comments older than the last one on the screen are put under it. */
  protected async loadOlder(): Promise<void> {
    const last = this.comments().at(-1);
    if (last === undefined || this.busy()) return;
    const read = ++this.reads;
    this.busy.set(true);
    this.say('list', null);
    const res = await this.share.comments(this.sharedId(), this.circleId(), last.seq);
    this.busy.set(false);
    if (read !== this.reads || this.left) return;
    if (res === 'gone') {
      this.gone.emit();
      return;
    }
    if (res === null) {
      this.say('list', this.t().anoshare.commentsFailed);
      return;
    }
    const held = new Set(this.comments().map((one) => one.commentId));
    this.comments.update((now) => [...now, ...res.comments.filter((one) => !held.has(one.commentId)).map((one) => this.withSticker(one))]);
    this.listed = res.total;
    this.count.set(res.total);
    this.likes.set(res.likes);
    this.liked.set(res.liked);
  }

  /** A comment with the sticker that its whole text names. */
  private withSticker(comment: SharedComment): Shown {
    return { ...comment, sticker: comment.text === null ? null : stickerNamed(comment.text) };
  }

  /** The thumb: likes the keeper, or takes the like back. */
  protected async toggleLike(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.say('like', null);
    const res = await this.share.like(this.sharedId(), !this.liked());
    this.busy.set(false);
    if (this.left) return;
    if (res.ok) {
      this.liked.set(res.body.liked);
      this.likes.set(res.body.likes);
    } else if (res.status === 404) {
      this.gone.emit();
    } else {
      this.say('like', this.t().anoshare.failed);
    }
  }

  /** The comment box's text is sent as a comment, or, with a sticker, the sticker's code is, and the box stays as it is. A good answer empties the box, when it still holds what was sent, and reads the newest comments again, so the new one stands first with whatever others wrote meanwhile. */
  protected async send(sticker: Sticker | null = null): Promise<void> {
    const text = sticker ? stickerCode(sticker) : this.text().trim();
    if (text === '' || this.busy()) return;
    const words = this.t();
    this.busy.set(true);
    this.say('box', null);
    const res = await this.share.comment(this.sharedId(), this.circleId(), text);
    this.busy.set(false);
    if (this.left) return;
    if (res === null || !res.ok) {
      if (res !== null && res.status === 404) this.gone.emit();
      else this.say('box', res !== null && res.status === 429 ? words.site.commentTooMany : words.anoshare.commentFailed);
      return;
    }
    this.count.set(res.body.comments);
    if (sticker) rememberSticker(sticker);
    else if (this.text().trim() === text) this.text.set('');
    this.showStickers.set(false);
    await this.load(true);
  }

  /** Delete, for a comment's writer and for the keeper's owner: the confirmation box first, which says of somebody else's comment that its writer is not told. */
  protected async remove(comment: Shown): Promise<void> {
    const words = this.t();
    const notes = [words.anoshare.commentDeleteText];
    if (comment.from.anopodId !== this.session.anopodId()) notes.push(words.site.commentDeleteNotTold);
    if (!(await askConfirm(this.dialog, { title: words.site.commentDeleteTitle, lines: [], notes, confirmLabel: words.site.delete, danger: true }))) return;
    if (this.busy()) return;
    this.busy.set(true);
    this.say(comment.commentId, null);
    const res = await this.share.deleteComment(comment.commentId);
    this.busy.set(false);
    if (this.left) return;
    if (res.ok || shareErrorOf(res) === 'comment not found') {
      if (this.comments().some((one) => one.commentId === comment.commentId)) {
        this.comments.update((now) => now.filter((one) => one.commentId !== comment.commentId));
        this.listed = Math.max(0, this.listed - 1);
      }
      if (res.ok) this.count.set(res.body.comments);
      await this.load(true);
    } else {
      this.say(comment.commentId, words.anoshare.failed);
    }
  }

  /** A pod's name as a comment shows it: a person's first and last name. */
  protected nameOf(from: Profile): string {
    return `${from.firstName} ${from.lastName}`.trim() || from.username;
  }

  /** A sticker's picture could not be fetched, or is no picture: the word "Sticker" takes its place. */
  protected pictureFailed(src: string): void {
    this.failedPictures.update((failed) => new Set(failed).add(src));
  }

  /** The stickers button: opens the stickers under the comment box, or closes them. The first opening shows the ones sent lately when this phone has some, and the first set when it has none. */
  protected toggleStickers(): void {
    if (this.showStickers()) {
      this.showStickers.set(false);
      return;
    }
    const sets = this.stickers.sets();
    if (sets.length === 0) return;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    const recent = recentStickers(sets);
    this.recentShown.set(recent);
    const tab = this.stickerTab();
    if (tab === '' ? recent.length === 0 : !sets.some((set) => set.name === tab)) this.stickerTab.set(sets[0].name);
    this.showStickers.set(true);
  }
}
