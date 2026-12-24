import { NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatChipListboxChange, MatChipsModule } from '@angular/material/chips';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { NavigationSkipped, NavigationSkippedCode, Router, RouterLink } from '@angular/router';
import { AvatarComponent } from '../components/avatar.component';
import { askConfirm } from '../components/confirm-dialog.component';
import { LivePostComponent } from '../components/live-post.component';
import { LockedPictureComponent } from '../components/locked-picture.component';
import { PostVideoComponent } from '../components/post-video.component';
import { PostFeedbackComponent } from '../components/post-feedback.component';
import { ANOBOX_FOLDER_NAME_MAX_CHARS, ANOBOX_MARK_RESENDS, ANOBOX_PAGE } from '../constants';
import { LanguageService } from '../services/language.service';
import { LiveStatusService } from '../services/live-status.service';
import { ApiResponse, reasonOf } from '../services/log.service';
import { AnoBoxFolderItem, AnoBoxPostItem, MasterpodApiService, SiteKeyItem } from '../services/masterpod-api.service';
import { anoBoxCount } from '../services/navigation.service';
import { SessionService } from '../services/session.service';
import { SiteKeysService } from '../services/site-keys.service';
import { refusalOf, siteLink, sitePictureSrc } from '../sites';

/** The value of the list's first chip, the anoBox itself; every other chip's value is a folder's id, 64 hex characters. */
const ANOBOX = 'anobox';

/**
 * Which list the anoBox page had open when it was last left, and for which
 * pod: null for the anoBox itself, or a folder's id. Kept in the page's
 * memory alone. It is taken up when the browser itself brings the page
 * back, at a step back or a step forward, and at no other opening: a step
 * back from a post's site lands in the folder the person was reading,
 * while a tap on the menu's entry, on Home's tile or in Home's anoBox list
 * opens the anoBox itself, where the new posts are. Only the pod that left it
 * takes it up.
 */
let remembered: { anopodId: string; folder: string | null } | null = null;

/**
 * The anoBox (wallet spec 17; masterpod spec 42), at /anobox, in every
 * edition: where the posts of the sites a pod follows arrive. The page
 * says so first. Then a row of chips, the anoBox itself and the pod's own
 * folders, a folder with how many posts it holds when it holds any; under
 * the row New folder, and Rename and Delete folder with a folder open;
 * then the posts of the chip that is on, the newest first.
 *
 * The anoBox's own list is /list-anobox: what the followed sites wrote
 * since the pod began to follow each, ANOBOX_PAGE at a time, with Show
 * older. A list's first page is read when the page opens, when a chip is
 * tapped, by Refresh and by Show, and the folders are read beside it
 * each time; nothing is read on a timer. The posts that arrived since
 * the pod last opened its anoBox stand under "New" and the rest under
 * "Earlier", as on the Notifications page: the `seenSeq` of the first
 * read of the anoBox's own list is the line between them for as long as
 * the page is open. After a read that brought a post above the
 * masterpod's mark, the page sends /mark-anobox-seen by itself, and the
 * menu's number goes to what the answer says. A page that was left
 * before its list came sends no mark. A mark that got no answer is sent
 * again after the shell has read the status, ANOBOX_MARK_RESENDS times at
 * the most. While the page is open on the anoBox and the status, which
 * the shell reads every five seconds, says that posts arrived, a line
 * above the posts says how many, with Show, which reads the list again.
 * A tap on the menu's entry while a folder is on the screen shows the
 * anoBox itself.
 *
 * Since the live streams of the sites (the plan is
 * forclaude/live-streams-plan-1.md) one read is made that no tap asks
 * for: when the status names a running live stream of a followed site
 * whose post is not on the screen, the newest posts of the anoBox's own
 * list are read by the page itself, and the ones that are newer than
 * the newest post on the screen are put on top (loadNewest). A read that
 * did not bring the post is made again with a later status answer, three
 * times at the most for one live stream. The posts further down stay,
 * also the ones that Show older brought, and the mark follows as after
 * every read. A post that is a live stream's has the live
 * picture in it, or the words on how long it was live
 * (live-post.component). A post that has a video shows it where its
 * pictures would stand: the still picture with a play button and the
 * video's length (post-video.component).
 *
 * A post is drawn as on its site: the day, the text, the pictures, each
 * a plain picture tag by its address (sitePictureSrc), with the business
 * above it, its picture and name leading to its site, and "pending
 * anoCheck" or "anoChecked" as the masterpod says. Under each post:
 * Move to a folder, which opens a box in the post with the pod's folders
 * and a name for a new one; Back to the anoBox, in a folder, for a post
 * that can go back (one that cannot has a line that says why: its site
 * is no longer followed, or is followed anew since after the post; or
 * both reasons in one sentence, when the page learned it from a refusal);
 * Delete, which asks once and takes the post out of every list of this
 * pod for good, while the post stays on its site; and Unfollow, which
 * asks once and then takes the site's posts out of the anoBox, while the
 * ones in folders stay.
 *
 * The posts of a deleted folder go back to the anoBox. A post that cannot
 * go back is gone with its folder. The box says how many those are, by
 * the answer of a read of the folders that Delete folder makes for
 * itself.
 *
 * A chip's number is the masterpod's and never the page's own sum: the
 * folders are read again after every button that changed a folder or a
 * folder's posts. Two things keep the screen from showing what a slow
 * answer left behind. A read of a list that was on its way while a
 * button's answer came is made again (the count `answers`, as on a
 * site's page). And a button changes the list on the screen by itself
 * only when that list is still the one it was pressed on; when another
 * list came onto the screen meanwhile, that list is read again instead.
 *
 * A refusal of a post's own button is drawn inside that post. The reason
 * of a list that could not be read stands above Show older and Refresh
 * when one of those two was pressed, and under the chips for every other
 * read: Show, a chip, the page's own first read, and a read that the
 * page makes by itself after a button. A post that is gone on its site
 * when its button is pressed (404) leaves the screen.
 *
 * Since the personal sites (wallet spec 19; masterpod spec 43.6) a
 * followed site can be a person's own, and its posts arrive here among
 * the businesses', in the one order. Such a post comes encrypted, and
 * the list brings this pod's wrapped copy of the site's secret with it:
 * right after a list came, site-keys.service opens the copies and puts
 * each post's text into the post, before the page looks at the answer
 * any further. Its pictures are drawn by locked-picture.component. Above
 * it stand the person's picture and name, which lead to the personal
 * site's own page, and "Personal site" in the place of the anoCheck
 * word. A post that this wallet could not open says so. A post of a
 * personal site that the pod no longer follows can still lie in a
 * folder: the masterpod then hands it out without its text and its
 * pictures, and the page says that it cannot be opened any more.
 *
 * Since the likes and comments (wallet spec 20; masterpod spec 44) a
 * post that this pod can open has Like and Comments under its buttons,
 * drawn by post-feedback.component with the three values that the list
 * brings, as on the post's own site. A post that came locked has
 * neither, and so has a personal site's post while this wallet does not
 * hold that site's keys.
 */
