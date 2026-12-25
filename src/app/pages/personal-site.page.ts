import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Router, RouterLink } from '@angular/router';
import { AvatarComponent } from '../components/avatar.component';
import { LevelComponent } from '../components/level.component';
import { askConfirm } from '../components/confirm-dialog.component';
import { LivePostComponent } from '../components/live-post.component';
import { LockedPictureComponent } from '../components/locked-picture.component';
import { PostFeedbackComponent } from '../components/post-feedback.component';
import { PostVideoUploadComponent } from '../components/post-video-upload.component';
import { PostVideoComponent } from '../components/post-video.component';
import { POST_MAX_CHARS, POST_MAX_PICTURES, POST_PICTURE_JPEG, POST_PICTURE_SIDE, SITE_POSTS_PAGE } from '../constants';
import { redrawImage } from '../images';
import { CryptoService } from '../services/crypto.service';
import { LanguageService } from '../services/language.service';
import { LiveStatusService } from '../services/live-status.service';
import { ApiResponse, reasonOf } from '../services/log.service';
import { Image, MasterpodApiService, PersonalSiteItem, SiteItem, SitePostItem, VideoLimits } from '../services/masterpod-api.service';
import { SessionService } from '../services/session.service';
import { SiteKeysService } from '../services/site-keys.service';
import { SiteVideosService } from '../services/site-videos.service';
import { postPictureSentence, refusalOf } from '../sites';
import { videoFacts, videoLength } from '../video-file';

/** A picture the owner picked for a new post: the redrawn JPEG, and an address of the browser's own for showing it before it is sent. */
interface PickedPicture {
  blob: Blob;
  url: string;
}

/**
 * One personal site (wallet spec 19; masterpod spec 43), at
 * /sites/personal/<the personal anoPod's id>, in every edition. A personal
 * site is a person's own page. Everybody can open it and sees whose it is,
 * with the level that the owner's anoScore gives them beside the username
 * (level.component.ts), the few lines its owner wrote and how many follow it. Its posts are for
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
 * The site's owner has more. In the place of the number of followers
 * stand two buttons: the number itself, which opens the followers page
 * (site-followers.page), where the owner approves and declines who asks
 * to follow and removes a follower; and About, which opens the About
 * page (site-about.page), where the sentences on what the site is stand
 * and where the owner reads and writes the few lines, which the owner's
 * own page does not draw. While somebody asks to follow, one line under
 * the two buttons says how many ask and leads to the followers page:
 * the page reads /list-site-follow-requests for that number alone, when
 * it opens and at Refresh, and draws no row of it. Then a box for a new
 * post, a text and up to POST_MAX_PICTURES pictures, each redrawn by
 * this wallet first; and Edit and Delete on each post. A text is
 * encrypted by this wallet before it is sent. The pictures go to the
 * masterpod in the clear, as a business's do: it has each one checked
 * and then encrypts it to the site's key.
 *
 * Since the likes and comments (wallet spec 20; masterpod spec 44) every
 * post has Like and Comments under it for the owner and the followers,
 * drawn by post-feedback.component while this wallet holds the site's
 * keys: a comment here is encrypted under the site's text key, as a
 * post's text is. The owner deletes every comment and replies.
 *
 * A refusal is drawn where its button stands: of a post's own button
 * inside that post, and of the buttons of the page's top under the
 * Follow row. A read that was on its way while a button's answer came
 * is made again, as on a business's site. An answer that comes after
 * the address has moved on to another site changes nothing on that
 * site's page.
 *
 * Since the live streams of the sites (the plan is
 * forclaude/live-streams-plan-1.md) the owner's box for a new post has
 * one more button, "Go live", which opens the streamer's page
 * (go-live.page). A post that is a live stream's has the live picture
 * in it, for the followers, or the words on how long it was live
 * (live-post.component); its text may be empty, and its owner may empty
 * it. While this page is open, the status request that the shell sends
 * every five seconds says whether the site is live
 * (live-status.service): when a live stream appears whose post is not
 * on the screen, the page reads the site's newest posts by itself and
 * puts them on top of the posts on the screen (loadNewest). That and
 * the read after a video's post is written are the reads here that no
 * tap asks for.
 *
 * A post can have one video in the place of its pictures (the plan is
 * forclaude/video-in-the-wallet-plan-2.md), as on a business's site
 * (site.page says how the owner adds one and what the page shows while
 * it is sent, converted and checked). What differs here: the masterpod
 * encrypts the video and its still picture to a key pair of that one
 * video, which this wallet works out from the site's secret and the
 * video's id, and which the wallet of every follower whom the owner
 * approved works out too (site-keys.service's videoPair). Only the owner
 * and those followers are handed the video. The post's text goes with
 * the upload's start as ciphertext, as with any post here.
 */
