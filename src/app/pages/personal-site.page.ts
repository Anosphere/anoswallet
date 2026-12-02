import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Router, RouterLink } from '@angular/router';
import { AvatarComponent } from '../components/avatar.component';
import { askConfirm } from '../components/confirm-dialog.component';
import { LockedPictureComponent } from '../components/locked-picture.component';
import { PostFeedbackComponent } from '../components/post-feedback.component';
import { POST_MAX_CHARS, POST_MAX_PICTURES, POST_PICTURE_JPEG, POST_PICTURE_SIDE, SITE_ABOUT_MAX_CHARS, SITE_FOLLOWERS_PAGE, SITE_POSTS_PAGE } from '../constants';
import { redrawImage } from '../images';
import { CryptoService } from '../services/crypto.service';
import { LanguageService } from '../services/language.service';
import { ApiResponse, reasonOf } from '../services/log.service';
import { Image, MasterpodApiService, PersonalSiteItem, SiteFollowRequestItem, SiteFollowerItem, SiteItem, SitePostItem } from '../services/masterpod-api.service';
import { SessionService } from '../services/session.service';
import { SiteKeysService } from '../services/site-keys.service';
import { postPictureSentence, refusalOf } from '../sites';

/** A picture the owner picked for a new post: the redrawn JPEG, and an address of the browser's own for showing it before it is sent. */
interface PickedPicture {
  blob: Blob;
  url: string;
}

/**
 * One personal site (wallet spec 19; masterpod spec 43), at
 * /sites/personal/<the personal anoPod's id>, in every edition. A personal
 * site is a person's own page. Everybody can open it and sees whose it is,
 * the few lines its owner wrote and how many follow it. Its posts are for
 * its followers alone, and nobody follows it with one tap: a person asks,
 * and the owner approves or rejects.
 *
 * The page reads /get-site when it opens and at Refresh. For the site's
 * owner and for a follower it then reads the first SITE_POSTS_PAGE posts
 * (/list-site-posts), and older ones by Show older; for everybody else it
 * asks for no post, and says that the posts are for followers. Nothing is
 * read on a timer. An address that names a business pod's site leads on
 * to that site's own page.
 *
 * The posts come encrypted. The answer of /get-site carries this pod's
 * wrapped copy of the site's secret; site-keys.service opens it with the
 * tab's chat keys and then opens each post's text. A picture is drawn by
 * locked-picture.component, which fetches its bytes by their address and
 * opens them the same way. A post that could not be opened says so.
 *
 * Somebody who does not follow sees Ask to follow (/request-site-follow),
 * and after it the line that the owner has not answered yet. A follower
 * sees Unfollow, which asks once, as on a business's site.
 *
 * The site's owner has more, in this order under the page's head: while
 * somebody asks to follow, who asks, each with Approve and Decline
 * (Approve wraps the site's secret to the asker's chat key and sends it
 * with /approve-site-follow; Decline is /reject-site-follow); a box for a
 * new post, a text and up to POST_MAX_PICTURES pictures, each redrawn by
 * this wallet first; a box for the few lines; the followers, each with
 * Remove, which asks once; and Edit and Delete on each post. The box of a
 * new post stands first because posting is what an owner comes for; the
 * followers stand under it, since their list grows. A text is encrypted
 * by this wallet before it is sent. The pictures go to the masterpod in
 * the clear, as a business's do: it has each one checked and then
 * encrypts it to the site's key.
 *
 * Since the likes and comments (wallet spec 20; masterpod spec 44) every
 * post has Like and Comments under it for the owner and the followers,
 * drawn by post-feedback.component while this wallet holds the site's
 * keys: a comment here is encrypted under the site's text key, as a
 * post's text is. The owner deletes every comment and replies.
 *
 * A refusal is drawn where its button stands: of a post's own button
 * inside that post, of Remove under the followers, of Save under the few
 * lines, and of the buttons of the page's top under the Follow row. A
 * read that was on its way while a button's answer came is made again,
 * as on a business's site. An answer that comes after the address has
 * moved on to another site changes nothing on that site's page.
 */