@Component({
  selector: 'app-anobox-page',
  imports: [NgTemplateOutlet, FormsModule, RouterLink, MatButtonModule, MatChipsModule, MatFormFieldModule, MatInputModule, AvatarComponent, LivePostComponent, LockedPictureComponent, PostFeedbackComponent, PostVideoComponent],
  template: `
    <section class="page">
      <header class="head">
        <h1>{{ t().anobox.title }}</h1>
        <p class="what">{{ t().anobox.what }}</p>
      </header>
      <div class="chips" #chips>
        <mat-chip-listbox [attr.aria-label]="t().anobox.folders" [value]="folder() ?? anobox" (change)="viewChanged($event)">
          <mat-chip-option [value]="anobox">{{ t().anobox.title }}</mat-chip-option>
          @for (one of folders(); track one.folderId) {
            <mat-chip-option [value]="one.folderId">{{ one.name }}@if (one.posts > 0) { · {{ one.posts }} }</mat-chip-option>
          }
        </mat-chip-listbox>
      </div>
      @if (foldersUnread()) {
        <p class="error note">{{ t().anobox.foldersUnread }}</p>
      }
      @if (naming() === null) {
        <div class="buttons bar">
          <button mat-button type="button" (click)="openName('new')" [disabled]="busy()">{{ t().anobox.newFolder }}</button>
          @if (current(); as open) {
            <button mat-button type="button" (click)="openName('rename')" [disabled]="busy()">{{ t().anobox.rename }}</button>
            <button mat-button type="button" (click)="deleteFolder(open)" [disabled]="busy()">{{ t().anobox.deleteFolder }}</button>
          }
        </div>
      }
      @if (naming(); as mode) {
        <div class="box bar">
          <mat-form-field appearance="outline" class="wide" subscriptSizing="dynamic">
            <mat-label>{{ t().anobox.folderName }}</mat-label>
            <input matInput name="folder" [maxlength]="nameMax" [ngModel]="nameText()" (ngModelChange)="nameText.set($event)" autocomplete="off" />
          </mat-form-field>
          <div class="buttons">
            <button mat-flat-button type="button" (click)="saveName(mode)" [disabled]="busy() || !nameText().trim()">{{ mode === 'new' ? t().anobox.create : t().common.save }}</button>
            <button mat-button type="button" (click)="naming.set(null)" [disabled]="busy()">{{ t().common.cancel }}</button>
          </div>
          @if (nameError(); as text) {
            <p class="error">{{ text }}</p>
          }
        </div>
      }
      @if (error(); as text) {
        <p class="error note">{{ text }}</p>
      }
      @if (noChatKeys()) {
        <p class="error note">{{ t().common.noChatKeysUnlock }}</p>
      }
      @if (listError(); as failed) {
        @if (failed.at === 'top') {
          <p class="error note">{{ failed.text }}</p>
        }
      }
      @if (arrived() > 0) {
        <p class="arrived">
          <span>{{ t().anobox.arrived(count(arrived())) }}</span>
          <button mat-stroked-button type="button" (click)="load('top')">{{ t().anobox.show }}</button>
        </p>
      }
      @if (freshPosts().length > 0) {
        <h2 class="part">{{ t().notifications.fresh }}</h2>
      }
      @for (post of freshPosts(); track post.postId) {
        <ng-container *ngTemplateOutlet="one; context: { $implicit: post }" />
      }
      @if (freshPosts().length > 0 && earlierPosts().length > 0) {
        <h2 class="part">{{ t().notifications.earlier }}</h2>
      }
      @for (post of earlierPosts(); track post.postId) {
        <ng-container *ngTemplateOutlet="one; context: { $implicit: post }" />
      }
      @if (posts().length === 0 && loaded() && !more()) {
        @if (folder() === null) {
          <p class="muted note">{{ t().anobox.none }}</p>
          <a mat-stroked-button class="link" routerLink="/sites">{{ t().anobox.toSites }}</a>
        } @else {
          <p class="muted note">{{ t().anobox.noneInFolder }}</p>
        }
      }
      @if (listError(); as failed) {
        @if (failed.at === 'foot') {
          <p class="error note">{{ failed.text }}</p>
        }
      }
      <div class="buttons foot">
        @if (more()) {
          <button mat-button type="button" (click)="loadOlder()" [disabled]="loading()">{{ t().site.showOlder }}</button>
        }
        <button mat-button type="button" (click)="load('foot')" [disabled]="loading()">{{ t().common.refresh }}</button>
      </div>
    </section>

    <ng-template #one let-post>
      <article class="post">
        <a class="who" [routerLink]="link(post.site)">
          <app-avatar [anopodId]="post.site.anopodId" [username]="post.site.username" [size]="40" />
          <span class="texts">
            <span class="name">{{ post.site.name }}</span>
            <span class="line">
              @if (post.site.anoCheck) {
                <span class="check" [class.checked]="post.site.anoCheck === 'checked'">{{ post.site.anoCheck === 'checked' ? t().sites.checked : t().sites.pending }}</span>
                ·
              } @else if (post.site.kind === 'personal') {
                <span class="check">{{ t().sites.personal }}</span>
                ·
              }
              {{ lang.dateTime(post.createdAt) }}@if (post.editedAt) { · {{ t().site.edited }} }
            </span>
          </span>
        </a>
        @if (post.locked) {
          <p class="muted small">{{ t().anobox.locked }}</p>
        } @else if (post.unreadable) {
          <p class="muted small">{{ t().site.cannotRead }}</p>
        } @else if (post.body) {
          <p class="text">{{ post.body }}</p>
        }
        @if (post.liveStream; as live) {
          <app-live-post [live]="live" [siteId]="post.site.anopodId" [siteName]="post.site.name" [username]="post.site.username" [personal]="post.site.kind === 'personal'" [postId]="post.postId" />
        }
        @if (post.video; as video) {
          <div class="video"><app-post-video [video]="video" [siteId]="post.site.anopodId" [personal]="post.site.kind === 'personal'" [again]="round()" /></div>
        }
        @if (post.pictures.length > 0) {
          <div class="pictures" [class.single]="post.pictures.length === 1">
            @for (picture of post.pictures; track picture.number) {
              @if (post.site.kind === 'personal') {
                <app-locked-picture [siteId]="post.site.anopodId" [postId]="post.postId" [number]="picture.number" [width]="picture.width" [height]="picture.height" [alt]="t().site.picture(picture.number)" [again]="round()" />
              } @else if (failed().has(src(post.postId, picture.number))) {
                <p class="missing">{{ t().site.pictureFailed }}</p>
              } @else {
                <img [src]="src(post.postId, picture.number)" [attr.width]="picture.width" [attr.height]="picture.height" loading="lazy" [alt]="t().site.picture(picture.number)" (error)="pictureFailed(src(post.postId, picture.number))" />
              }
            }
          </div>
        }
        @if (folder() !== null && !post.locked) {
          @if (noWhy().has(post.postId)) {
            <p class="muted small">{{ t().anobox.cannotGoBack }}</p>
          } @else if (!post.site.following) {
            <p class="muted small">{{ t().anobox.notFollowed }}</p>
          } @else if (!post.canGoBack) {
            <p class="muted small">{{ t().anobox.beforeFollow }}</p>
          }
        }
        @if (moving() === post.postId) {
          <div class="box">
            <p class="where">{{ t().anobox.moveWhere }}</p>
            @if (otherFolders().length > 0) {
              <div class="buttons targets">
                @for (target of otherFolders(); track target.folderId) {
                  <button mat-stroked-button type="button" (click)="moveTo(post, target.folderId)" [disabled]="busy()">{{ target.name }}</button>
                }
              </div>
            } @else if (foldersUnread()) {
              <p class="muted small">{{ t().anobox.foldersUnread }}</p>
            } @else if (foldersKnown()) {
              <p class="muted small">{{ folders().length === 0 ? t().anobox.noFolderYet : t().anobox.noOtherFolder }}</p>
            }
            <mat-form-field appearance="outline" class="wide" subscriptSizing="dynamic">
              <mat-label>{{ t().anobox.newFolderName }}</mat-label>
              <input matInput name="newFolder" [maxlength]="nameMax" [ngModel]="moveName()" (ngModelChange)="moveName.set($event)" autocomplete="off" />
            </mat-form-field>
            <div class="buttons">
              <button mat-flat-button type="button" (click)="createAndMove(post)" [disabled]="busy() || !moveName().trim()">{{ t().anobox.createAndMove }}</button>
              <button mat-button type="button" (click)="moving.set(null)" [disabled]="busy()">{{ t().common.cancel }}</button>
            </div>
          </div>
        }
        @if (actionError(); as refused) {
          @if (refused.postId === post.postId) {
            <p class="error">{{ refused.text }}</p>
          }
        }
        @if (moving() !== post.postId) {
          <div class="buttons">
            <button mat-button type="button" (click)="openMove(post)" [disabled]="busy()">{{ t().anobox.move }}</button>
            @if (folder() !== null && post.canGoBack) {
              <button mat-button type="button" (click)="moveTo(post, null)" [disabled]="busy()">{{ t().anobox.back }}</button>
            }
            <button mat-button type="button" (click)="remove(post)" [disabled]="busy()">{{ t().anobox.delete }}</button>
            @if (post.site.following) {
              <button mat-button type="button" (click)="unfollow(post)" [disabled]="busy()">{{ t().site.unfollow }}</button>
            }
          </div>
        }
        @if (feedbackFor(post)) {
          <app-post-feedback [postId]="post.postId" [siteId]="post.site.anopodId" [personal]="post.site.kind === 'personal'" [likesAt]="post.likes" [commentsAt]="post.comments ?? 0" [likedAt]="post.liked ?? false" [listed]="listed()" [liveStreamId]="post.liveStream?.liveStreamId ?? null" (answered)="feedbackAnswered()" />
        }
      </article>
    </ng-template>
  `,
  styles: `
    :host { display: block; max-width: 720px; margin: 0 auto; }
    .page { border: 1px solid var(--mat-sys-outline-variant); border-radius: 12px; overflow: hidden; background: var(--mat-sys-surface); }
    .head { padding: 12px 16px 4px; }
    h1 { font-size: 1.25rem; font-weight: 500; margin: 0; }
    .what { margin: 4px 0 8px; color: var(--mat-sys-on-surface-variant); }
    .chips { display: flex; align-items: center; gap: 8px; overflow-x: auto; padding: 4px 16px 8px; scrollbar-width: none; }
    .chips > * { flex: none; }
    .bar { margin: 0 16px 8px; }
    .part { font-size: 13px; font-weight: 500; color: var(--mat-sys-on-surface-variant); margin: 0; padding: 12px 16px 4px; }
    .arrived { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin: 0 16px 8px; padding: 8px 12px; border-radius: 8px; background: var(--mat-sys-primary-container); color: var(--mat-sys-on-primary-container); }
    .post { border-top: 1px solid var(--mat-sys-outline-variant); padding: 12px 16px 4px; }
    .who { display: flex; align-items: center; gap: 12px; color: inherit; text-decoration: none; }
    .texts { min-width: 0; display: flex; flex-direction: column; }
    .name { font-weight: 500; overflow-wrap: anywhere; }
    .line { font-size: 12px; color: var(--mat-sys-on-surface-variant); }
    .check { font-weight: 500; }
    .check.checked { color: var(--mat-sys-primary); }
    .text { white-space: pre-wrap; overflow-wrap: anywhere; margin: 8px 0; }
    .video { margin: 8px 0; }
    .pictures { display: grid; grid-template-columns: repeat(2, 1fr); align-items: start; gap: 4px; margin: 8px 0; }
    .pictures.single { grid-template-columns: 1fr; }
    .pictures img { width: 100%; height: auto; max-height: min(720px, 70vh); object-fit: contain; display: block; border-radius: 8px; background: var(--mat-sys-surface-container); }
    .missing { margin: 0; padding: 12px; border-radius: 8px; font-size: 13px; background: var(--mat-sys-surface-container); color: var(--mat-sys-on-surface-variant); }
    .box { margin-top: 8px; padding: 12px; border-radius: 12px; background: var(--mat-sys-surface-container); }
    .box.bar { margin-top: 0; }
    .where { margin: 0 0 8px; font-weight: 500; }
    .wide { width: 100%; margin-top: 8px; }
    .buttons { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 8px 0; }
    .buttons.bar { margin: 0 16px 8px; }
    .targets { max-height: 216px; overflow-y: auto; }
    .foot { padding: 4px 16px 8px; margin: 0; border-top: 1px solid var(--mat-sys-outline-variant); }
    .note { padding: 8px 16px; margin: 0; }
    .link { margin: 0 16px 16px; }
    .small { font-size: 13px; margin: 4px 0; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
  `,
})
export class AnoBoxPage {
  private readonly session = inject(SessionService);
  private readonly api = inject(MasterpodApiService);
  private readonly siteKeys = inject(SiteKeysService);
  private readonly dialog = inject(MatDialog);
  private readonly liveStatus = inject(LiveStatusService);
  private readonly injector = inject(Injector);
  protected readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  protected readonly anobox = ANOBOX;
  protected readonly nameMax = ANOBOX_FOLDER_NAME_MAX_CHARS;
  /** Where the site above a post leads: a business's site or a personal site's own page (../sites). */
  protected readonly link = siteLink;
  /** The reads of a list's first page counted: a personal site's picture that failed is asked for again at the next one (locked-picture.component's `again`). */
  protected readonly round = signal(0);