@Component({
  selector: 'app-personal-site-page',
  imports: [FormsModule, RouterLink, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressBarModule, AvatarComponent, LevelComponent, LivePostComponent, LockedPictureComponent, PostFeedbackComponent, PostVideoComponent, PostVideoUploadComponent],
  template: `
    @if (site(); as s) {
      <section class="page">
        <a class="back" routerLink="/sites"><mat-icon>arrow_back</mat-icon> {{ t().site.backToSites }}</a>
        <header class="who">
          <app-avatar [anopodId]="s.anopodId" [username]="s.username" [size]="72" />
          <div class="texts">
            <h1>{{ s.name }}</h1>
            <div class="line"><code>{{ s.username }}</code> <app-level [anopodId]="s.anopodId" /></div>
            <div class="line">{{ t().sites.personal }}</div>
          </div>
        </header>
        @if (!own()) {
          <p class="what">{{ t().site.personalWhat(s.name) }}</p>
        }
        <div class="follow">
          @if (own()) {
            <a mat-stroked-button [routerLink]="['/sites', 'personal', s.anopodId, 'followers']">{{ t().sites.followers(s.followers) }}</a>
            <a mat-stroked-button [routerLink]="['/sites', 'personal', s.anopodId, 'about']">{{ t().site.about }}</a>
          } @else {
            <span>{{ t().sites.followers(s.followers) }}</span>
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
          @if (openRequests() > 0) {
            <a class="asks" [routerLink]="['/sites', 'personal', s.anopodId, 'followers']">
              <mat-icon>person_add</mat-icon>
              <span class="words">{{ t().site.asks(openRequests()) }}</span>
              <mat-icon>chevron_right</mat-icon>
            </a>
          }
          @if (asksError(); as text) {
            <p class="error">{{ text }}</p>
          }

          <h2>{{ t().site.newPost }}</h2>
          <app-post-video-upload />
          @if (!videos.sending()) {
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
            @if (videoPick(); as one) {
              <p class="videopick">
                <span>{{ t().keepers.videoPicked(one.milliseconds === null ? '' : length(one.milliseconds)) }}</span>
                <button mat-icon-button type="button" (click)="removeVideo()" [attr.aria-label]="t().site.removeVideo"><mat-icon>close</mat-icon></button>
              </p>
            }
            @if (s.video; as video) {
              <p class="muted hint">{{ t().site.mediaHintPersonal(picturesMax, minutes(video.maxSeconds)) }}</p>
              @if (video.left <= 0) {
                <p class="muted hint">{{ videoLimitText(video) }}</p>
              }
            } @else {
              <p class="muted hint">{{ t().site.picturesHintPersonal(picturesMax) }}</p>
            }
            @if (readingVideo()) {
              <mat-progress-bar mode="indeterminate" />
            }
            <div class="buttons">
              <input #file type="file" name="pictures" accept="image/*" multiple hidden (change)="picturesChosen($event)" />
              <button mat-stroked-button type="button" (click)="file.click()" [disabled]="posting() || preparing() || readingVideo() || picked().length >= picturesMax">{{ t().site.addPictures }}</button>
              @if (s.video; as video) {
                @if (video.left > 0 && !videos.busy()) {
                  <input #videoFile type="file" name="video" accept="video/*" hidden (change)="videoChosen($event, video)" />
                  <button mat-stroked-button type="button" (click)="videoFile.click()" [disabled]="posting() || preparing() || readingVideo() || !keysHeld()">{{ t().site.addVideo }}</button>
                }
              }
              <button mat-flat-button type="button" (click)="post()" [disabled]="posting() || preparing() || readingVideo() || busy() || !keysHeld() || (!postText().trim() && picked().length === 0 && videoPick() === null)">{{ t().site.post }}</button>
              <a mat-stroked-button [routerLink]="['/sites', 'personal', s.anopodId, 'live']"><mat-icon>videocam</mat-icon> {{ t().live.goLive }}</a>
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
                <button mat-flat-button type="button" (click)="saveEdit(post)" [disabled]="busy() || editText() === post.body || (!editText().trim() && post.pictures.length === 0 && !post.liveStream && !post.video)">{{ t().common.save }}</button>
                <button mat-button type="button" (click)="editing.set(null)" [disabled]="busy()">{{ t().common.cancel }}</button>
              </div>
            } @else if (post.unreadable) {
              @if (keysHeld()) {
                <p class="muted">{{ own() ? t().site.cannotReadOwn : t().site.cannotRead }}</p>
              }
            } @else if (post.body) {
              <p class="text">{{ post.body }}</p>
            }
            @if (post.liveStream; as live) {
              <app-live-post [live]="live" [siteId]="s.anopodId" [siteName]="s.name" [username]="s.username" [personal]="true" [own]="own()" [postId]="post.postId" />
            }
            @if (post.video; as video) {
              <div class="video"><app-post-video [video]="video" [siteId]="s.anopodId" [personal]="true" [again]="round()" /></div>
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
              <app-post-feedback [postId]="post.postId" [siteId]="s.anopodId" [personal]="true" [owner]="own()" [likesAt]="post.likes" [commentsAt]="post.comments ?? 0" [likedAt]="post.liked ?? false" [listed]="listed()" [liveStreamId]="post.liveStream?.liveStreamId ?? null" (answered)="feedbackAnswered()" />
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
    .asks { display: flex; align-items: center; gap: 12px; margin: 12px 0 4px; padding: 10px 12px; border-radius: 12px; background: var(--mat-sys-secondary-container); color: var(--mat-sys-on-secondary-container); text-decoration: none; }
    .asks .words { flex: 1; min-width: 0; font-weight: 500; }
    .wide { width: 100%; }
    .hint { margin: 0 0 8px; font-size: 13px; }
    .buttons { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 8px 0; }
    .text { white-space: pre-wrap; overflow-wrap: anywhere; margin: 4px 0 8px; }
    .post { border-top: 1px solid var(--mat-sys-outline-variant); padding: 12px 0 4px; }
    .when { font-size: 12px; color: var(--mat-sys-on-surface-variant); }
    .pictures { display: grid; grid-template-columns: repeat(2, 1fr); align-items: start; gap: 4px; margin: 4px 0 8px; }
    .pictures.one { grid-template-columns: 1fr; }
    .video { margin: 4px 0 8px; }
    .videopick { display: flex; align-items: center; gap: 4px; margin: 4px 0; }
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
  /** A video of this pod's own, from the address: the notification that a video was not posted names it, and the page shows where it stands. */
  readonly video = input<string>();

  protected readonly session = inject(SessionService);
  protected readonly videos = inject(SiteVideosService);
  private readonly api = inject(MasterpodApiService);
  private readonly crypto = inject(CryptoService);
  private readonly siteKeys = inject(SiteKeysService);
  private readonly dialog = inject(MatDialog);
  private readonly liveStatus = inject(LiveStatusService);
  private readonly router = inject(Router);
  protected readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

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
  /** This wallet holds the site's keys: it opened its wrapped copy of the site's secret. Without them no post opens, and the owner cannot post. */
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

  /** For the owner: how many pods ask to follow the site. While it is above 0, one line under the page's head says so and leads to the followers page. */
  protected readonly openRequests = signal(0);
  /** The reason of a read of that number that failed, drawn where the line would stand. */
  protected readonly asksError = signal<string | null>(null);
  /** The owner's new post: its text, the pictures picked for it, whether picked files are still being drawn again, whether the post is on its way, and why it was refused. */
  protected readonly postText = signal('');
  protected readonly picked = signal<PickedPicture[]>([]);
  protected readonly preparing = signal(false);
  protected readonly posting = signal(false);
  protected readonly postError = signal<string | null>(null);
  /** The video that the owner picked for the new post, with its length when the browser could read it; and whether a picked file's length is still being read. */
  protected readonly videoPick = signal<{ file: File; milliseconds: number | null } | null>(null);
  protected readonly readingVideo = signal(false);
  /** The picks of a video counted, so the length of a file that was put away meanwhile is dropped. */
  private picks = 0;
  /** The video of the address that this page has asked site-videos.service to show, by its id: asked once a page. */
  private looked = '';
  /** The post whose text the owner is changing, by its id, and the text in the box. */
  protected readonly editing = signal<string | null>(null);
  protected readonly editText = signal('');
  /** The reads counted, so an answer for a site that the page has left is dropped. */
  private readCount = 0;
  /** The reads of the number of requests counted by themselves, so that an answer which a later read of it overtook is dropped. */
  private asksReads = 0;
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
        this.openRequests.set(0);
        this.asksError.set(null);
        this.editing.set(null);
        this.error.set(null);
        this.postText.set('');
        this.postError.set(null);
        this.dropPicked();
        this.picks += 1;
        this.videoPick.set(null);
        this.liveStatus.site.set(this.anopodId());
        void this.load();
      });
    });
    // The status request says that this site is live with a live stream whose post is not on the screen: the newest posts are read and put on top. It is looked at with every status answer; how often one live stream is read for is the status service's rule (mayRead).
    effect(() => {
      const heard = this.liveStatus.siteLive();
      untracked(() => {
        if (heard === null || heard.liveStreamId === null || heard.site !== this.anopodId()) return;
        if (this.loadingPosts() || this.posts().some((post) => post.liveStream?.liveStreamId === heard.liveStreamId)) return;
        if (this.liveStatus.mayRead(heard.liveStreamId)) void this.loadNewest();
      });
    });
    // The masterpod has written the post of a video that this wallet sent: this pod's own site is read again, as after a post that the page sent itself. So the post stands in the list, and the box knows how many videos of the day are left.
    effect(() => {
      const posted = this.videos.posted();
      untracked(() => {
        if (posted > 0 && this.own()) void this.load();
      });
    });
    // A video that was not posted gives its text back to the box, once, when the box is empty: also when another page of the wallet was open at the moment it ended, because the mark of "once" is site-videos.service's and not this page's.
    effect(() => {
      const up = this.videos.upload();
      const own = this.own();
      untracked(() => {
        if (up === null || !own) return;
        const text = this.videos.takeTextBack();
        if (text !== null && this.postText() === '') this.postText.set(text);
      });
    });
    // The address names a video of this pod's own: the page shows where it stands, once the site is read and is this pod's, and once no other upload is held. An outcome that stands there is put away by its OK first.
    effect(() => {
      const videoId = this.video();
      const own = this.own();
      const held = this.videos.upload();
      if (videoId === undefined || !own || held !== null || videoId === this.looked) return;
      this.looked = videoId;
      untracked(() => void this.videos.look(videoId));
    });
    inject(DestroyRef).onDestroy(() => {
      this.gone = true;
      this.picks += 1;
      this.dropPicked();
      if (this.liveStatus.site() === this.anopodId()) this.liveStatus.site.set(null);
    });
  }

  /** A video's length as it stands on its still picture: 3:00. */
  protected length(milliseconds: number): string {
    return videoLength(milliseconds);
  }

  /** The longest video in whole minutes, for the sentences that name it. */
  protected minutes(seconds: number): number {
    return Math.floor(seconds / 60);
  }

  /** The sentence for a pod that has sent its videos of 24 hours, with about how long until it can send one more, when the masterpod named that moment. */
  protected videoLimitText(video: VideoLimits): string {
    const words = this.t().site;
    const reached = words.videoLimitReached(video.perDay);
    const left = video.nextAt === null ? Number.NaN : Date.parse(video.nextAt) - Date.now();
    if (Number.isNaN(left)) return reached;
    const minutes = Math.max(1, Math.ceil(left / 60_000));
    return `${reached} ${minutes < 60 ? words.videoMoreInMinutes(minutes) : words.videoMoreInHours(Math.round(minutes / 60))}`;
  }

  /** The phone's picker handed a video over for the new post: taken as on a business's site (site.page's videoChosen). A pick that is taken takes the place of the pictures that were picked. */
  protected async videoChosen(event: Event, limit: VideoLimits): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file === undefined || this.readingVideo() || this.posting() || this.preparing()) return;
    const pick = ++this.picks;
    this.postError.set(null);
    this.videoPick.set(null);
    if (file.size > limit.maxFileBytes) {
      this.postError.set(this.t().keepers.videoTooLarge(Math.floor(limit.maxFileBytes / 1_073_741_824)));
      return;
    }
    this.readingVideo.set(true);
    const facts = await videoFacts(file);
    this.readingVideo.set(false);
    if (pick !== this.picks) return;
    if (facts !== null && facts.seconds >= limit.maxSeconds + 1) {
      this.postError.set(this.t().keepers.videoTooLong(this.minutes(limit.maxSeconds)));
      return;
    }
    this.dropPicked();
    this.videoPick.set({ file, milliseconds: facts === null ? null : Math.round(facts.seconds * 1000) });
  }

  /** The picked video is taken off the new post. */
  protected removeVideo(): void {
    this.picks += 1;
    this.videoPick.set(null);
    this.postError.set(null);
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
   * says so. For the owner the number of requests to follow is read
   * beside it, from the same moment on, so that the line on who asks
   * stands when the page is first drawn; not when `asks` is false: the
   * read after a new post leaves the number as it stands.
   */
  protected async load(asks = true): Promise<void> {
    const read = ++this.readCount;
    const anopodId = this.anopodId();
    if (asks && anopodId === this.session.anopodId()) void this.loadAsks();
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
    } catch (err) {
      if (read === this.readCount) this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      if (read === this.readCount) this.loadingPosts.set(false);
    }
  }

  /**
   * The newest posts of the site, read by the page itself when the site
   * has gone live: the first SITE_POSTS_PAGE posts, put on top of the
   * posts on the screen. A post that stands on the screen takes the
   * values that came, and the posts further down stay, also the ones that
   * Show older brought. When the screen holds no post, when none of the
   * posts that came stands on it, and when a button's answer came
   * meanwhile, the page is read as Refresh reads it. A read that fails
   * says nothing: no tap asked for it.
   */
  private async loadNewest(): Promise<void> {
    if (this.loadingPosts()) return;
    if (this.posts().length === 0) return this.load(false);
    const read = this.readCount;
    const answers = this.answers;
    const anopodId = this.anopodId();
    let whole = false;
    this.loadingPosts.set(true);
    try {
      const res = await this.api.listSitePosts(anopodId, { limit: SITE_POSTS_PAGE });
      // The texts are opened into copies: the answer itself stays as it came (site-keys.service says why).
      const came = res.ok ? await this.siteKeys.openPosts(res.body.posts, () => anopodId) : [];
      if (read !== this.readCount || !res.ok) return;
      const shown = new Set(this.posts().map((post) => post.postId));
      if (answers !== this.answers || !came.some((post) => shown.has(post.postId))) {
        whole = true;
        return;
      }
      const byId = new Map(came.map((post) => [post.postId, post]));
      // New is what was written after the newest post on the screen. A post that came and is older, as one that moved up into the first page because a post above it was deleted, is not put on top.
      const newest = Math.max(...this.posts().map((post) => post.seq));
      this.posts.update((list) => [...came.filter((post) => !shown.has(post.postId) && post.seq > newest), ...list.map((post) => byId.get(post.postId) ?? post)]);
      // `listed` stays: a post that stands on the screen keeps what its own buttons have shown since, as a like of this pod.
    } catch {
      // Nothing is said: the next read brings the posts.
    } finally {
      if (read === this.readCount) this.loadingPosts.set(false);
      if (whole) void this.load(false);
    }
  }

  /** An answer of a button under a post has come (post-feedback.component). It counts as an answer of one of the page's own buttons, so a read of the list that was on its way, and that may hold the post's three values of before, is made again. */
  protected feedbackAnswered(): void {
    this.answers += 1;
  }

  /** For the owner: how many pods ask to follow, from /list-site-follow-requests. The page takes the number of that answer and draws no row of it: the people who ask stand on the followers page. An answer that a later read of the number overtook, or that comes after the address has moved on, is dropped. */
  private async loadAsks(): Promise<void> {
    const read = ++this.asksReads;
    const mine = this.anopodId();
    this.asksError.set(null);
    try {
      const res = await this.api.listSiteFollowRequests();
      if (read !== this.asksReads || this.anopodId() !== mine) return;
      if (res.ok) this.openRequests.set(res.body.open);
      else this.asksError.set(reasonOf(res));
    } catch (err) {
      if (read === this.asksReads && this.anopodId() === mine) this.asksError.set(err instanceof Error ? err.message : String(err));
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

  /** Pictures picked for the new post: each is redrawn to at most POST_PICTURE_SIDE pixels on its longer side, as a fresh JPEG, and shown small until the post is sent, as on a business's site (site.page). */
  protected async picturesChosen(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = [...(input.files ?? [])];
    input.value = '';
    if (this.preparing() || this.posting()) return;
    this.preparing.set(true);
    this.postError.set(null);
    // Pictures take the place of a picked video: a post has one video, or pictures.
    if (files.length > 0) this.removeVideo();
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
   * it could not see it and reads the posts again. A post with a picked
   * video is not sent here: its file and its text go to
   * site-videos.service, which seals the text.
   */
  protected async post(): Promise<void> {
    if (this.posting() || this.preparing()) return;
    const video = this.videoPick();
    const limits = this.site()?.video ?? null;
    if (video !== null && limits === null) {
      // Videos were on when the video was picked and are off now: nothing is sent, so that the text does not go out as a post without its video.
      this.picks += 1;
      this.videoPick.set(null);
      this.postError.set(this.t().keepers.videoFailed);
      return;
    }
    if (video !== null && limits !== null) {
      // A post with a video: the file and the text go to site-videos.service, which seals the text, and the masterpod writes the post when the video has been converted and checked. The box is emptied; the upload stands over it.
      this.postError.set(null);
      this.videos.start(video.file, this.postText(), limits);
      this.picks += 1;
      this.videoPick.set(null);
      this.postText.set('');
      return;
    }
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
   * and under the Follow row otherwise, which is where Ask to follow and
   * Unfollow stand. Every answer is counted, so that a read which began
   * before it is made again (load). When the address has moved on to
   * another site meanwhile, nothing is drawn: a call's own body leaves
   * that site's page alone in the same way.
   */
  private async act(call: () => Promise<ApiResponse<unknown> | null>, where: 'top' | { postId: string } = 'top'): Promise<void> {
    if (this.busy()) return;
    const site = this.anopodId();
    this.busy.set(true);
    this.error.set(null);
    this.postActionError.set(null);
    const fail = (text: string): void => {
      if (this.anopodId() !== site) return;
      if (where === 'top') this.error.set(text);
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