@Component({
  selector: 'app-personal-site-page',
  imports: [FormsModule, RouterLink, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, AvatarComponent, LockedPictureComponent, PostFeedbackComponent],
  template: `
    @if (site(); as s) {
      <section class="page">
        <a class="back" routerLink="/sites"><mat-icon>arrow_back</mat-icon> {{ t().site.backToSites }}</a>
        <header class="who">
          <app-avatar [anopodId]="s.anopodId" [username]="s.username" [size]="72" />
          <div class="texts">
            <h1>{{ s.name }}</h1>
            <div class="line"><code>{{ s.username }}</code></div>
            <div class="line">{{ t().sites.personal }}</div>
          </div>
        </header>
        <p class="what">{{ own() ? t().site.yoursPersonal : t().site.personalWhat(s.name) }}</p>
        <div class="follow">
          <span>{{ t().sites.followers(s.followers) }}</span>
          @if (!own()) {
            @if (s.following) {
              <span class="muted">{{ t().site.youFollow }}</span>
              <button mat-stroked-button type="button" (click)="unfollow()" [disabled]="busy()">{{ t().site.unfollow }}</button>
            } @else if (s.requested) {
              <span class="muted">{{ t().site.asked(s.name) }}</span>
            } @else {
              <button mat-flat-button type="button" (click)="ask()" [disabled]="busy()">{{ t().site.askToFollow }}</button>
            }
          }
        </div>
        @if (error(); as text) {
          <p class="error">{{ text }}</p>
        }
        @if (reads() && !keysHeld() && postsLoaded()) {
          <p class="error">{{ !session.hasChatKeys() ? t().common.noChatKeysUnlock : own() ? t().site.noSiteKeyOwn : t().site.noSiteKey }}</p>
        }

        @if (own()) {
          @if (requests().length > 0 || openRequests() > 0) {
            <h2>{{ t().site.requestsTitle }}</h2>
            <p class="muted hint">{{ t().site.requestsWhat }}</p>
            @for (request of requests(); track request.requestId) {
              <div class="person">
                <app-avatar [anopodId]="request.from.anopodId" [username]="request.from.username" [size]="40" />
                <span class="texts">
                  <span class="name">{{ nameOf(request.from) }}</span>
                  <code>{{ request.from.username }}</code>
                  @if (request.from.business) {
                    <span class="line">{{ t().site.business }}</span>
                  }
                </span>
                <span class="buttons">
                  <button mat-flat-button type="button" (click)="approve(request)" [disabled]="busy() || !keysHeld()">{{ t().common.approve }}</button>
                  <button mat-button type="button" (click)="reject(request)" [disabled]="busy()">{{ t().common.decline }}</button>
                </span>
              </div>
            }
            @if (openRequests() > requests().length) {
              <p class="muted hint">{{ t().site.requestsMore(openRequests() - requests().length) }}</p>
            }
          }

          <h2>{{ t().site.newPost }}</h2>
          <mat-form-field appearance="outline" class="wide" subscriptSizing="dynamic">
            <mat-label>{{ t().site.postLabel }}</mat-label>
            <textarea matInput rows="4" [maxlength]="postMax" [ngModel]="postText()" (ngModelChange)="postText.set($event)" [disabled]="posting()"></textarea>
          </mat-form-field>
          @if (picked().length > 0) {
            <div class="picked">
              @for (picture of picked(); track picture.url; let i = $index) {
                <span class="thumb">
                  <img [src]="picture.url" [alt]="t().site.picture(i + 1)" />
                  <span class="number">{{ i + 1 }}</span>
                  <button mat-icon-button type="button" class="off" (click)="removePicked(i)" [disabled]="posting()" [attr.aria-label]="t().site.removePicture"><mat-icon>close</mat-icon></button>
                </span>
              }
            </div>
          }
          <p class="muted hint">{{ t().site.picturesHintPersonal(picturesMax) }}</p>
          <div class="buttons">
            <input #file type="file" name="pictures" accept="image/*" multiple hidden (change)="picturesChosen($event)" />
            <button mat-stroked-button type="button" (click)="file.click()" [disabled]="posting() || preparing() || picked().length >= picturesMax">{{ t().site.addPictures }}</button>
            <button mat-flat-button type="button" (click)="post()" [disabled]="posting() || preparing() || busy() || !keysHeld() || (!postText().trim() && picked().length === 0)">{{ t().site.post }}</button>
          </div>
          @if (preparing()) {
            <p class="muted">{{ t().site.preparing }}</p>
          }
          @if (posting()) {
            <p class="muted">{{ picked().length > 0 ? t().site.postingPictures : t().site.posting }}</p>
          }
          @if (postError(); as text) {
            <p class="error">{{ text }}</p>
          }

          <h2>{{ t().site.about }}</h2>
          <p class="muted hint">{{ t().site.aboutHintPersonal }}</p>
          <mat-form-field appearance="outline" class="wide" subscriptSizing="dynamic">
            <mat-label>{{ t().site.aboutLabelPersonal }}</mat-label>
            <textarea matInput rows="4" [maxlength]="aboutMax" [ngModel]="aboutText()" (ngModelChange)="aboutTyped($event)"></textarea>
          </mat-form-field>
          <div class="buttons">
            <button mat-stroked-button type="button" (click)="saveAbout()" [disabled]="busy() || aboutText() === s.about">{{ t().common.save }}</button>
            @if (aboutSaved()) {
              <span class="muted">{{ t().site.saved }}</span>
            }
          </div>
          @if (aboutError(); as text) {
            <p class="error">{{ text }}</p>
          }

          <h2>{{ t().site.followersTitle }}</h2>
          @for (follower of followers(); track follower.anopodId) {
            <div class="person">
              <app-avatar [anopodId]="follower.anopodId" [username]="follower.username" [size]="40" />
              <span class="texts">
                <span class="name">{{ nameOf(follower) }}</span>
                <code>{{ follower.username }}</code>
                @if (follower.business) {
                  <span class="line">{{ t().site.business }}</span>
                }
              </span>
              <span class="buttons">
                <button mat-button type="button" (click)="remove(follower)" [disabled]="busy()">{{ t().site.removeFollower }}</button>
              </span>
            </div>
          } @empty {
            @if (peopleLoaded()) {
              <p class="muted">{{ t().site.noFollowers }}</p>
            }
          }
          @if (peopleError(); as text) {
            <p class="error">{{ text }}</p>
          }
          @if (moreFollowers()) {
            <button mat-button type="button" (click)="loadMoreFollowers()" [disabled]="busy()">{{ t().sites.showMore }}</button>
          }
        } @else if (s.about) {
          <h2>{{ t().site.about }}</h2>
          <p class="text">{{ s.about }}</p>
        }

        <h2>{{ t().site.posts }}</h2>
        @if (!reads()) {
          <p class="muted">{{ t().site.postsLocked }}</p>
        }
        @for (post of posts(); track post.postId) {
          <article class="post">
            <div class="when">{{ lang.dateTime(post.createdAt) }}@if (post.editedAt) { · {{ t().site.edited }} }</div>
            @if (editing() === post.postId) {
              <mat-form-field appearance="outline" class="wide" subscriptSizing="dynamic">
                <textarea matInput rows="4" [maxlength]="postMax" [ngModel]="editText()" (ngModelChange)="editText.set($event)"></textarea>
              </mat-form-field>
              <div class="buttons">
                <button mat-flat-button type="button" (click)="saveEdit(post)" [disabled]="busy() || editText() === post.body || (!editText().trim() && post.pictures.length === 0)">{{ t().common.save }}</button>
                <button mat-button type="button" (click)="editing.set(null)" [disabled]="busy()">{{ t().common.cancel }}</button>
              </div>
            } @else if (post.unreadable) {
              @if (keysHeld()) {
                <p class="muted">{{ own() ? t().site.cannotReadOwn : t().site.cannotRead }}</p>
              }
            } @else if (post.body) {
              <p class="text">{{ post.body }}</p>
            }
            @if (post.pictures.length > 0) {
              <div class="pictures" [class.one]="post.pictures.length === 1">
                @for (picture of post.pictures; track picture.number) {
                  <app-locked-picture [siteId]="s.anopodId" [postId]="post.postId" [number]="picture.number" [width]="picture.width" [height]="picture.height" [alt]="t().site.picture(picture.number)" [again]="round()" />
                }
              </div>
            }
            @if (postActionError(); as refused) {
              @if (refused.postId === post.postId) {
                <p class="error">{{ refused.text }}</p>
              }
            }
            @if (own()) {
              <div class="buttons">
                @if (editing() !== post.postId && !post.unreadable) {
                  <button mat-button type="button" (click)="startEdit(post)" [disabled]="busy() || !keysHeld()">{{ t().site.edit }}</button>
                }
                <button mat-button type="button" (click)="removePost(post)" [disabled]="busy()">{{ t().site.delete }}</button>
              </div>
            }
            @if (keysHeld() && post.likes !== undefined) {
              <app-post-feedback [postId]="post.postId" [siteId]="s.anopodId" [personal]="true" [owner]="own()" [likesAt]="post.likes" [commentsAt]="post.comments ?? 0" [likedAt]="post.liked ?? false" [listed]="listed()" (answered)="feedbackAnswered()" />
            }
          </article>
        } @empty {
          @if (reads() && postsLoaded() && !morePosts()) {
            <p class="muted">{{ t().site.noPosts }}</p>
          }
        }
        @if (postsError(); as text) {
          <p class="error">{{ text }}</p>
        }
        <div class="buttons">
          @if (morePosts()) {
            <button mat-button type="button" (click)="loadOlder()" [disabled]="loadingPosts()">{{ t().site.showOlder }}</button>
          }
          <button mat-button type="button" (click)="load()" [disabled]="loadingPosts()">{{ t().common.refresh }}</button>
        </div>
      </section>
    } @else if (notFound()) {
      <p class="muted">{{ t().site.notFound }}</p>
      <a mat-stroked-button routerLink="/sites">{{ t().site.backToSites }}</a>
    } @else if (error(); as text) {
      <p class="error">{{ text }}</p>
      <button mat-button type="button" (click)="load()">{{ t().common.retry }}</button>
    } @else {
      <p class="muted">{{ t().site.loading }}</p>
    }
  `,
  styles: `
    :host { display: block; max-width: 720px; margin: 0 auto; }
    .page { border: 1px solid var(--mat-sys-outline-variant); border-radius: 12px; padding: 12px 16px 16px; background: var(--mat-sys-surface); }
    .back { display: inline-flex; align-items: center; gap: 4px; color: var(--mat-sys-on-surface-variant); text-decoration: none; font-size: 14px; margin-bottom: 8px; }
    .who { display: flex; align-items: center; gap: 16px; }
    .texts { min-width: 0; display: flex; flex-direction: column; }
    h1 { font-size: 1.4rem; font-weight: 500; margin: 0; overflow-wrap: anywhere; }
    h2 { font-size: 1rem; font-weight: 500; margin: 20px 0 4px; }
    .line { color: var(--mat-sys-on-surface-variant); }
    .what { margin: 12px 0 4px; }
    .follow { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin: 12px 0 4px; }
    .person { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 6px 0; }
    .person .texts { flex: 1; min-width: 120px; }
    .name { font-weight: 500; overflow-wrap: anywhere; }
    .wide { width: 100%; }
    .hint { margin: 0 0 8px; font-size: 13px; }
    .buttons { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 8px 0; }
    .person .buttons { margin: 0; }
    .text { white-space: pre-wrap; overflow-wrap: anywhere; margin: 4px 0 8px; }
    .post { border-top: 1px solid var(--mat-sys-outline-variant); padding: 12px 0 4px; }
    .when { font-size: 12px; color: var(--mat-sys-on-surface-variant); }
    .pictures { display: grid; grid-template-columns: repeat(2, 1fr); align-items: start; gap: 4px; margin: 4px 0 8px; }
    .pictures.one { grid-template-columns: 1fr; }
    .picked { display: flex; gap: 8px; flex-wrap: wrap; margin: 8px 0; }
    .thumb { position: relative; display: inline-block; }
    .thumb img { width: 96px; height: 96px; object-fit: cover; border-radius: 8px; display: block; }
    .number { position: absolute; left: 4px; bottom: 4px; min-width: 20px; padding: 0 4px; border-radius: 10px; font-size: 12px; line-height: 20px; text-align: center; background: var(--mat-sys-surface); color: var(--mat-sys-on-surface); }
    .off { position: absolute; top: -8px; right: -8px; background: var(--mat-sys-surface); }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
  `,
})
export class PersonalSitePage {
  /** The personal anoPod whose site this is, from the address. */
  readonly anopodId = input.required<string>();