  /** The row of chips, which scrolls sideways. */
  private readonly chipsRow = viewChild<ElementRef<HTMLElement>>('chips');

  /** The folder whose posts are on the screen, by its id; null for the anoBox itself. */
  protected readonly folder = signal<string | null>(null);
  /** The pod's folders, as the masterpod orders them and with the masterpod's numbers. */
  protected readonly folders = signal<AnoBoxFolderItem[]>([]);
  /** The last read of the folders failed: the chips may be behind, and the page says so, instead of "You have no folder yet". */
  protected readonly foldersUnread = signal(false);
  /** A read of the folders has come back: only then can the page say "You have no folder yet". */
  protected readonly foldersKnown = signal(false);
  /** The posts on the screen, the newest first. */
  protected readonly posts = signal<AnoBoxPostItem[]>([]);
  /** A read of the posts has come back, so the line for an empty list may show. */
  protected readonly loaded = signal(false);
  /** The last read came back full, so older posts may be there. */
  protected readonly more = signal(false);
  protected readonly loading = signal(false);
  /** The reason of a folder's button that failed, drawn under the chips until the next read or the next button. */
  protected readonly error = signal<string | null>(null);
  /** The reason of a read of a list that failed, and where it is drawn: above Show older and Refresh ('foot') when one of those two was pressed, and under the chips ('top') for every other read. */
  protected readonly listError = signal<{ text: string; at: 'top' | 'foot' } | null>(null);
  /** The addresses of the pictures that could not be fetched: each has a line of words in its place. A read of the list empties it. */
  protected readonly failed = signal<ReadonlySet<string>>(new Set());
  /** A button's call is on its way: the page's other buttons wait. */
  protected readonly busy = signal(false);
  /** The refusal of a post's own button, drawn inside that post. */
  protected readonly actionError = signal<{ postId: string; text: string } | null>(null);
  /** The posts that the masterpod refused to move back, by their ids: the page knows that such a post cannot go back and not which of the two reasons holds, so until the next read it draws the one sentence that names both, in the place of the post's own line. */
  protected readonly noWhy = signal<ReadonlySet<string>>(new Set());
  /** The post whose box "Move this post to" is open, by its id, and the name in that box for a new folder. */
  protected readonly moving = signal<string | null>(null);
  protected readonly moveName = signal('');
  /** The name box under the chips: for a new folder, for the open folder's new name, or closed; its text and its refusal. */
  protected readonly naming = signal<'new' | 'rename' | null>(null);
  protected readonly nameText = signal('');
  protected readonly nameError = signal<string | null>(null);
  /** The masterpod's mark as the page's first read of the anoBox's own list found it: a post with a higher number arrived since the pod last opened its anoBox, and stands under "New" for as long as the page is open. Null until that read. */
  private readonly freshFrom = signal<number | null>(null);
  /** A mark is on its way: the line "new posts have arrived" waits for its answer. */
  private readonly marking = signal(false);
  /** The last mark got no good answer: the status's number may then still count posts that stand on the screen, so the line "new posts have arrived" is not drawn until a mark is answered. */
  private readonly markFailed = signal(false);
  /** The number of a mark that got no answer and is sent again after the shell has read the status; null when none is to be sent again. And how many times it has been sent again: ANOBOX_MARK_RESENDS at the most. */
  private pendingMark: number | null = null;
  private markResends = 0;
  /** The marks counted, so only the answer of the latest one is taken. */
  private marks = 0;
  /** The reads of a list counted, so an answer for a list that the page has left is dropped; and the reads of the folders, so an older answer never lands on a newer one. */
  private reads = 0;
  private folderReads = 0;
  /** How many answers of the page's buttons have come. A read of a list that began before the latest of them may hold what was there before it, and is made again. */
  private answers = 0;
  /** How many reads of the list of posts the page has drawn. What stands under a post (post-feedback.component) takes the post's three values anew at each of them, also when a read brings the values of the read before. */
  protected readonly listed = signal(0);
  /** The page was left: no read begins any more, an answer that comes afterwards changes nothing on it, and no mark is sent for it. */
  private left = false;
  /** The page opened on a folder of the last time: when its chips have come, the row is moved so that the folder's chip is in sight. */
  private showOpenChip = false;
  /** The running number of the oldest post that was read: where Show older goes on. */
  private oldestSeq: number | null = null;

