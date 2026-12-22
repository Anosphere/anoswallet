import { TextFieldModule } from '@angular/cdk/text-field';
import { NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { COMMENT_MAX_CHARS, SITE_COMMENTS_PAGE } from '../constants';
import { ConfigService } from '../services/config.service';
import { LanguageService } from '../services/language.service';
import { LiveStatusService } from '../services/live-status.service';
import { ApiResponse, reasonOf } from '../services/log.service';
import { MasterpodApiService, SiteCommentItem } from '../services/masterpod-api.service';
import { SessionService } from '../services/session.service';
import { SiteKeysService } from '../services/site-keys.service';
import { StickersService } from '../services/stickers.service';
import { refusalOf } from '../sites';
import { Sticker, recentStickers, rememberSticker, stickerCode, stickerNamed, stickerSrc } from '../stickers';
import { AvatarComponent } from './avatar.component';
import { askConfirm } from './confirm-dialog.component';

/** A comment as the thread draws it: who wrote it and when, and its text as this wallet reads it. `text` is null for a comment that this wallet could not open; `sticker` is the sticker that the whole text names, or null. */
interface ShownComment {
  commentId: string;
  seq: number;
  replyTo: string | null;
  createdAt: string;
  from: SiteCommentItem['from'];
  text: string | null;
  sticker: Sticker | null;
}

/** A comment that answers none, with the replies under it, the oldest first. */
interface Thread {
  top: ShownComment;
  replies: ShownComment[];
}

/** An answer of /list-site-comments. */
type CommentsAnswer = ApiResponse<{ comments: SiteCommentItem[]; total: number }>;

/**
 * The likes and the comments of one post of a site (wallet spec 20;
 * masterpod spec 44). It stands under a post on a business's site, on a
 * personal site and in the anoBox, and is the same in all three.
 *
 * Like is a thumb with the number of likes beside it. One tap likes the
 * post, a second tap takes the like back. The thumb and the number are
 * grey; while this pod likes the post they have the wallet's main colour,
 * a bold number and a tinted ground, as a button that is on. The font of
 * the icons has no filled thumb. Nobody is shown who likes a post.
 *
 * Beside it stands Comments, a speech bubble with their number. A tap opens the comments
 * under the post and reads them (/list-site-comments): the newest
 * SITE_COMMENTS_PAGE comments, the newest first, each with the replies of
 * the site under it, and older ones by Show older comments. Nothing is
 * read on a timer, and no comment travels before that tap. A second tap
 * closes them, and a later opening reads them afresh. While they are
 * open, a read of the page's own list reads them again too.
 *
 * Under the post of a live stream that runs (the plan is
 * forclaude/live-streams-plan-1.md) the comments arrive by themselves.
 * The status request that the shell sends every five seconds says how
 * many comments stand under the post and which is the newest
 * (live-status.service). When that has changed, the number beside
 * Comments follows, and comments that are open are read again, quietly:
 * the send button does not wait for such a read, a read that fails says
 * nothing, and the next change brings the comments.
 *
 * Above the comments is a box to write one, with the chat's stickers
 * button, the smiling face, when the masterpod has stickers. The button
 * opens the stickers under the box, the sets in a row and the tapped
 * set's stickers under it, as in a chat; a tap on a sticker sends it as a
 * comment at once. A sticker is a comment whose whole text is the
 * sticker's code (../stickers), and it is drawn as the sticker's picture.
 * A line under the box says who can read a comment and that a comment
 * cannot be changed. Where this pod may write none, a business on its own
 * site while its license is not paid, a line stands in the box's place.
 *
 * A comment on a business site's post goes to the masterpod as it was
 * typed. A comment on a personal site's post is encrypted by this wallet
 * first, under the site's text key (site-keys.service), as the owner's
 * wallet encrypts a post; the comments that come are opened the same way,
 * into copies: an answer stays as it came, since the wallet's Log page
 * keeps it. A comment that could not be opened says so.
 *
 * A comment's writer has Delete on it. The site's own pod has Delete on
 * every comment and Reply on each comment that is no reply itself: Reply
 * opens a box under that comment. In the moderator edition a comment on a
 * business's site has Take down for a moderator who neither wrote it nor
 * owns the site. Delete and Take down ask once in the confirmation box;
 * the replies under a comment go with it.
 *
 * A refusal is drawn where the person is looking, and each place has a
 * line of its own, so that one does not take another's away: under the
 * two buttons for Like, under the comment box for a comment, in a reply
 * box for that reply, inside a comment for its own buttons, and under
 * the comments for a read. A read that failed has the button Retry at
 * its line, each place its own, and a later read that brings the same
 * comments takes the line away.
 *
 * What is on the screen is kept right by five rules. The reads of
 * comments run one after the other, in the order in which they were
 * asked for, so none is lost and a later one is never overtaken by an
 * earlier one; a read that has no answer after
 * SITE_COMMENTS_READ_TIMEOUT_MS counts as failed (masterpod-api.service),
 * so the reads behind it get their turn. While a read is on its way or
 * waits, the send button, the stickers and a reply box's button wait,
 * so that a comment which went through and does not show yet is not
 * sent a second time; the quiet reads under a running live stream's
 * post are no such reads. The newest comments are joined to older ones on
 * the screen only when the two parts touch, so that no comment between
 * them is passed over. A comment that this pod deleted or took down is
 * kept off the screen also when a read that began before brings it once
 * more. And the page that draws this is told of every answer and of
 * every read (`answered`), so that a read of its own list which was on
 * its way, and which may hold the three values of before, is made again.
 */
@Component({
  selector: 'app-post-feedback',
  imports: [NgTemplateOutlet, FormsModule, TextFieldModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, AvatarComponent],
  template: `
    <div class="bar">
      <button mat-button type="button" class="like" [class.on]="liked()" (click)="toggleLike()" [disabled]="busy()" [attr.aria-pressed]="liked()" [attr.aria-label]="liked() ? t().site.unlike(likes()) : t().site.like(likes())">
        <mat-icon>thumb_up</mat-icon>
        <span>{{ likes() }}</span>
      </button>
      <button mat-button type="button" class="count" (click)="toggle()" [attr.aria-expanded]="open()">
        <mat-icon>mode_comment</mat-icon>
        <span>{{ t().site.comments(count()) }}</span>
      </button>
    </div>
    <ng-container *ngTemplateOutlet="problem; context: { $implicit: 'like' }" />
    @if (open()) {
      <div class="thread">
        @if (writes()) {
          <div class="composer">
            @if (stickerSets().length > 0) {
              <button mat-icon-button type="button" class="stickers-button" (click)="toggleStickers()" [attr.aria-label]="t().chatRoom.stickers" [attr.aria-expanded]="showStickers()"><mat-icon>mood</mat-icon></button>
            }
            <mat-form-field appearance="outline" class="grow" subscriptSizing="dynamic">
              <mat-label>{{ t().site.commentLabel }}</mat-label>
              <textarea matInput cdkTextareaAutosize cdkAutosizeMinRows="1" cdkAutosizeMaxRows="5" name="comment" [maxlength]="commentMax" [ngModel]="text()" (ngModelChange)="text.set($event)" (focus)="showStickers.set(false)"></textarea>
            </mat-form-field>
            <button mat-mini-fab type="button" class="send" (click)="send()" [disabled]="busy() || loading() || unsure() || !text().trim()" [attr.aria-label]="t().common.send"><mat-icon>send</mat-icon></button>
          </div>
          <p class="muted hint">{{ !personal() ? t().site.commentPublic : owner() ? t().site.commentFollowersOwner : t().site.commentFollowers }} {{ t().site.commentNoChange }}</p>
          <ng-container *ngTemplateOutlet="problem; context: { $implicit: 'box' }" />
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
                  <button type="button" class="cell" (click)="send(sticker)" [disabled]="busy() || loading() || unsure()" [attr.aria-label]="t().chatRoom.sticker"><img [src]="stickerSrc(sticker)" alt="" /></button>
                }
              </div>
            </div>
          }
        } @else {
          <p class="muted hint">{{ t().site.commentsNoLicense }}</p>
        }
        @for (thread of threads(); track thread.top.commentId) {
          <ng-container *ngTemplateOutlet="one; context: { $implicit: thread.top }" />
          @for (reply of thread.replies; track reply.commentId) {
            <ng-container *ngTemplateOutlet="one; context: { $implicit: reply }" />
          }
          @if (replying() === thread.top.commentId) {
            <div class="comment reply">
              <mat-form-field appearance="outline" class="grow" subscriptSizing="dynamic">
                <mat-label>{{ t().site.replyLabel(nameOf(thread.top.from)) }}</mat-label>
                <textarea matInput cdkTextareaAutosize cdkAutosizeMinRows="2" cdkAutosizeMaxRows="5" name="reply" [maxlength]="commentMax" [ngModel]="replyText()" (ngModelChange)="replyText.set($event)"></textarea>
              </mat-form-field>
              <div class="buttons">
                <button mat-flat-button type="button" (click)="sendReply(thread.top)" [disabled]="busy() || loading() || unsureReply() === thread.top.commentId || !replyText().trim()">{{ t().site.reply }}</button>
                <button mat-button type="button" (click)="cancelReply()" [disabled]="busy()">{{ t().common.cancel }}</button>
              </div>
              <ng-container *ngTemplateOutlet="problem; context: { $implicit: 'reply:' + thread.top.commentId }" />
            </div>
          }
        }
        @if (loaded() && count() === 0 && threads().length === 0) {
          <p class="muted hint">{{ t().site.noComments }}</p>
        }
        @if (loading() && !loaded()) {
          <p class="muted hint">{{ t().site.commentsLoading }}</p>
        }
        <ng-container *ngTemplateOutlet="problem; context: { $implicit: 'list' }" />
        @if (more() && !retries().has('list')) {
          <button mat-button type="button" class="older" (click)="loadOlder()" [disabled]="loading()">{{ t().site.commentsOlder }}</button>
        }
      </div>
    }

    <ng-template #problem let-at>
      @if (errorAt(at); as text) {
        <p class="error">{{ text }}</p>
      }
      @if (retries().has(at)) {
        <button mat-button type="button" class="again" (click)="retry(at)" [disabled]="loading()">{{ t().common.retry }}</button>
      }
    </ng-template>

    <ng-template #one let-c>
      <div class="comment" [class.reply]="c.replyTo !== null">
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
          @if (isMissing(c)) {
            @if (c.replyTo === null) {
              <p class="error">{{ t().site.commentGoneReply }}</p>
            }
          } @else {
            <div class="actions">
              @if (owner() && writes() && c.replyTo === null && replying() !== c.commentId) {
                <button mat-button type="button" (click)="startReply(c)" [disabled]="busy()">{{ t().site.reply }}</button>
              }
              @if (owner() || c.from.anopodId === session.anopodId()) {
                <button mat-button type="button" (click)="remove(c)" [disabled]="busy()">{{ t().site.delete }}</button>
              } @else if (config.moderatorEdition() && !personal()) {
                <button mat-button type="button" (click)="takeDown(c)" [disabled]="busy()">{{ t().site.takeDown }}</button>
              }
            </div>
            <ng-container *ngTemplateOutlet="problem; context: { $implicit: c.commentId }" />
          }
        </div>
      </div>
    </ng-template>
  `,
  styles: `
    :host { display: block; }
    .bar { display: flex; align-items: center; gap: 4px; margin: 0 0 4px -8px; }
    .like:not(.on) { --mat-button-text-label-text-color: var(--mat-sys-on-surface-variant); }
    .like.on { font-weight: 700; background: var(--mat-sys-secondary-container); }
    .thread { margin: 0 0 8px; padding: 8px 0 0; border-top: 1px dashed var(--mat-sys-outline-variant); }
    .composer { display: flex; gap: 8px; align-items: flex-end; }
    .grow { flex: 1; min-width: 0; }
    .send, .stickers-button { flex: none; margin-bottom: 4px; }
    .hint { margin: 4px 0 8px; font-size: 13px; }
    .stickers { height: 220px; display: flex; flex-direction: column; margin: 0 0 8px; border: 1px solid var(--mat-sys-outline-variant); border-radius: 12px; }
    .sets { flex: none; display: flex; gap: 4px; overflow-x: auto; scrollbar-width: none; padding: 6px 8px 2px; }
    .set { flex: 0 0 44px; height: 44px; display: flex; align-items: center; justify-content: center; border: 0; padding: 3px; border-radius: 10px; background: none; color: var(--mat-sys-on-surface-variant); cursor: pointer; }
    .set.on { background: var(--mat-sys-surface-container-high); }
    .set img, .cell img { display: block; width: 100%; height: 100%; object-fit: contain; }
    .grid { flex: 1; min-height: 0; overflow-y: auto; display: grid; grid-template-columns: repeat(auto-fill, minmax(64px, 1fr)); align-content: start; gap: 4px; padding: 8px; }
    .cell { aspect-ratio: 37 / 32; border: 0; padding: 4px; border-radius: 12px; background: none; cursor: pointer; }
    .comment { display: flex; align-items: flex-start; gap: 8px; padding: 6px 0; }
    .comment.reply { margin-left: 40px; flex-wrap: wrap; }
    .texts { flex: 1; min-width: 0; }
    .head { display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 8px; font-size: 12px; color: var(--mat-sys-on-surface-variant); }
    .name { font-size: 14px; font-weight: 500; color: var(--mat-sys-on-surface); overflow-wrap: anywhere; }
    .text { white-space: pre-wrap; overflow-wrap: anywhere; margin: 2px 0; }
    .sticker { display: block; width: 111px; height: 96px; object-fit: contain; object-position: left bottom; }
    .actions { display: flex; flex-wrap: wrap; margin-left: -12px; }
    .buttons { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; width: 100%; margin: 4px 0; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); margin: 0 0 8px; }
    .comment .error { margin: 2px 0; width: 100%; }
    .again, .older { margin-left: -12px; }
  `,
})
export class PostFeedbackComponent {
  /** The post, and the site it is on: the id of the site's pod. */
  readonly postId = input.required<string>();
  readonly siteId = input.required<string>();
  /** True for a post of a personal site: its comments are encrypted under the site's text key, and no moderator takes one down. */
  readonly personal = input(false);
  /** True when the site is this pod's own: it deletes every comment and replies. */
  readonly owner = input(false);
  /** False when this pod may write no comment here: a business on its own site while its license is not paid. The comment box and Reply are then away; Like and Delete stay. */
  readonly writes = input(true);
  /** The post's three values as the page's list of posts brought them: how many like it, how many comments stand under it, and whether this pod likes it. */
  readonly likesAt = input(0);
  readonly commentsAt = input(0);
  readonly likedAt = input(false);
  /** How many reads of its list of posts the page has drawn. The three values go onto the screen anew at each of them, also when a read brings the values of the read before, and comments that are open are read again. */
  readonly listed = input(0);
  /** The post's live stream while it runs, by its id; null for every other post. The comments under such a post arrive by themselves. */
  readonly liveStreamId = input<string | null>(null);
  /** An answer of one of this component's buttons has come, or a read of the comments. The page counts it among the answers of its own buttons, so that a read of its list which was on its way, and which may hold the three values of before, is made again. */
  readonly answered = output<void>();

  protected readonly session = inject(SessionService);
  protected readonly config = inject(ConfigService);
  private readonly api = inject(MasterpodApiService);
  private readonly liveStatus = inject(LiveStatusService);
  private readonly siteKeys = inject(SiteKeysService);
  private readonly stickers = inject(StickersService);
  private readonly dialog = inject(MatDialog);
  protected readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  protected readonly commentMax = COMMENT_MAX_CHARS;
  protected readonly stickerSrc = stickerSrc;

  /** The three values as they stand on the screen: the page's, until an answer of this component brings a newer one. */
  protected readonly likes = signal(0);
  protected readonly count = signal(0);
  protected readonly liked = signal(false);
  /** The comments are open under the post. */
  protected readonly open = signal(false);
  /** The comments on the screen, the newest first, each with its replies. */
  protected readonly threads = signal<Thread[]>([]);
  /** A read of the comments has come back, so the line for a post with no comment may show. */
  protected readonly loaded = signal(false);
  /** A read of the comments is on its way or waits for its turn. */
  protected readonly loading = signal(false);
  /** Older comments are there: the read that brought the oldest comments on the screen was given one comment more than a page holds. */
  protected readonly more = signal(false);
  /** What was refused, by the place where it is drawn: 'like' under the two buttons, 'box' under the comment box, 'reply:' and a comment's id in that comment's reply box, a comment's id inside that comment, and 'list' under the comments. */
  protected readonly errors = signal<Readonly<Record<string, string>>>({});
  /** The places whose line is that of a read which failed and can be made again: the button Retry stands at each of them. */
  protected readonly retries = signal<ReadonlySet<string>>(new Set());
  /** Comments that the masterpod said are no longer there when this pod tried to reply: each stays where it is, with a line that says so in the place of its buttons, until the newest comments are read. */
  protected readonly missing = signal<ReadonlySet<string>>(new Set());
  /** A button's call is on its way: the component's other buttons wait. */
  protected readonly busy = signal(false);
  /** The comment box's text. */
  protected readonly text = signal('');
  /** No answer came for a comment that was sent, and the comments have not been read since: the send button and the stickers wait, so that the comment is not sent a second time unseen. */
  protected readonly unsure = signal(false);
  /** The comment that the site's owner is answering, by its id, and the reply box's text. */
  protected readonly replying = signal<string | null>(null);
  protected readonly replyText = signal('');
  /** The comment whose reply got no answer, while that comment's replies have not been read since: the reply box's button waits, also after Cancel, and Reply on that comment reads them. */
  protected readonly unsureReply = signal<string | null>(null);
  /** The stickers under the comment box: open or not, which part shows (a set's name, or '' for the ones sent lately), and the ones sent lately as they stood when the panel was opened. */
  protected readonly showStickers = signal(false);
  protected readonly stickerTab = signal('');
  protected readonly recentShown = signal<Sticker[]>([]);
  /** The row of sets: each set's name and its small picture, which is the set's first sticker. Empty while this login's list has not arrived and while the masterpod has no set: the comment box then has no stickers button. */
  protected readonly stickerSets = computed(() => this.stickers.sets().map((set) => ({ name: set.name, src: stickerSrc({ set: set.name, number: set.stickers[0].number }) })));
  /** The stickers of the part that shows. */
  protected readonly tabStickers = computed<Sticker[]>(() => {
    const tab = this.stickerTab();
    if (tab === '') return this.recentShown();
    return (this.stickers.sets().find((set) => set.name === tab)?.stickers ?? []).map((entry) => ({ set: tab, number: entry.number }));
  });
  /** The addresses of the stickers' pictures that could not be fetched: the word "Sticker" stands in the place of each. */
  protected readonly failedPictures = signal<ReadonlySet<string>>(new Set());
  /** The reads of comments, one after the other: each begins when the one before it has ended. And how many are on their way or wait. */
  private chain: Promise<void> = Promise.resolve();
  private waiting = 0;
  /** The read that failed last at each place, as a call that asks for it once more: what Retry does there. */
  private readonly failed = new Map<string, () => void>();
  /** The texts of the comment and of the reply that got no answer, each with the highest running number that stood on the screen when it was sent, among the comments and among the replies of that one comment: when a read brings a comment of this pod with that text and a higher number, it went through. */
  private unseenText: string | null = null;
  private unseenAfter = 0;
  private unseenReply: string | null = null;
  private unseenReplyAfter = 0;
  /** The comments that this pod deleted or took down: a read that began before may bring one once more, and it is left out. */
  private readonly removedIds = new Set<string>();
  /** The page's count of its list's reads as the effect saw it last. */
  private listedSeen: number | null = null;
  /** Where the comments under a running live stream's post stood when the status request last said so: how many, and the running number of the newest one that answers none. */
  private liveAt: string | null = null;
  private left = false;

  constructor() {
    // The page's three values go onto the screen whenever the page has drawn a read of its list. Comments that are open are read again then: the page's Refresh is theirs too.
    effect(() => {
      const listed = this.listed();
      const likes = this.likesAt();
      const comments = this.commentsAt();
      const liked = this.likedAt();
      untracked(() => {
        this.likes.set(likes);
        this.count.set(comments);
        this.liked.set(liked);
        if (this.listedSeen !== null && listed !== this.listedSeen && this.open()) void this.load(true);
        this.listedSeen = listed;
      });
    });
    // Under the post of a running live stream: the status request says where the comments stand. When that has changed, the number follows, and open comments are read again, quietly.
    effect(() => {
      const id = this.liveStreamId();
      const news = id === null ? undefined : this.liveStatus.news().get(id);
      untracked(() => {
        if (!news) return;
        const at = `${news.comments}/${news.newestComment}`;
        if (at === this.liveAt) return;
        const first = this.liveAt === null;
        this.liveAt = at;
        if (!this.open()) this.count.set(news.comments);
        // The first word of the status request names what the page's list brought, unless a comment came between the two.
        else if (!first || news.comments !== this.count()) void this.load(true, 'list', null, true);
      });
    });
    inject(DestroyRef).onDestroy(() => (this.left = true));
  }

  /** A pod's name as a comment shows it: a business's name, or a person's first and last name. */
  protected nameOf(from: SiteCommentItem['from']): string {
    return from.business ? from.firstName : `${from.firstName} ${from.lastName}`.trim();
  }

  /** A sticker's picture could not be fetched, or is no picture: the word "Sticker" takes its place. */
  protected pictureFailed(src: string): void {
    this.failedPictures.update((failed) => new Set(failed).add(src));
  }

  /** The refusal that is drawn at that place, or null. */
  protected errorAt(at: string): string | null {
    return this.errors()[at] ?? null;
  }

  /** Writes the line of one place, or takes it away with null. A line that goes takes its Retry with it. */
  private say(at: string, text: string | null): void {
    this.errors.update((all) => {
      const next = { ...all };
      if (text === null) delete next[at];
      else next[at] = text;
      return next;
    });
    if (text === null) this.noRetry(at);
  }

  /** Takes the button Retry of one place away, with the read it would make. */
  private noRetry(at: string): void {
    if (this.failed.delete(at)) this.retries.set(new Set(this.failed.keys()));
  }

  /** A good read has brought what the reads that failed at these places asked for: the line of each goes, with its Retry. A line that no such read wrote stays. */
  private madeUp(places: string[]): void {
    for (const at of places) if (this.failed.has(at)) this.say(at, null);
  }

  /** True for a comment that is known to be gone and still stands on the screen, and for the replies under such a comment. */
  protected isMissing(comment: ShownComment): boolean {
    return this.missing().has(comment.commentId) || (comment.replyTo !== null && this.missing().has(comment.replyTo));
  }

  /** What a refusal reads as: a sentence of the wallet's for the ones a person can meet, and the masterpod's own words for every other. */
  private sentenceOf(res: ApiResponse<unknown>): string {
    const words = this.t().site;
    const refusal = refusalOf(res);
    if (refusal === 'not a follower') return words.commentNotFollower;
    if (refusal === 'post not found') return words.commentPostGone;
    if (refusal === 'comment not found') return words.commentGone;
    if (refusal === 'too many comments today') return words.commentTooMany;
    if (refusal === 'license not paid') return words.licenseNotPaid;
    return reasonOf(res);
  }

  /** True for an answer that does not say whether the masterpod wrote the comment: none came, or the wallet's own server or the masterpod gave up meanwhile. A request that this wallet never sent, for want of a session, is none of them. */
  private unseen(res: ApiResponse<unknown>): boolean {
    return (res.status === 0 && refusalOf(res) !== this.t().api.noSession) || res.status === 502 || res.status === 503 || res.status === 504;
  }

  /**
   * One button's call: the component's buttons wait while it runs, and a
   * refusal or a thrown error is drawn at `at`, whose line of before
   * goes first. Returns the answer, or null when no call was made
   * (another one is on its way), when it threw, and when the page was
   * left meanwhile. The page is told of every answer.
   */
  private async act<T>(at: string, call: () => Promise<ApiResponse<T>>): Promise<ApiResponse<T> | null> {
    if (this.busy()) return null;
    this.busy.set(true);
    this.say(at, null);
    try {
      const res = await call();
      if (this.left) return null;
      this.answered.emit();
      if (!res.ok) this.say(at, this.sentenceOf(res));
      return res;
    } catch (err) {
      if (!this.left) {
        this.answered.emit();
        this.say(at, err instanceof Error ? err.message : String(err));
      }
      return null;
    } finally {
      this.busy.set(false);
    }
  }

  /** Like: one tap likes the post, a second takes the like back. The answer's number goes onto the screen. */
  protected async toggleLike(): Promise<void> {
    const postId = this.postId();
    const res = await this.act('like', () => (this.liked() ? this.api.unlikeSitePost(postId) : this.api.likeSitePost(postId)));
    if (res?.ok) {
      this.liked.set(res.body.liked);
      this.likes.set(res.body.likes);
    }
  }

  /** Comments: opens the comments under the post and reads them afresh, or closes them. The stickers' list is asked for at the first opening of this login, as a chat does. */
  protected toggle(): void {
    if (this.open()) {
      this.open.set(false);
      this.showStickers.set(false);
      return;
    }
    this.open.set(true);
    void this.stickers.load();
    void this.load(false);
  }

  /** One comment of an answer as the thread draws it: a copy, with its text opened when it came as ciphertext. */
  private async shown(comment: SiteCommentItem): Promise<ShownComment> {
    const text = comment.sealed !== undefined ? await this.siteKeys.openText(this.siteId(), comment.sealed) : (comment.body ?? null);
    return { commentId: comment.commentId, seq: comment.seq, replyTo: comment.replyTo, createdAt: comment.createdAt, from: comment.from, text, sticker: text === null ? null : stickerNamed(text) };
  }

  /** The comments of an answer as threads: each comment that answers none, in the answer's order, with the replies that name it. A reply that this pod deleted or took down is left out; a comment that it removed is left out by `standing`, once the answer's comments have been counted. */
  private async threadsOf(comments: SiteCommentItem[]): Promise<Thread[]> {
    const shown = await Promise.all(comments.map((comment) => this.shown(comment)));
    return shown.filter((comment) => comment.replyTo === null).map((top) => ({ top, replies: shown.filter((reply) => reply.replyTo === top.commentId && !this.removedIds.has(reply.commentId)) }));
  }

  /** The threads of an answer without the comments that this pod deleted or took down: a read that began before may bring one once more. */
  private standing(threads: Thread[]): Thread[] {
    return threads.filter((thread) => !this.removedIds.has(thread.top.commentId));
  }

  /**
   * One read of comments. It takes its turn after every read that was
   * asked for before it, so no read is lost and none overtakes another:
   * what a later read brings is never older than what an earlier one
   * brought. `ask` asks the masterpod, when the read's turn has come, and
   * `place` puts a good answer's comments onto the screen; the answer's
   * `total` is the number beside Comments. A read that fails says why at
   * `at`, with the button Retry there, which asks for the same read once
   * more; with `said`, after a comment of this pod's own, the line is
   * that sentence instead, at every try. A read that got no answer in
   * SITE_COMMENTS_READ_TIMEOUT_MS has failed in this way too. A read
   * that is refused for good, for a pod that no longer follows or a post
   * that is gone, says so and has no Retry. A good read takes the line
   * of its place away, and the page is told of it. A `quiet` read, under
   * the post of a running live stream, takes its turn as every read
   * does, but the buttons do not wait for it, and when it fails nothing
   * is said.
   */
  private read(at: string, said: string | null, ask: () => Promise<CommentsAnswer>, place: (answer: Thread[]) => void, quiet = false): Promise<void> {
    if (!quiet) {
      this.waiting += 1;
      this.loading.set(true);
    }
    const fail = (reason: string, forGood = false): void => {
      this.say(at, forGood ? reason : (said ?? reason));
      if (forGood) {
        this.noRetry(at);
        return;
      }
      this.failed.set(at, () => void this.read(at, said, ask, place));
      this.retries.set(new Set(this.failed.keys()));
    };
    const run = async (): Promise<void> => {
      try {
        if (this.left) return;
        const res = await ask();
        const answer = res.ok ? await this.threadsOf(res.body.comments) : [];
        if (this.left) return;
        if (!res.ok) {
          // A pod that no longer follows, and a post that is gone: asking once more brings the same.
          if (!quiet) fail(this.sentenceOf(res), ['not a follower', 'post not found'].includes(refusalOf(res) ?? ''));
          return;
        }
        this.say(at, null);
        place(answer);
        this.count.set(res.body.total);
        this.loaded.set(true);
        // A quiet read, which the page makes by itself while a live stream runs, is no answer of a button: the page's own read of its list goes on as it was.
        if (!quiet) this.answered.emit();
      } catch (err) {
        if (!this.left && !quiet) fail(err instanceof Error ? err.message : String(err));
      } finally {
        if (!quiet) {
          this.waiting -= 1;
          if (this.waiting === 0) this.loading.set(false);
        }
      }
    };
    this.chain = this.chain.then(run);
    return this.chain;
  }

  /**
   * The newest comments, from the masterpod. One comment more than a page
   * is asked for and not drawn: when it comes, comments stand below the
   * page. At an opening the page takes the place of everything that stood
   * there. After this pod's own comment, after a delete and at a read of
   * the page (`keepOlder`) it takes the place of the newest comments on
   * the screen, and older ones on the screen stay under it, but only
   * when the two parts touch: comments stand below the page, and one of
   * the page's comments stood on the screen already. When none stands
   * below the page, the page holds every comment there is, so whatever
   * else stands on the screen is gone. And when none of the page's
   * comments stood on the screen, more than a page of new ones has come,
   * and comments between the two parts would be passed over: the older
   * ones leave, and Show older comments brings them again. Show older
   * comments stands while comments stand below the page; where older
   * ones stayed on the screen it stays as it was, since what is below
   * those was not read.
   *
   * A good read of the newest comments also makes up for the reads that
   * failed under the comment box, under the comments and in the comments
   * that it brought: their lines go. And it settles a comment whose
   * answer did not come, when it was asked for after that: it is that
   * comment's own read, or that one has failed already. The warning
   * goes and the send button is on again; and when the read brought a
   * comment of this pod with that text and a higher running number than
   * the screen held when it was sent, the comment went through, so the
   * box is emptied. A read that was asked for while the comment was
   * still on its way may not hold it, and settles nothing.
   */
  private load(keepOlder: boolean, at = 'list', said: string | null = null, quiet = false): Promise<void> {
    return this.read(
      at,
      said,
      () => this.api.listSiteComments(this.postId(), { limit: SITE_COMMENTS_PAGE + 1 }, quiet),
      (answer) => {
        const before = this.threads();
        const below = answer.length > SITE_COMMENTS_PAGE;
        const fresh = this.standing(answer.slice(0, SITE_COMMENTS_PAGE));
        const oldest = fresh.at(-1)?.top.seq;
        const touches = fresh.some((thread) => before.some((one) => one.top.commentId === thread.top.commentId));
        const kept = keepOlder && below && touches && oldest !== undefined ? before.filter((thread) => thread.top.seq < oldest && !this.missing().has(thread.top.commentId)) : [];
        this.threads.set([...fresh, ...kept]);
        if (kept.length === 0) this.more.set(below);
        const after = at === 'box' || this.failed.has('box');
        this.madeUp(['box', 'list']);
        for (const thread of fresh) this.settled(thread, false);
        if (after && this.unsure()) {
          const sent = this.unseenText;
          this.unsure.set(false);
          this.unseenText = null;
          if (sent !== null && this.text().trim() === sent && fresh.some((thread) => thread.top.from.anopodId === this.session.anopodId() && thread.top.text === sent && thread.top.seq > this.unseenAfter)) this.text.set('');
        }
      },
      quiet,
    );
  }

  /** Show older comments: the next SITE_COMMENTS_PAGE below the oldest one on the screen, added under the comments that are there. One more is asked for and not drawn: the button stays when it comes. With no comment on the screen the newest are read. What a comment that comes this way settles is said at `settled`. */
  protected loadOlder(): Promise<void> {
    const pageBelow = (): number | undefined => this.threads().at(-1)?.top.seq;
    return this.read(
      'list',
      null,
      () => {
        const before = pageBelow();
        return this.api.listSiteComments(this.postId(), before === undefined ? { limit: SITE_COMMENTS_PAGE + 1 } : { before, limit: SITE_COMMENTS_PAGE + 1 });
      },
      (answer) => {
        const there = new Set(this.threads().map((thread) => thread.top.commentId));
        const older = this.standing(answer.slice(0, SITE_COMMENTS_PAGE)).filter((thread) => !there.has(thread.top.commentId));
        this.threads.update((list) => [...list, ...older]);
        this.more.set(answer.length > SITE_COMMENTS_PAGE);
        for (const thread of older) this.settled(thread, false);
      },
    );
  }

  /**
   * One comment with the replies under it, read again after this pod's
   * reply to it: they take the place of that thread on the screen. The
   * comment can be an older one, which a read of the newest comments
   * would not hold. The masterpod is asked for the one comment at or
   * below that comment's running number; when another one comes, the
   * comment is gone, and it leaves the screen with its reply box. What
   * a good read settles is said at `settled`.
   */
  private loadThread(top: ShownComment, at: string, said: string | null): Promise<void> {
    return this.read(
      at,
      said,
      () => this.api.listSiteComments(this.postId(), { before: top.seq + 1, limit: 1 }),
      (answer) => {
        const thread = this.standing(answer).find((one) => one.top.commentId === top.commentId);
        this.threads.update((list) => (thread ? list.map((one) => (one.top.commentId === top.commentId ? thread : one)) : list.filter((one) => one.top.commentId !== top.commentId)));
        if (thread) {
          this.settled(thread, at === `reply:${top.commentId}`);
          return;
        }
        if (this.replying() === top.commentId) this.cancelReply();
        this.endReplyWait(top.commentId);
      },
    );
  }

  /**
   * One comment has come with the replies under it. The reads of it that
   * failed are made up for: their lines go, in the comment and in its
   * reply box. And a reply to it whose answer did not come is settled,
   * when this read was asked for after that (`own`: it is that reply's
   * own read; or that one has failed already): the warning goes and the
   * reply box's button is on again; and when the read brought a reply of
   * this pod with that text and a higher running number than the replies
   * on the screen had when it was sent, the reply went through, so its
   * box closes.
   */
  private settled(thread: Thread, own: boolean): void {
    const id = thread.top.commentId;
    const after = own || this.failed.has(`reply:${id}`);
    this.madeUp([id, `reply:${id}`]);
    if (!after || this.unsureReply() !== id) return;
    const sent = this.unseenReply;
    this.endReplyWait(id);
    if (sent !== null && this.replying() === id && this.replyText().trim() === sent && thread.replies.some((reply) => reply.from.anopodId === this.session.anopodId() && reply.text === sent && reply.seq > this.unseenReplyAfter)) this.replying.set(null);
  }

  /** The reply box's button of that comment waits no longer: its replies were read, or the comment is gone. */
  private endReplyWait(id: string): void {
    if (this.unsureReply() !== id) return;
    this.unsureReply.set(null);
    this.unseenReply = null;
  }

  /**
   * The number beside Comments, asked of the masterpod with nothing on
   * the screen changed: after a reply found its comment gone, the number
   * is one too high, and a read of the comments would take the marked
   * comment away before the person has read why it has no buttons. It
   * takes its turn among the reads, so that it never writes a number of
   * before over a later read's.
   */
  private recount(): void {
    this.chain = this.chain.then(async () => {
      try {
        if (this.left) return;
        const res = await this.api.listSiteComments(this.postId(), { limit: 1 }, true);
        if (res.ok && !this.left) this.count.set(res.body.total);
      } catch {
        // The number stays as it is until the next read.
      }
    });
  }

  /** Retry, at the line of a read that failed: that read is asked for once more. The line stays until the read has come back. */
  protected retry(at: string): void {
    const again = this.failed.get(at);
    if (again === undefined) return;
    this.noRetry(at);
    again();
  }

  /** A comment as it is sent: in the clear for a business's site, and for a personal site as ciphertext under the site's text key, which this wallet makes. */
  private async write(text: string, replyTo?: string): Promise<ApiResponse<{ commentId: string; seq: number; createdAt: string; comments: number }>> {
    const postId = this.postId();
    return this.personal() ? this.api.createSiteComment(postId, { sealed: await this.siteKeys.seal(this.siteId(), text) }, replyTo) : this.api.createSiteComment(postId, { body: text }, replyTo);
  }

  /**
   * The comment box's text is sent as a comment, or, with a sticker, the
   * sticker's code is, and the box stays as it is. A good answer empties
   * the box, when it still holds what was sent, and reads the newest
   * comments again, so the new one stands first with whatever others
   * wrote meanwhile; when that read fails, the line under the box says
   * that the comment was sent. A sticker that went through is noted as
   * sent lately, as in a chat. When no answer came, the comment may stand
   * all the same: the line under the box says so, the words stay in the
   * box, the send button waits, and the comments are read (load says
   * what a good read then does). Nothing is sent while a read of the
   * comments is on its way.
   */
  protected async send(sticker: Sticker | null = null): Promise<void> {
    const text = sticker ? stickerCode(sticker) : this.text().trim();
    if (text === '' || this.unsure() || this.loading()) return;
    const words = this.t().site;
    const after = this.threads()[0]?.top.seq ?? 0;
    const res = await this.act('box', () => this.write(text));
    if (res === null) return;
    if (!res.ok) {
      if (this.unseen(res)) {
        this.say('box', words.commentNotSeen);
        this.unsure.set(true);
        this.unseenText = text;
        this.unseenAfter = after;
        await this.load(true, 'box', words.commentNotSeen);
      }
      return;
    }
    this.count.set(res.body.comments);
    if (sticker) rememberSticker(sticker);
    else if (this.text().trim() === text) this.text.set('');
    await this.load(true, 'box', words.commentSentNotShown);
  }

  /** Reply, for the site's own pod: a box opens under that comment. A line of a reply box of before goes. When a reply to that comment got no answer and its replies have not been read since, they are read now, and the box's button waits for it. */
  protected startReply(comment: ShownComment): void {
    this.cancelReply();
    this.say(`reply:${comment.commentId}`, null);
    this.replyText.set('');
    this.replying.set(comment.commentId);
    if (this.unsureReply() === comment.commentId) void this.loadThread(comment, `reply:${comment.commentId}`, this.t().site.replyNotSeen);
  }

  /** Cancel in the reply box: the box closes, and its line goes with it. The wait for a reply whose answer did not come stays: Reply on that comment reads its replies before anything is sent again. */
  protected cancelReply(): void {
    const id = this.replying();
    if (id !== null) this.say(`reply:${id}`, null);
    this.replying.set(null);
  }

  /**
   * The reply box's text is sent as a reply to that comment. A good
   * answer closes the box, when it still holds what was sent, and reads
   * that comment with its replies again; when that read fails, a line
   * inside the comment says that the reply was sent. A reply to a
   * comment that is no longer there closes the box and leaves the
   * comment where it is, with a line that says so in the place of its
   * buttons, and the number beside Comments is asked for anew. When no
   * answer came, the line in the box says so, the words stay, the box's
   * button waits, and the comment's replies are read. Nothing is sent
   * while a read of the comments is on its way.
   */
  protected async sendReply(comment: ShownComment): Promise<void> {
    const id = comment.commentId;
    const text = this.replyText().trim();
    if (text === '' || this.unsureReply() === id || this.loading()) return;
    const words = this.t().site;
    const after = this.threads().find((thread) => thread.top.commentId === id)?.replies.at(-1)?.seq ?? 0;
    const res = await this.act(`reply:${id}`, () => this.write(text, id));
    if (res === null) return;
    if (!res.ok) {
      if (refusalOf(res) === 'comment not found') {
        this.say(`reply:${id}`, null);
        this.missing.update((set) => new Set(set).add(id));
        this.replying.set(null);
        this.recount();
      } else if (this.unseen(res)) {
        this.say(`reply:${id}`, words.replyNotSeen);
        this.unsureReply.set(id);
        this.unseenReply = text;
        this.unseenReplyAfter = after;
        await this.loadThread(comment, `reply:${id}`, words.replyNotSeen);
      }
      return;
    }
    this.count.set(res.body.comments);
    if (this.replying() === id && this.replyText().trim() === text) this.replying.set(null);
    await this.loadThread(comment, id, words.replySentNotShown);
  }

  /**
   * After a delete or a take-down: the comment leaves the screen, with
   * the replies under it, when the masterpod removed it, and when it says
   * that no such comment stands. Its lines go with it, and it is noted,
   * so that a read which began before does not bring it back. Then the
   * newest comments are read where the screen needs it: when the
   * masterpod gave no number, when a read is on its way, whose number
   * may be the one of before, and when no comment is left on the screen
   * though some stand.
   */
  private removed(comment: ShownComment, res: ApiResponse<{ comments: number }>): void {
    if (!res.ok && refusalOf(res) !== 'comment not found') return;
    this.say(comment.commentId, null);
    this.say(`reply:${comment.commentId}`, null);
    this.endReplyWait(comment.commentId);
    this.removedIds.add(comment.commentId);
    this.threads.update((list) => list.filter((thread) => thread.top.commentId !== comment.commentId).map((thread) => ({ top: thread.top, replies: thread.replies.filter((reply) => reply.commentId !== comment.commentId) })));
    if (this.replying() === comment.commentId) this.cancelReply();
    if (res.ok) this.count.set(res.body.comments);
    if (!res.ok || this.waiting > 0 || (this.threads().length === 0 && this.count() > 0)) void this.load(true);
  }

  /** Delete, for a comment's writer and for the site's own pod: the confirmation box first, which speaks of a comment or of a reply and says of somebody else's that its writer is not told, then /delete-site-comment. */
  protected async remove(comment: ShownComment): Promise<void> {
    const words = this.t().site;
    const reply = comment.replyTo !== null;
    const notes = [reply ? words.replyDeleteText : words.commentDeleteText];
    if (comment.from.anopodId !== this.session.anopodId()) notes.push(words.commentDeleteNotTold);
    const yes = await askConfirm(this.dialog, { title: reply ? words.replyDeleteTitle : words.commentDeleteTitle, lines: [], notes, confirmLabel: words.delete, danger: true });
    if (!yes) return;
    const res = await this.act(comment.commentId, () => this.api.deleteSiteComment(comment.commentId));
    if (res !== null) this.removed(comment, res);
  }

  /** Take down, in the moderator edition, on a business's site: the confirmation box first, which speaks of a comment or of a reply, then /take-down-site-comment. */
  protected async takeDown(comment: ShownComment): Promise<void> {
    const words = this.t().site;
    const reply = comment.replyTo !== null;
    const yes = await askConfirm(this.dialog, { title: reply ? words.replyTakeDownTitle : words.commentTakeDownTitle, lines: [], notes: [reply ? words.replyDeleteText : words.commentDeleteText, words.commentTakeDownText], confirmLabel: words.takeDown, danger: true });
    if (!yes) return;
    const res = await this.act(comment.commentId, () => this.api.takeDownSiteComment(comment.commentId));
    if (res !== null) this.removed(comment, res);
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