  protected readonly session = inject(SessionService);
  private readonly api = inject(MasterpodApiService);
  private readonly crypto = inject(CryptoService);
  private readonly siteKeys = inject(SiteKeysService);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  protected readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  protected readonly aboutMax = SITE_ABOUT_MAX_CHARS;
  protected readonly postMax = POST_MAX_CHARS;
  protected readonly picturesMax = POST_MAX_PICTURES;

  /** The site as the masterpod last answered it; null until the first answer. */
  protected readonly site = signal<PersonalSiteItem | null>(null);
  /** The masterpod has no site for this id. */
  protected readonly notFound = signal(false);
  /** The reason of a read of the site that failed, or of a button of the page's top. */
  protected readonly error = signal<string | null>(null);
  /** True when the site is this pod's own. */
  protected readonly own = computed(() => this.site()?.anopodId === this.session.anopodId());
  /** True when this pod is handed the site's posts: its owner, or a follower. */
  protected readonly reads = computed(() => this.own() || (this.site()?.following ?? false));
  /** This wallet holds the site's keys: it opened its wrapped copy of the site's secret. Without them no post opens, and the owner can neither post nor approve. */
  protected readonly keysHeld = signal(false);
  /** The posts on the screen, the newest first, their texts opened. */
  protected readonly posts = signal<SitePostItem[]>([]);
  /** A read of the posts has come back, so the line for a site with no post may show. */
  protected readonly postsLoaded = signal(false);
  /** The last read of posts came back full, so older ones may be there. */
  protected readonly morePosts = signal(false);
  protected readonly loadingPosts = signal(false);
  protected readonly postsError = signal<string | null>(null);
  /** The page's reads counted: a picture that failed is asked for again at the next one (locked-picture.component's `again`). */
  protected readonly round = signal(0);
  /** The refusal of a post's own button (Save, Delete), drawn inside that post. */
  protected readonly postActionError = signal<{ postId: string; text: string } | null>(null);
  /** A button's call is on its way: the page's other buttons wait. */
  protected readonly busy = signal(false);