  /** The open folder, or null while the anoBox itself is on the screen. */
  protected readonly current = computed(() => this.folders().find((one) => one.folderId === this.folder()) ?? null);
  /** The folders a post of this list can be moved into: all but the open one. */
  protected readonly otherFolders = computed(() => this.folders().filter((one) => one.folderId !== this.folder()));
  /** The posts of the anoBox's own list that arrived since the pod last opened it; none in a folder. */
  protected readonly freshPosts = computed(() => {
    const from = this.freshFrom();
    return this.folder() === null && from !== null ? this.posts().filter((post) => post.seq > from) : [];
  });
  /** Every other post on the screen. */
  protected readonly earlierPosts = computed(() => {
    const fresh = new Set(this.freshPosts().map((post) => post.postId));
    return this.posts().filter((post) => !fresh.has(post.postId));
  });
  /** A post of a personal site could not be read, and this tab holds no chat keys: then that is why, and the page says what to do (wallet spec 19). */
  protected readonly noChatKeys = computed(() => !this.session.hasChatKeys() && this.posts().some((post) => post.unreadable === true));
  /** How many posts arrived since this page's last mark, by the status that the shell reads every five seconds, while the anoBox's own list is on the screen; 0 in a folder, while a read or a mark is on its way, while a mark is owed, and before the first read. */
  protected readonly arrived = computed(() => (this.folder() === null && this.loaded() && !this.loading() && !this.marking() && !this.markFailed() ? this.session.anoBoxNew() : 0));

  constructor() {
    // The list of the last time is taken up when the browser itself brings the page back, at a step back or forward (`remembered` above).
    const anopodId = this.session.anopodId();
    const router = inject(Router);
    const steppedBack = router.currentNavigation()?.trigger === 'popstate';
    if (steppedBack && remembered !== null && remembered.anopodId === anopodId && remembered.folder !== null) {
      this.folder.set(remembered.folder);
      this.showOpenChip = true;
    }
    inject(DestroyRef).onDestroy(() => {
      this.left = true;
      remembered = anopodId === null ? null : { anopodId, folder: this.folder() };
    });
    // A tap on the menu's entry while this page is open: the router skips a link to the address that is open already, and says so. With a folder on the screen the anoBox itself comes then, where the new posts are.
    router.events.pipe(takeUntilDestroyed()).subscribe((event) => {
      if (event instanceof NavigationSkipped && event.code === NavigationSkippedCode.IgnoredSameUrlNavigation && this.folder() !== null) this.open(null);
    });
    // A mark that got no answer is sent again after the shell has read the status, ANOBOX_MARK_RESENDS times at the most.
    effect(() => {
      this.session.status();
      untracked(() => {
        if (this.pendingMark !== null && !this.marking()) void this.mark(this.pendingMark, true);
      });
    });
    // The status names a running live stream of a followed site whose post is not on the screen: the newest posts of the anoBox's own list are read and put on top. It is looked at with every status answer; how often one live stream is read for is the status service's rule (mayRead).
    effect(() => {
      this.session.status();
      const live = this.liveStatus.live();
      const ready = this.folder() === null && this.loaded() && !this.loading();
      untracked(() => {
        if (!ready) return;
        const shown = new Set(this.posts().map((post) => post.liveStream?.liveStreamId));
        const missing = live.filter((one) => !shown.has(one.liveStreamId));
        // Every missing one is asked, so that each of them counts this read as one of its own.
        if (missing.filter((one) => this.liveStatus.mayRead(one.liveStreamId)).length > 0) void this.loadNewest();
      });
    });
    void this.load('top');
  }

  /** The address of one picture of a post (../sites). */
  protected src(postId: string, number: number): string {
    return sitePictureSrc(postId, number);
  }

  /** A picture tag could not fetch its picture: a line of words takes its place until the next read of the list. */
  protected pictureFailed(address: string): void {
    this.failed.update((set) => new Set(set).add(address));
  }

  /** True for a post that has Like and Comments under it (wallet spec 20): one that this pod can open, with the three values of the list. A post that came locked has none, a masterpod of before sends none, and a personal site's comments cannot be read or written while this wallet does not hold that site's keys. */
  protected feedbackFor(post: AnoBoxPostItem): boolean {
    return !post.locked && post.likes !== undefined && (post.site.kind !== 'personal' || this.siteKeys.has(post.site.anopodId));
  }

  /** An answer of a button under a post has come (post-feedback.component). It counts as an answer of one of the page's own buttons, so a read of the list that was on its way, and that may hold the post's three values of before, is made again. */
  protected feedbackAnswered(): void {
    this.answers += 1;
  }

  /** The number of new posts as the menu draws it: itself, or "99+". */
  protected count(anoBoxNew: number): number | string {
    return anoBoxCount(anoBoxNew);
  }

  /** A tap on a chip: that list is read. A tap on the chip that is on takes it off in Material's list, which then names none: the chip is set on again, and nothing else happens. */
  protected viewChanged(event: MatChipListboxChange): void {
    const value = event.value as string | undefined;
    if (value === undefined) {
      event.source.value = this.folder() ?? ANOBOX;
      return;
    }
    this.open(value === ANOBOX ? null : value);
  }

  /** Another list comes onto the screen: the anoBox itself for null, or a folder. With the anoBox the row of chips goes back to its start, where that chip is. */
  private open(folderId: string | null): void {
    this.folder.set(folderId);
    this.posts.set([]);
    this.loaded.set(false);
    this.more.set(false);
    this.oldestSeq = null;
    this.moving.set(null);
    this.naming.set(null);
    this.actionError.set(null);
    this.noWhy.set(new Set());
    if (folderId === null) this.chipsRow()?.nativeElement.scrollTo({ left: 0 });
    void this.load('top');
  }

  /**
   * The pod's folders and their numbers, from the masterpod: beside every
   * read of a list's first page, and after every button that changed a
   * folder or a folder's posts. Only the latest read's answer is put onto
   * the screen. When the open folder is no longer among them, the anoBox
   * itself comes onto the screen. A read that fails leaves the chips as
   * they were and sets `foldersUnread`.
   */
  private async loadFolders(): Promise<void> {
    await this.readFolders();
  }

  /**
   * One read of the folders, as loadFolders tells it, which also hands
   * its own answer back: the folders as the masterpod has them at this
   * read, or null when the read failed or the page was left. A caller
   * that has to go by the masterpod's numbers of this very moment, such
   * as Delete folder for its box, takes them from here and not from the
   * screen, which shows the latest read's answer and may get it from
   * another read.
   */
  private async readFolders(): Promise<AnoBoxFolderItem[] | null> {
    if (this.left) return null;
    const read = ++this.folderReads;
    let res: ApiResponse<{ folders: AnoBoxFolderItem[] }> | null = null;
    try {
      res = await this.api.listAnoBoxFolders(true);
    } catch {
      res = null;
    }
    if (this.left) return null;
    const folders = res !== null && res.ok ? res.body.folders : null;
    if (read !== this.folderReads) return folders;
    if (folders === null) {
      this.foldersUnread.set(true);
      return null;
    }
    this.foldersUnread.set(false);
    this.foldersKnown.set(true);
    this.folders.set(folders);
    const open = this.folder();
    if (open !== null && !folders.some((one) => one.folderId === open)) {
      this.open(null);
    } else if (open !== null && this.showOpenChip) {
      // The page opened on this folder: its chip, which may stand far to the right, is brought into sight once it is drawn.
      this.showOpenChip = false;
      const place = 1 + folders.findIndex((one) => one.folderId === open);
      afterNextRender(() => this.chipsRow()?.nativeElement.querySelectorAll('mat-chip-option')[place]?.scrollIntoView({ block: 'nearest', inline: 'center' }), { injector: this.injector });
    }
    return folders;
  }