  /** The owner's lists: who asks to follow, the oldest first, with how many ask in all, and the followers, the one approved last first. */
  protected readonly requests = signal<SiteFollowRequestItem[]>([]);
  protected readonly openRequests = signal(0);
  protected readonly followers = signal<SiteFollowerItem[]>([]);
  /** The last read of followers came back full, so more may be there. */
  protected readonly moreFollowers = signal(false);
  /** A read of the two lists has come back, so the lines for empty lists may show. */
  protected readonly peopleLoaded = signal(false);
  protected readonly peopleError = signal<string | null>(null);

  /** The owner's few lines as the box holds them, and whether the box holds what the last Save sent. */
  protected readonly aboutText = signal('');
  protected readonly aboutSaved = signal(false);
  /** The refusal of Save under the few lines, drawn there. */
  protected readonly aboutError = signal<string | null>(null);
  /** True while the box holds lines that the owner typed and has not saved: a read of the site then leaves the box as it is. */
  private aboutTypedIn = false;
  /** The owner's new post: its text, the pictures picked for it, whether picked files are still being drawn again, whether the post is on its way, and why it was refused. */
  protected readonly postText = signal('');
  protected readonly picked = signal<PickedPicture[]>([]);
  protected readonly preparing = signal(false);
  protected readonly posting = signal(false);
  protected readonly postError = signal<string | null>(null);
  /** The post whose text the owner is changing, by its id, and the text in the box. */
  protected readonly editing = signal<string | null>(null);
  protected readonly editText = signal('');
  /** The reads counted, so an answer for a site that the page has left is dropped. */
  private readCount = 0;
  /** The reads of the owner's two lists of people counted by themselves: a read of the site that leaves those lists alone, as the one after a new post does, drops no read of them that is on its way. */
  private peopleReads = 0;
  /** How many answers of the page's buttons have come. A read that began before the latest of them holds what was there before it, and is made again. */
  private answers = 0;
  /** How many reads of the list of posts the page has drawn. What stands under a post (post-feedback.component) takes the post's three values anew at each of them, also when a read brings the values of the read before. */
  protected readonly listed = signal(0);
  /** The running number of the oldest post that was read: where Show older goes on. */
  private oldestSeq: number | null = null;
  /** The page was left: a picture that is still being drawn again is dropped. */
  private gone = false;