  /**
   * The first ANOBOX_PAGE posts of the list on the screen, and the
   * folders beside them: when the page opens, at a chip, by Refresh and
   * by Show, and by the page itself after a button whose list is no
   * longer on the screen. `at` says where a reason is drawn when the read
   * fails: at the foot for Refresh, under the chips for every other one.
   * For the anoBox's own list the first answer's
   * `seenSeq` becomes the line between "New" and "Earlier", and a read
   * that brought a post above the masterpod's mark is followed by the
   * mark. When a button's answer came while the read was on its way, the
   * read is made again: it may hold the list of before that answer. A
   * folder that is gone (404) gives the anoBox itself.
   */
  protected async load(at: 'top' | 'foot'): Promise<void> {
    if (this.left) return;
    const read = ++this.reads;
    const folderId = this.folder();
    this.loading.set(true);
    this.listError.set(null);
    this.error.set(null);
    this.failed.set(new Set());
    this.round.update((n) => n + 1);
    try {
      let before: number;
      let res: ApiResponse<{ posts: AnoBoxPostItem[]; seenSeq: number; siteKeys: SiteKeyItem[] }>;
      let opened: AnoBoxPostItem[] = [];
      do {
        before = this.answers;
        void this.loadFolders();
        res = await this.api.listAnoBox({ ...(folderId === null ? {} : { folderId }), limit: ANOBOX_PAGE });
        // The texts of the personal sites' posts are opened here, as a part of the answer's coming: every check of the answer below holds for the opened posts too. They are opened into copies, and the answer itself stays as it came (site-keys.service says why).
        opened = res.ok ? await this.siteKeys.openPosts(res.body.posts, (post) => post.site.anopodId, res.body.siteKeys) : [];
        if (this.left || read !== this.reads) return;
      } while (before !== this.answers);
      if (!res.ok) {
        if (folderId !== null && res.status === 404) this.open(null);
        else this.listError.set({ text: reasonOf(res), at });
        return;
      }
      const { seenSeq } = res.body;
      const posts = opened;
      this.posts.set(posts);
      this.listed.update((n) => n + 1);
      this.loaded.set(true);
      this.more.set(posts.length >= ANOBOX_PAGE);
      this.oldestSeq = posts.at(-1)?.seq ?? null;
      this.noWhy.set(new Set());
      this.moving.update((id) => (id !== null && posts.some((post) => post.postId === id) ? id : null));
      if (folderId === null) {
        if (this.freshFrom() === null) this.freshFrom.set(seenSeq);
        if (posts.length > 0 && posts[0].seq > seenSeq) void this.mark(posts[0].seq);
      }
    } catch (err) {
      if (!this.left && read === this.reads) this.listError.set({ text: err instanceof Error ? err.message : String(err), at });
    } finally {
      if (read === this.reads) this.loading.set(false);
    }
  }

  /**
   * The newest posts of the anoBox's own list, read by the page itself
   * when a followed site has gone live: the first ANOBOX_PAGE posts, put
   * on top of the posts on the screen. A post that stands on the screen
   * takes the values that came, and the posts further down stay, also the
   * ones that Show older brought. The mark follows as after every read
   * of this list. When the screen holds no post, when none of the posts
   * that came stands on it, since more than a page of posts has arrived,
   * and when a button's answer came meanwhile, the list is read as Show
   * reads it. A read that fails says nothing: no tap asked for it, and
   * the line "new posts have arrived" with Show stands as before.
   */
  private async loadNewest(): Promise<void> {
    if (this.left || this.loading() || this.folder() !== null) return;
    if (this.posts().length === 0) return this.load('top');
    const read = this.reads;
    const answers = this.answers;
    let whole = false;
    this.loading.set(true);
    try {
      const res = await this.api.listAnoBox({ limit: ANOBOX_PAGE });
      const opened = res.ok ? await this.siteKeys.openPosts(res.body.posts, (post) => post.site.anopodId, res.body.siteKeys) : [];
      if (this.left || read !== this.reads || this.folder() !== null || !res.ok) return;
      const shown = new Set(this.posts().map((post) => post.postId));
      if (answers !== this.answers || !opened.some((post) => shown.has(post.postId))) {
        whole = true;
        return;
      }
      const came = new Map(opened.map((post) => [post.postId, post]));
      // New is what arrived after the newest post on the screen. A post that came and is older, as one that moved up into the first page because a post above it was deleted or moved into a folder, is not put on top.
      const newest = Math.max(...this.posts().map((post) => post.seq));
      this.posts.update((list) => [...opened.filter((post) => !shown.has(post.postId) && post.seq > newest), ...list.map((post) => came.get(post.postId) ?? post)]);
      // `listed` stays: a post that stands on the screen keeps what its own buttons have shown since, as a like of this pod.
      if (opened[0].seq > res.body.seenSeq) void this.mark(opened[0].seq);
    } catch {
      // Nothing is said: the next read brings the posts.
    } finally {
      if (read === this.reads) this.loading.set(false);
      if (whole) void this.load('top');
    }
  }

  /** Show older: the next ANOBOX_PAGE posts below the oldest one that was read, added under the posts on the screen. Made again when a button's answer came meanwhile, as the first read is. The folders are not read with it. */
  protected async loadOlder(): Promise<void> {
    const below = this.oldestSeq;
    if (this.left || this.loading() || below === null) return;
    const read = this.reads;
    const folderId = this.folder();
    this.loading.set(true);
    this.listError.set(null);
    try {
      let before: number;
      let res: ApiResponse<{ posts: AnoBoxPostItem[]; seenSeq: number; siteKeys: SiteKeyItem[] }>;
      let opened: AnoBoxPostItem[] = [];
      do {
        before = this.answers;
        res = await this.api.listAnoBox({ ...(folderId === null ? {} : { folderId }), before: below, limit: ANOBOX_PAGE });
        opened = res.ok ? await this.siteKeys.openPosts(res.body.posts, (post) => post.site.anopodId, res.body.siteKeys) : [];
        if (this.left || read !== this.reads) return;
      } while (before !== this.answers);
      if (res.ok) {
        const older = opened;
        const shown = new Set(this.posts().map((post) => post.postId));
        this.posts.update((list) => [...list, ...older.filter((post) => !shown.has(post.postId))]);
        this.more.set(older.length >= ANOBOX_PAGE);
        this.oldestSeq = older.at(-1)?.seq ?? below;
      } else if (folderId !== null && res.status === 404) {
        this.open(null);
      } else {
        this.listError.set({ text: reasonOf(res), at: 'foot' });
      }
    } catch (err) {
      if (!this.left && read === this.reads) this.listError.set({ text: err instanceof Error ? err.message : String(err), at: 'foot' });
    } finally {
      if (read === this.reads) this.loading.set(false);
    }
  }

  /**
   * /mark-anobox-seen up to the newest post on the screen: the masterpod
   * raises the pod's mark, and the menu's number becomes what the answer
   * says. While a mark has no good answer the page does not draw the
   * line "new posts have arrived": the status's number may still count
   * posts that stand on the screen. A mark that got no answer at all, or
   * an error of the server, is sent again after the shell has read the
   * status, ANOBOX_MARK_RESENDS times at the most (`resend` is true for
   * such a one); the masterpod may have written it, and then the shell's
   * next read brings the number. A mark that the masterpod refused is
   * not sent again. After that the next read of the anoBox's own list
   * marks anew. Only the latest mark's answer is taken.
   */
  private async mark(upTo: number, resend = false): Promise<void> {
    const me = this.session.anopodId();
    const run = ++this.marks;
    this.markResends = resend ? this.markResends + 1 : 0;
    this.marking.set(true);
    let answered = false;
    let refused = false;
    try {
      const res = await this.api.markAnoBoxSeen(upTo);
      if (run !== this.marks) return;
      answered = res.ok;
      refused = !res.ok && res.status >= 400 && res.status < 500;
      if (res.ok && this.session.anopodId() === me) this.session.putAnoBoxSeen(res.body.anoBoxNew);
    } catch {
      answered = false;
    } finally {
      if (run === this.marks) {
        this.pendingMark = answered || refused || this.markResends >= ANOBOX_MARK_RESENDS ? null : upTo;
        this.markFailed.set(!answered);
        this.marking.set(false);
      }
    }
  }

  /** Move to a folder on a post: the box opens in the post, with an empty name for a new folder. */
  protected openMove(post: AnoBoxPostItem): void {
    this.moveName.set('');
    this.actionError.set(null);
    this.moving.set(post.postId);
  }

  /** The post goes into a folder, or, with null, back to the anoBox: /move-anobox-post. It leaves the list on the screen. A post that cannot go back keeps its place, gets the line that says so with both reasons, and loses its button Back to the anoBox. */
  protected moveTo(post: AnoBoxPostItem, folderId: string | null): Promise<void> {
    return this.act(
      post,
      async () => {
        const res = await this.api.moveAnoBoxPost(post.postId, folderId);
        if (res.status === 409 && refusalOf(res) === 'post cannot go back') {
          // The masterpod does not say which of the two reasons holds, and the page may be behind: the post gets the one sentence that names both, in the place of its own line, until the next read.
          this.posts.update((list) => list.map((one) => (one.postId === post.postId ? { ...one, canGoBack: false } : one)));
          this.noWhy.update((set) => new Set(set).add(post.postId));
          return null;
        }
        if (res.status === 404 && refusalOf(res) === 'folder not found') void this.loadFolders();
        return res;
      },
      () => this.took(post),
    );
  }

  /**
   * Create and move: the post goes into the folder with the name in its
   * box. A folder of that name that the page knows is taken as it is.
   * Otherwise /create-anobox-folder makes it; and when the masterpod says
   * that the pod has a folder of that name already, which this page did
   * not know, the folders are read again and the post goes into that
   * one, by that read's own answer. "A folder of that name" is the folder
   * with exactly that name, or
   * else the one folder that differs from it only in capital and small
   * letters; when the page finds none, or more than one, it says that the
   * name is taken, and the folders' buttons are there to press. Any other
   * refused name has a sentence of its own, and the post stays where it
   * is.
   */
  protected createAndMove(post: AnoBoxPostItem): Promise<void> {
    return this.act(
      post,
      async () => {
        const typed = this.moveName();
        let target = this.folderNamed(typed);
        if (target === null) {
          const made = await this.api.createAnoBoxFolder(typed);
          if (made.ok) {
            target = made.body.folderId;
          } else if (made.status === 409 && refusalOf(made) === 'folder name taken') {
            target = this.folderNamed(typed, (await this.readFolders()) ?? this.folders());
          } else {
            const sentence = this.folderSentence(made);
            if (sentence !== null) throw new Error(sentence);
            return made;
          }
        }
        if (target === null || target === this.folder()) throw new Error(this.t().anobox.folderTaken);
        const res = await this.api.moveAnoBoxPost(post.postId, target);
        if (!res.ok) void this.loadFolders();
        return res;
      },
      () => this.took(post),
    );
  }

  /** The folder that a typed name means, among the folders the page knows or among `known`, by its id: the one with exactly that name, or else the one folder that differs from it only in capital and small letters; null when there is none, or more than one. */
  private folderNamed(typed: string, known: AnoBoxFolderItem[] = this.folders()): string | null {
    const name = typed.trim();
    const exact = known.find((one) => one.name === name);
    if (exact) return exact.folderId;
    const alike = known.filter((one) => one.name.toLowerCase() === name.toLowerCase());
    return alike.length === 1 ? alike[0].folderId : null;
  }

  /** After a move: the post leaves the list on the screen, and the folders are read again for their numbers. */
  private took(post: AnoBoxPostItem): void {
    this.posts.update((list) => list.filter((one) => one.postId !== post.postId));
    this.moving.set(null);
    void this.loadFolders();
  }

  /** Delete on a post: the confirmation box first, then /delete-anobox-post; the post leaves the screen, and it is in no list of this pod any more. */
  protected async remove(post: AnoBoxPostItem): Promise<void> {
    const words = this.t().anobox;
    const yes = await askConfirm(this.dialog, { title: words.deleteTitle, lines: [], notes: [words.deleteText(post.site.name)], confirmLabel: words.delete, danger: true });
    if (!yes) return;
    const from = this.folder();
    await this.act(
      post,
      () => this.api.deleteAnoBoxPost(post.postId),
      () => {
        this.posts.update((list) => list.filter((one) => one.postId !== post.postId));
        if (from !== null) void this.loadFolders();
      },
    );
  }