  constructor() {
    // The site is read when the page opens and again when the address names another site.
    effect(() => {
      this.anopodId();
      untracked(() => {
        this.site.set(null);
        this.keysHeld.set(false);
        this.posts.set([]);
        this.postsLoaded.set(false);
        this.morePosts.set(false);
        this.oldestSeq = null;
        this.postActionError.set(null);
        this.requests.set([]);
        this.openRequests.set(0);
        this.followers.set([]);
        this.moreFollowers.set(false);
        this.peopleLoaded.set(false);
        this.peopleError.set(null);
        this.editing.set(null);
        this.aboutSaved.set(false);
        this.aboutTypedIn = false;
        this.aboutError.set(null);
        this.error.set(null);
        this.postText.set('');
        this.postError.set(null);
        this.dropPicked();
        void this.load();
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.gone = true;
      this.dropPicked();
    });
  }

  /** A person's name as a row draws it: first and last; a business pod that follows has its name in the first of the two. */
  protected nameOf(person: { firstName: string; lastName: string }): string {
    return `${person.firstName} ${person.lastName}`.trim();
  }

  /**
   * The site, and for its owner and its followers the first posts, from
   * the masterpod: when the page opens, by Refresh and after a new post.
   * The site is read first, since it says whether this pod is handed the
   * posts at all, and it carries this pod's wrapped copy of the site's
   * secret, which is opened before the posts are. A 404 for the site
   * means that there is none, and so does a 400: the one thing this page
   * sends is the id from the address. A site of a business pod has a page
   * of its own, and the address moves on to it. When a button's answer
   * came while the read was on its way, the read is made again: it may
   * hold the site and the posts of before that answer. When the posts are
   * refused although the site said that this pod follows, the owner took
   * it out between the two answers: the site is read once more and then
   * says so. The owner's two lists of people are read with it unless
   * `people` is false: the read after a new post leaves them as they
   * stand, with the followers that Show more has brought.
   */
  protected async load(people = true): Promise<void> {
    const read = ++this.readCount;
    const anopodId = this.anopodId();
    this.error.set(null);
    this.notFound.set(false);
    this.loadingPosts.set(true);
    this.postsError.set(null);
    this.round.update((n) => n + 1);
    try {
      let before: number;
      let site: ApiResponse<{ site: SiteItem | PersonalSiteItem }>;
      let posts: ApiResponse<{ posts: SitePostItem[] }> | null;
      let opened: SitePostItem[] = [];
      let held = false;
      let rounds = 0;
      do {
        before = this.answers;
        posts = null;
        opened = [];
        held = false;
        rounds += 1;
        site = await this.api.getSite(anopodId);
        if (read !== this.readCount) return;
        if (site.ok && site.body.site.kind === 'personal' && (site.body.site.anopodId === this.session.anopodId() || site.body.site.following)) {
          held = await this.siteKeys.take(anopodId, site.body.site.siteKey);
          posts = await this.api.listSitePosts(anopodId, { limit: SITE_POSTS_PAGE });
          // The texts are opened into copies: the answer itself stays as it came (site-keys.service says why).
          if (posts.ok) opened = await this.siteKeys.openPosts(posts.body.posts, () => anopodId);
          if (read !== this.readCount) return;
          // No longer a follower, though the site just said so: one more round, three at the most.
          if (!posts.ok && posts.status === 403 && rounds < 3) before = -1;
        }
      } while (before !== this.answers);
      if (!site.ok) {
        if (site.status === 404 || site.status === 400) {
          this.site.set(null);
          this.notFound.set(true);
        } else {
          this.error.set(reasonOf(site));
        }
        return;
      }
      const found = site.body.site;
      if (found.kind !== 'personal') {
        void this.router.navigate(['/sites', anopodId], { replaceUrl: true });
        return;
      }
      this.site.set(found);
      this.keysHeld.set(held);
      if (!this.aboutTypedIn) this.aboutText.set(found.about);
      if (posts === null) {
        this.posts.set([]);
        this.postsLoaded.set(false);
        this.morePosts.set(false);
        this.oldestSeq = null;
      } else if (posts.ok) {
        const list = opened;
        this.posts.set(list);
        this.listed.update((n) => n + 1);
        this.postsLoaded.set(true);
        this.morePosts.set(list.length >= SITE_POSTS_PAGE);
        this.oldestSeq = list.at(-1)?.seq ?? null;
        this.editing.update((id) => (id !== null && list.some((post) => post.postId === id) ? id : null));
      } else {
        this.postsError.set(reasonOf(posts));
      }
      if (people && found.anopodId === this.session.anopodId()) void this.loadPeople();
    } catch (err) {
      if (read === this.readCount) this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      if (read === this.readCount) this.loadingPosts.set(false);
    }
  }

  /** An answer of a button under a post has come (post-feedback.component). It counts as an answer of one of the page's own buttons, so a read of the list that was on its way, and that may hold the post's three values of before, is made again. */
  protected feedbackAnswered(): void {
    this.answers += 1;
  }

  /** The owner's two lists, read side by side: who asks to follow, and the first SITE_FOLLOWERS_PAGE followers. Made again when a button's answer came meanwhile, as the read of the site is. An answer that a later read of the lists overtook, or that comes after the address has moved on, is dropped. */
  private async loadPeople(): Promise<void> {
    const read = ++this.peopleReads;
    const mine = this.anopodId();
    this.peopleError.set(null);
    try {
      let before: number;
      let asking: ApiResponse<{ open: number; requests: SiteFollowRequestItem[] }>;
      let following: ApiResponse<{ followers: SiteFollowerItem[] }>;
      do {
        before = this.answers;
        [asking, following] = await Promise.all([this.api.listSiteFollowRequests(), this.api.listSiteFollowers({ limit: SITE_FOLLOWERS_PAGE })]);
        if (read !== this.peopleReads || this.anopodId() !== mine) return;
      } while (before !== this.answers);
      if (asking.ok) {
        this.requests.set(asking.body.requests);
        this.openRequests.set(asking.body.open);
      }
      if (following.ok) {
        this.followers.set(following.body.followers);
        this.moreFollowers.set(following.body.followers.length >= SITE_FOLLOWERS_PAGE);
      }
      if (asking.ok && following.ok) this.peopleLoaded.set(true);
      else this.peopleError.set(reasonOf(asking.ok ? following : asking));
    } catch (err) {
      if (read === this.peopleReads && this.anopodId() === mine) this.peopleError.set(err instanceof Error ? err.message : String(err));
    }
  }

  /** Show more under the followers: the next SITE_FOLLOWERS_PAGE, from where the list on the screen ends. A follower already shown is left out: the list can move between two reads. It is a read and no button's answer, so it is not counted as one; its refusal is drawn under the list. */
  protected async loadMoreFollowers(): Promise<void> {
    if (this.busy()) return;
    const mine = this.anopodId();
    this.busy.set(true);
    this.peopleError.set(null);
    try {
      const res = await this.api.listSiteFollowers({ limit: SITE_FOLLOWERS_PAGE, offset: this.followers().length });
      if (this.anopodId() !== mine) return;
      if (res.ok) {
        const shown = new Set(this.followers().map((one) => one.anopodId));
        this.followers.update((list) => [...list, ...res.body.followers.filter((one) => !shown.has(one.anopodId))]);
        this.moreFollowers.set(res.body.followers.length >= SITE_FOLLOWERS_PAGE);
      } else {
        this.peopleError.set(reasonOf(res));
      }
    } catch (err) {
      if (this.anopodId() === mine) this.peopleError.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy.set(false);
    }
  }

  /** Show older: the next SITE_POSTS_PAGE posts below the oldest one that was read, added under the posts on the screen, their texts opened. A refusal because this pod no longer follows, which the owner's removal brings while the page stands, shows no raw line: the site is read again and then says how things stand. */
  protected async loadOlder(): Promise<void> {
    const before = this.oldestSeq;
    if (this.loadingPosts() || before === null) return;
    const read = this.readCount;
    const anopodId = this.anopodId();
    this.loadingPosts.set(true);
    this.postsError.set(null);
    try {
      const res = await this.api.listSitePosts(anopodId, { before, limit: SITE_POSTS_PAGE });
      const older = res.ok ? await this.siteKeys.openPosts(res.body.posts, () => anopodId) : [];
      if (read !== this.readCount) return;
      if (res.ok) {
        const shown = new Set(this.posts().map((post) => post.postId));
        this.posts.update((list) => [...list, ...older.filter((post) => !shown.has(post.postId))]);
        this.morePosts.set(older.length >= SITE_POSTS_PAGE);
        this.oldestSeq = older.at(-1)?.seq ?? before;
      } else if (res.status === 403) {
        void this.load();
      } else {
        this.postsError.set(reasonOf(res));
      }
    } catch (err) {
      if (read === this.readCount) this.postsError.set(err instanceof Error ? err.message : String(err));
    } finally {
      if (read === this.readCount) this.loadingPosts.set(false);
    }
  }

  /** Ask to follow: /request-site-follow. The owner is notified; the page then says that the owner has not answered yet. A request that is open already, or a follow that is there already, is no refusal to show: the site is read again and says which. */
  protected ask(): Promise<void> {
    return this.act(async () => {
      const asked = this.anopodId();
      const res = await this.api.requestSiteFollow(asked);
      if (this.anopodId() !== asked) return null;
      if (res.ok) {
        this.site.update((site) => (site ? { ...site, requested: true } : site));
      } else if (res.status === 409) {
        void this.load();
        return null;
      }
      return res;
    });
  }

  /** Unfollow: the confirmation box first, as on a business's site, then /unfollow-site. The posts leave the screen: this pod is handed none of them any more. A read of older posts that is still on its way would put posts back on the screen, so it is dropped. */
  protected async unfollow(): Promise<void> {
    const site = this.site();
    if (site === null) return;
    const words = this.t().site;
    const yes = await askConfirm(this.dialog, { title: words.unfollowTitle, lines: [], notes: [words.unfollowTextPersonal(site.name)], confirmLabel: words.unfollow, danger: true });
    if (!yes) return;
    await this.act(async () => {
      const res = await this.api.unfollowSite(site.anopodId);
      if (this.anopodId() !== site.anopodId) return null;
      if (res.ok) {
        this.readCount += 1;
        this.loadingPosts.set(false);
        this.site.update((one) => (one && one.anopodId === res.body.anopodId ? { ...one, following: false, followers: res.body.followers, siteKey: null } : one));
        this.posts.set([]);
        this.postsLoaded.set(false);
        this.morePosts.set(false);
        this.oldestSeq = null;
      }
      return res;
    });
  }

  /** Approve on a request: the site's secret is wrapped to the asker's chat key by this wallet and goes with /approve-site-follow. The request leaves the list and the person stands among the followers. A request that is gone already (404: answered in another window) leaves the list too. */
  protected approve(request: SiteFollowRequestItem): Promise<void> {
    return this.act(async () => {
      const mine = this.anopodId();
      const siteKey = await this.siteKeys.wrapFor(mine, request.from.anopodId);
      const res = await this.api.approveSiteFollow(request.requestId, siteKey);
      if (this.anopodId() !== mine) return null;
      if (res.ok) {
        this.answered(request);
        this.site.update((site) => (site ? { ...site, followers: res.body.followers } : site));
        this.followers.update((list) => [{ ...request.from, since: new Date().toISOString() }, ...list.filter((one) => one.anopodId !== request.from.anopodId)]);
        return res;
      }
      return this.gone404(request, res);
    });
  }

  /** Decline on a request: /reject-site-follow. The request leaves the list; the person is notified and can ask again. The button says Decline, the wallet's word for a no to a request; the route keeps its name. */
  protected reject(request: SiteFollowRequestItem): Promise<void> {
    return this.act(async () => {
      const mine = this.anopodId();
      const res = await this.api.rejectSiteFollow(request.requestId);
      if (this.anopodId() !== mine) return null;
      if (res.ok) {
        this.answered(request);
        return res;
      }
      return this.gone404(request, res);
    });
  }

  /** A request that was answered leaves the list, and the number of open ones goes down by one. The masterpod hands out a hundred requests at a time: when the ones on the screen are all answered and more wait, the next ones are read. */
  private answered(request: SiteFollowRequestItem): void {
    this.requests.update((list) => list.filter((one) => one.requestId !== request.requestId));
    this.openRequests.update((n) => Math.max(n - 1, 0));
    if (this.requests().length === 0 && this.openRequests() > 0) void this.loadPeople();
  }

  /** A request that the masterpod no longer has was answered elsewhere: it leaves the list with no word, and the two lists are read again. Any other refusal is handed back to be shown. */
  private gone404(request: SiteFollowRequestItem, res: ApiResponse<unknown>): ApiResponse<unknown> | null {
    if (res.status !== 404) return res;
    this.answered(request);
    void this.loadPeople();
    return null;
  }

  /** Remove on a follower: the confirmation box first, then /remove-site-follower. The person leaves the list; nobody is told. A person who no longer follows (404) leaves the list too. */
  protected async remove(follower: SiteFollowerItem): Promise<void> {
    const words = this.t().site;
    const yes = await askConfirm(this.dialog, { title: words.removeTitle, lines: [], notes: [words.removeText(this.nameOf(follower))], confirmLabel: words.removeFollower, danger: true });
    if (!yes) return;
    await this.act(async () => {
      const mine = this.anopodId();
      const res = await this.api.removeSiteFollower(follower.anopodId);
      if (this.anopodId() !== mine) return null;
      if (res.ok || res.status === 404) {
        this.followers.update((list) => list.filter((one) => one.anopodId !== follower.anopodId));
        if (res.ok) this.site.update((site) => (site ? { ...site, followers: res.body.followers } : site));
        return null;
      }
      return res;
    }, 'people');
  }

  /** The owner typed in the box of the few lines: the "Saved." of before goes. */
  protected aboutTyped(text: string): void {
    this.aboutText.set(text);
    this.aboutSaved.set(false);
    this.aboutTypedIn = true;
  }

  /** The owner's few lines, saved: /set-site-about, the business sites' own request. "Saved." stands only while the box holds what was sent. */
  protected saveAbout(): Promise<void> {
    return this.act(async () => {
      const mine = this.anopodId();
      const sent = this.aboutText();
      const res = await this.api.setSiteAbout(sent);
      if (this.anopodId() !== mine) return null;
      if (res.ok) {
        this.site.update((site) => (site && site.anopodId === res.body.anopodId ? { ...site, about: res.body.about } : site));
        const same = this.aboutText() === sent;
        this.aboutSaved.set(same);
        this.aboutTypedIn = !same;
      }
      return res;
    }, 'about');
  }

  /** Pictures picked for the new post: each is redrawn to at most POST_PICTURE_SIDE pixels on its longer side, as a fresh JPEG, and shown small until the post is sent, as on a business's site (site.page). */
  protected async picturesChosen(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = [...(input.files ?? [])];
    input.value = '';
    if (this.preparing() || this.posting()) return;
    this.preparing.set(true);
    this.postError.set(null);
    try {
      for (const file of files) {
        if (this.picked().length >= POST_MAX_PICTURES) {
          this.postError.set(this.t().site.tooManyPictures(POST_MAX_PICTURES));
          break;
        }
        const blob = await redrawImage(file, POST_PICTURE_SIDE, POST_PICTURE_JPEG);
        if (this.gone) return;
        if (!blob) {
          this.postError.set(this.t().camera.unreadable);
          continue;
        }
        this.picked.update((list) => [...list, { blob, url: URL.createObjectURL(blob) }]);
      }
    } finally {
      this.preparing.set(false);
    }
  }

  /** One picked picture is taken off the new post. */
  protected removePicked(index: number): void {
    const gone = this.picked()[index];
    if (!gone) return;
    URL.revokeObjectURL(gone.url);
    this.picked.update((list) => list.filter((_, i) => i !== index));
    this.postError.set(null);
  }

  /** The picked pictures' addresses are handed back to the browser. */
  private dropPicked(): void {
    for (const picture of this.picked()) URL.revokeObjectURL(picture.url);
    this.picked.set([]);
  }

  /**
   * The new post is sent: the text is encrypted by this wallet under the
   * site's text key, and goes with the picked pictures to
   * /create-site-post. The pictures go in the clear: the masterpod has
   * each drawn again and judged, and then encrypts it to the site's key.
   * A good answer empties the box and reads the posts again. The
   * refusals have the sentences of a business's post. When no answer
   * came back, the post may be stored all the same: the page says that
   * it could not see it and reads the posts again.
   */
  protected async post(): Promise<void> {
    if (this.posting() || this.preparing()) return;
    this.posting.set(true);
    this.postError.set(null);
    try {
      const pictures: Image[] = [];
      for (const picture of this.picked()) {
        pictures.push({ contentType: 'image/jpeg', image: this.crypto.toBase64(new Uint8Array(await picture.blob.arrayBuffer())) });
      }
      const res = await this.api.createPersonalPost(await this.siteKeys.seal(this.anopodId(), this.postText()), pictures);
      if (res.ok) {
        this.postText.set('');
        this.dropPicked();
        await this.load(false);
        return;
      }
      const words = this.t().site;
      const refusal = refusalOf(res);
      const unseen =
        (res.status === 0 && refusal !== this.t().api.noSession) || res.status === 502 || res.status === 504 || (res.status === 503 && refusal !== 'picture check unavailable');
      if (unseen) {
        this.postError.set(words.postNotSeen);
        await this.load(false);
        return;
      }
      this.postError.set(postPictureSentence(res, words) ?? (refusal === 'too many posts today' ? words.tooManyPosts : refusal === 'empty post' ? words.emptyPost : reasonOf(res)));
    } catch (err) {
      this.postError.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.posting.set(false);
    }
  }

  /** Edit on one of the owner's posts: its text goes into a box in the post's place. */
  protected startEdit(post: SitePostItem): void {
    this.editText.set(post.body);
    this.editing.set(post.postId);
  }

  /** The new text of a post, saved: encrypted by this wallet and sent with /edit-site-post. The post on the screen gets the text and the mark "edited". */
  protected saveEdit(post: SitePostItem): Promise<void> {
    return this.act(async () => {
      const mine = this.anopodId();
      const body = this.editText();
      const res = await this.api.editPersonalPost(post.postId, await this.siteKeys.seal(mine, body));
      if (this.anopodId() !== mine) return null;
      if (res.ok) {
        this.posts.update((list) => list.map((one) => (one.postId === post.postId ? { ...one, body, editedAt: res.body.editedAt } : one)));
        this.editing.set(null);
      }
      return res;
    }, { postId: post.postId });
  }

  /** Delete on one of the owner's posts: the confirmation box first, then /delete-site-post; the post leaves the screen. A post that is gone already (404) leaves it too. */
  protected async removePost(post: SitePostItem): Promise<void> {
    const words = this.t().site;
    const yes = await askConfirm(this.dialog, { title: words.deleteTitle, lines: [], notes: [words.deleteText], confirmLabel: words.delete, danger: true });
    if (!yes) return;
    await this.act(async () => {
      const mine = this.anopodId();
      const res = await this.api.deleteSitePost(post.postId);
      if (this.anopodId() !== mine) return null;
      if (!res.ok && res.status !== 404) return res;
      this.posts.update((list) => list.filter((one) => one.postId !== post.postId));
      return null;
    }, { postId: post.postId });
  }

  /**
   * One button's call: the page's buttons wait while it runs. A refusal
   * shows as its reason, a thrown error as its message, where the button
   * stands (`where`): inside the post when the button was a post's own,
   * under the followers for Remove, under the few lines for Save, and
   * under the Follow row otherwise, which is where Ask to follow,
   * Unfollow, Approve and Decline stand. Every answer is counted, so
   * that a read which began before it is made again (load). When the
   * address has moved on to another site meanwhile, nothing is drawn: a
   * call's own body leaves that site's page alone in the same way.
   */
  private async act(call: () => Promise<ApiResponse<unknown> | null>, where: 'top' | 'people' | 'about' | { postId: string } = 'top'): Promise<void> {
    if (this.busy()) return;
    const site = this.anopodId();
    this.busy.set(true);
    this.error.set(null);
    this.peopleError.set(null);
    this.aboutError.set(null);
    this.postActionError.set(null);
    const fail = (text: string): void => {
      if (this.anopodId() !== site) return;
      if (where === 'top') this.error.set(text);
      else if (where === 'people') this.peopleError.set(text);
      else if (where === 'about') this.aboutError.set(text);
      else this.postActionError.set({ postId: where.postId, text });
    };
    try {
      const res = await call();
      this.answers += 1;
      if (res && !res.ok) fail(reasonOf(res));
    } catch (err) {
      this.answers += 1;
      fail(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy.set(false);
    }
  }
}