  /** Unfollow on a post: the confirmation box first, then /unfollow-site. In the anoBox's own list every post of that site leaves the screen; in a folder they stay, and each loses Back to the anoBox and Unfollow. No chip's number changes. A folder's number of posts that cannot go back does, and the page does not read it here: Delete folder reads it for itself. For a personal site (wallet spec 19) the box says what its unfollow means, and its posts in a folder lose their text and their pictures on the screen at once, as the masterpod hands them out from then on. */
  protected async unfollow(post: AnoBoxPostItem): Promise<void> {
    const words = this.t().site;
    const personal = post.site.kind === 'personal';
    const yes = await askConfirm(this.dialog, { title: words.unfollowTitle, lines: [], notes: [personal ? words.unfollowTextPersonal(post.site.name) : words.unfollowText(post.site.name)], confirmLabel: words.unfollow, danger: true });
    if (!yes) return;
    const siteId = post.site.anopodId;
    const from = this.folder();
    await this.act(
      post,
      () => this.api.unfollowSite(siteId),
      () => {
        if (from === null) {
          this.posts.update((list) => list.filter((one) => one.site.anopodId !== siteId));
        } else {
          this.posts.update((list) =>
            list.map((one) => {
              if (one.site.anopodId !== siteId) return one;
              const kept: AnoBoxPostItem = { ...one, canGoBack: false, site: { ...one.site, following: false } };
              return personal ? { ...kept, body: '', pictures: [], sealed: undefined, unreadable: undefined, locked: true } : kept;
            }),
          );
        }
      },
    );
  }

  /** New folder, or Rename with a folder open: the name box opens under the chips, empty or with the folder's name. */
  protected openName(mode: 'new' | 'rename'): void {
    this.nameText.set(mode === 'rename' ? (this.current()?.name ?? '') : '');
    this.nameError.set(null);
    this.naming.set(mode);
  }

  /** Create or Save in the name box: /create-anobox-folder, or /rename-anobox-folder for the open folder. The answer's own name goes onto the chip at once; then the folders are read again, so the chips stand in the masterpod's order. */
  protected async saveName(mode: 'new' | 'rename'): Promise<void> {
    const open = this.folder();
    if (this.busy() || (mode === 'rename' && open === null)) return;
    this.busy.set(true);
    this.nameError.set(null);
    this.error.set(null);
    try {
      const res = mode === 'rename' && open !== null ? await this.api.renameAnoBoxFolder(open, this.nameText()) : await this.api.createAnoBoxFolder(this.nameText());
      this.answers += 1;
      if (res.ok) {
        const { folderId, name } = res.body;
        this.folders.update((list) => (list.some((one) => one.folderId === folderId) ? list.map((one) => (one.folderId === folderId ? { ...one, name } : one)) : [...list, { folderId, name, posts: 0, cannotGoBack: 0 }]));
        this.naming.set(null);
      } else {
        this.nameError.set(this.folderSentence(res) ?? reasonOf(res));
      }
      await this.loadFolders();
    } catch (err) {
      this.nameError.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy.set(false);
    }
  }

  /**
   * Delete folder. The folders are read first, and the confirmation box
   * says how many of the folder's posts cannot go back to the anoBox by
   * that read's own answer, whatever other read of the folders is on its
   * way. When that read fails no box opens, and a line under the chips
   * says that the folders could not be read. No box opens either when
   * another list came onto the screen meanwhile, or when the folder is
   * gone. Then the box, and /delete-anobox-folder. The anoBox itself
   * comes onto the screen, read again, and the folders with it: the
   * folder's posts that can go back are in the anoBox.
   */
  protected async deleteFolder(open: AnoBoxFolderItem): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    let read: AnoBoxFolderItem[] | null;
    try {
      read = await this.readFolders();
    } finally {
      this.busy.set(false);
    }
    if (this.left || this.folder() !== open.folderId) return;
    const words = this.t().anobox;
    if (read === null) {
      if (!this.foldersUnread()) this.error.set(words.foldersUnread);
      return;
    }
    const now = read.find((one) => one.folderId === open.folderId);
    if (now === undefined) return;
    const yes = await askConfirm(this.dialog, { title: words.deleteFolderTitle, lines: [], notes: [words.deleteFolderText(now.name, now.posts, now.cannotGoBack)], confirmLabel: words.deleteFolder, danger: true });
    if (!yes || this.busy() || this.left) return;
    this.busy.set(true);
    try {
      const res = await this.api.deleteAnoBoxFolder(open.folderId);
      this.answers += 1;
      if (res.ok || res.status === 404) {
        this.folders.update((list) => list.filter((one) => one.folderId !== open.folderId));
        // The anoBox itself when the folder was still on the screen; else the list that is on the screen now, read again: posts went back into the anoBox.
        if (this.folder() === open.folderId) this.open(null);
        else void this.load('top');
      } else {
        this.error.set(reasonOf(res));
      }
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy.set(false);
    }
  }

  /** The sentence for a folder's name that the masterpod refused, or null for any other answer. */
  private folderSentence(res: ApiResponse<unknown>): string | null {
    const words = this.t().anobox;
    const refusal = refusalOf(res);
    if (res.status === 409 && refusal === 'folder name taken') return words.folderTaken;
    if (res.status === 403 && refusal === 'folder limit reached') return words.folderLimit;
    if (res.status === 400 && refusal === 'invalid name') return words.folderNameBad(ANOBOX_FOLDER_NAME_MAX_CHARS);
    return null;
  }

  /**
   * One button's call for a post: the page's buttons wait while it runs,
   * and its answer is counted (`answers`). `done` changes the list on the
   * screen after a good answer, and runs only when that list is still
   * the one the button was pressed on. It takes posts out by their ids
   * or changes them in place, so it is right whether that list was read
   * before or after the masterpod did the button's work. When another
   * list came onto the screen meanwhile, that list is read again
   * instead, since it may have been read before that work. A refusal
   * shows as its reason, a thrown error as its message, inside the post;
   * a call that answers null has drawn what there is to say itself. A
   * post that this pod no longer holds (404 post not found: its site
   * deleted it, a moderator took it down, or the pod deleted it or
   * stopped following its site in another window) leaves the screen.
   */
  private async act(post: AnoBoxPostItem, call: () => Promise<ApiResponse<unknown> | null>, done: () => void): Promise<void> {
    if (this.busy()) return;
    const from = this.folder();
    this.busy.set(true);
    this.actionError.set(null);
    this.error.set(null);
    try {
      let res: ApiResponse<unknown> | null;
      try {
        res = await call();
      } finally {
        this.answers += 1;
      }
      if (res === null) return;
      const same = this.folder() === from;
      if (res.ok) {
        if (same) done();
        else void this.load('top');
        return;
      }
      if (res.status === 404 && refusalOf(res) === 'post not found') {
        if (same) {
          this.posts.update((list) => list.filter((one) => one.postId !== post.postId));
          if (from !== null) void this.loadFolders();
        } else {
          void this.load('top');
        }
        return;
      }
      this.actionError.set({ postId: post.postId, text: reasonOf(res) });
    } catch (err) {
      this.actionError.set({ postId: post.postId, text: err instanceof Error ? err.message : String(err) });
    } finally {
      this.busy.set(false);
    }
  }
}
