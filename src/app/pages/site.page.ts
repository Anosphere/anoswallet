import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Router, RouterLink } from '@angular/router';
import { millionthsToAnos } from '../amounts';
import { AvatarComponent } from '../components/avatar.component';
import { LevelComponent } from '../components/level.component';
import { askConfirm } from '../components/confirm-dialog.component';
import { LivePostComponent } from '../components/live-post.component';
import { PostFeedbackComponent } from '../components/post-feedback.component';
import { PostVideoUploadComponent } from '../components/post-video-upload.component';
import { PostVideoComponent } from '../components/post-video.component';
import { POST_MAX_CHARS, POST_MAX_PICTURES, POST_PICTURE_JPEG, POST_PICTURE_SIDE, REPORT_MAX_CHARS, SITE_POSTS_PAGE } from '../constants';
import { countryName } from '../countries';
import { redrawImage } from '../images';
import { ConfigService } from '../services/config.service';
import { CryptoService } from '../services/crypto.service';
import { LanguageService } from '../services/language.service';
import { LiveStatusService } from '../services/live-status.service';
import { ApiResponse, reasonOf } from '../services/log.service';
import { Image, MasterpodApiService, PersonalSiteItem, SiteItem, SitePostItem, VideoLimits } from '../services/masterpod-api.service';
import { SessionService } from '../services/session.service';
import { SiteVideosService } from '../services/site-videos.service';
import { postPictureSentence, refusalOf, siteLink, sitePictureSrc } from '../sites';
import { videoFacts, videoLength } from '../video-file';

/** A picture the owner picked for a new post: the redrawn JPEG, and an address of the browser's own for showing it before it is sent. */
interface PickedPicture {
  blob: Blob;
  url: string;
}

/**
 * One site (wallet spec 16.2 to 16.4; masterpod spec 41), at
 * /sites/<the business pod's id>, in every edition: /get-site and the
 * first SITE_POSTS_PAGE posts of /list-site-posts when it opens and at
 * Refresh, and older posts by Show older. Nothing is read on a timer.
 * An address that names a personal anoPod's site (wallet spec 19) leads
 * on to that site's own page, personal-site.page.
 *
 * The top says what the business is, from the masterpod's own facts: its
 * picture and its name, which two moderators looked at and which no route
 * changes; its username, with the level that the business pod's anoScore
 * gives it beside it (level.component.ts); "Registered business" or "A person who runs the
 * business as themselves"; its country; and "pending anoCheck" or
 * "anoChecked", with a sentence that says what the word means and gives
 * the day of the approval and, while the business is pending, the day it
 * becomes anoChecked. The words are drawn by this page from what the
 * masterpod answers, never from anything a site wrote. A business whose
 * license is not paid has one more line, which says that it is not
 * active. Then how many follow the site, Follow (one tap; the business
 * is not asked) or Unfollow, which since the anoBox (wallet spec 17.4)
 * asks once in the confirmation box, Report business, the few lines the business
 * wrote about itself, and the posts, the newest first: the day, the text,
 * the pictures.
 *
 * A picture is a plain picture tag whose address is
 * /site-pictures/<post id>/<number> (sitePictureSrc): the browser fetches
 * it by itself and keeps it. The list of posts gives each picture's width
 * and height, so its place is kept before it has come. A picture is drawn
 * as wide as its place and never higher than 720 pixels or seven tenths of
 * the screen, whole: a very tall one gets narrower, it is never cut. A
 * picture that could not be fetched has a line of words in its place, and
 * Refresh asks for it again.
 *
 * Report business, for everybody but the business itself, stands under
 * the Follow row and, on a site that can be paid on, under its pay
 * buttons, and above the lines and the posts that the site wrote, so
 * that no line and no post of a site can push it out of reach. It opens
 * a box in place: what the moderators
 * do with a report, a text box, Send the report. The report goes to the
 * moderators (/report-business).
 *
 * The site's own business pod has the button About beside the number of
 * its followers. It opens the About page (site-about.page), where the
 * sentences on what the site is stand and where the business writes the
 * few lines about itself; its own site page does not draw those lines.
 * While its license is paid it has two things more: a box for a new post
 * (a text, and up to POST_MAX_PICTURES pictures, each redrawn by this
 * wallet to at most POST_PICTURE_SIDE pixels on its longer side before it
 * is sent), and Edit and Delete on each post. While the license is not
 * paid, the box is gone and a post keeps Delete alone. A post that
 * a moderator took down is still shown to its owner, marked so.
 *
 * In the moderator edition every post has one button more, Take down,
 * which asks once in the confirmation box.
 *
 * Since the likes and comments (wallet spec 20; masterpod spec 44) every
 * post that stands has Like and Comments under it, drawn by
 * post-feedback.component with the three values that the list of posts
 * brings: how many like the post, how many comments stand under it, and
 * whether this pod likes it. The site's own business pod deletes every
 * comment there and replies; while its license is not paid it writes no
 * comment and no reply, as it writes no post.
 *
 * Since paying on a business site (wallet spec 21; masterpod spec 45) a
 * site that can be paid on has its pay buttons right under the Follow
 * row, for everybody but the business itself: one for each pay button
 * that the business made, with its words and its amount, and after them
 * the open Pay. Each leads to the payment screen, site-pay.page. A site
 * can be paid on while the masterpod hands out the account that receives
 * (`payTo`): the business has picked one and its license is paid. The
 * business itself has one line there in their place, which says whether
 * people can pay on the site and leads to its Payments page.
 *
 * A refusal of a post's own button (Save, Delete, Take down) is drawn
 * inside that post, where the person is looking. A read that was on its
 * way while a button's answer came is made again, so it cannot put back
 * what the button changed.
 *
 * Since the live streams of the sites (the plan is
 * forclaude/live-streams-plan-1.md) the box for a new post has one more
 * button, "Go live", which opens the streamer's page (go-live.page). A
 * post that is a live stream's has the live picture in it, or the words
 * on how long it was live (live-post.component); its text may be empty,
 * and its owner may empty it. While this page is open, the status
 * request that the shell sends every five seconds says whether the site
 * is live (live-status.service): when a live stream appears whose post
 * is not on the screen, the page reads the site's newest posts by itself
 * and puts them on top of the posts on the screen (loadNewest). That
 * and the read after a video's post is written (below) are the reads
 * here that no tap asks for.
 *
 * A post can have one video in the place of its pictures (the plan is
 * forclaude/video-in-the-wallet-plan-2.md). While the masterpod has
 * videos on (/get-site hands the owner `video`), the box for a new post
 * has one more button, "Add a video", which opens the phone's own picker
 * for one video. The page reads the picked video's length before a byte
 * is sent: a video that is a second or more longer than the longest, and
 * a file of more bytes than the masterpod takes, is not taken, and the
 * page says why. A pick of a video takes the place of picked pictures,
 * and the other way round. Post then hands the file and the text to
 * site-videos.service, which sends the file in parts; the masterpod has
 * the video converted and checked and writes the post by itself. The
 * upload stands over the box (post-video-upload.component): the bar,
 * at 100 percent the sentence that the wallet can be closed, and at the
 * end that the video is posted or why it was not. While parts are on
 * their way the box itself is not drawn, and while the video is
 * converted and checked, the box has no "Add a video": a pod sends one
 * video at a time. When the post is written, the page reads its site and
 * its posts again by itself. A video that was not posted gives its text
 * back to the box, once. The notification that a video was not
 * posted leads here with the video's id in the address (`video`): the
 * page then asks where that video stands and shows why. A post that has
 * a video shows it where its pictures would stand
 * (post-video.component): the still picture with a play button and the
 * video's length, and the browser's own player from the tap on.
 */
@Component({
  selector: 'app-site-page',
  imports: [FormsModule, RouterLink, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressBarModule, AvatarComponent, LevelComponent, LivePostComponent, PostFeedbackComponent, PostVideoComponent, PostVideoUploadComponent],
  template: `
    @if (site(); as s) {
      <section class="page">
        <a class="back" routerLink="/sites"><mat-icon>arrow_back</mat-icon> {{ t().site.backToSites }}</a>
        <header class="who">
          <app-avatar [anopodId]="s.anopodId" [username]="s.username" [size]="72" />
          <div class="texts">
            <h1>{{ s.name }}</h1>
            <div class="line"><code>{{ s.username }}</code> <app-level [anopodId]="s.anopodId" /></div>
            <div class="line">{{ s.kind === 'registered' ? t().site.registered : t().site.solo }} · {{ country(s.country) }}</div>
          </div>
        </header>
        @if (s.anoCheck && s.approvedAt) {
          <p class="check">
            <span class="word" [class.checked]="s.anoCheck === 'checked'">{{ s.anoCheck === 'checked' ? t().sites.checked : t().sites.pending }}</span>
            @if (s.anoCheck === 'checked') {
              {{ t().site.checkedWhat(dayOf(s.approvedAt)) }}
            } @else if (s.anoCheckedAt) {
              {{ t().site.pendingWhat(dayOf(s.approvedAt), dayOf(s.anoCheckedAt)) }}
            }
          </p>
        }
        @if (!s.active) {
          <p class="inactive">{{ own() ? t().site.notActiveOwn : t().site.notActive }}</p>
          @if (own()) {
            <a mat-stroked-button routerLink="/license">{{ t().sites.toLicense }}</a>
          }
        }
        <div class="follow">
          <span>{{ t().sites.followers(s.followers) }}</span>
          @if (own()) {
            <a mat-stroked-button [routerLink]="['/sites', s.anopodId, 'about']">{{ t().site.about }}</a>
          } @else if (s.following) {
            <span class="muted">{{ t().site.youFollow }}</span>
            <button mat-stroked-button type="button" (click)="unfollow()" [disabled]="busy()">{{ t().site.unfollow }}</button>
          } @else {
            <button mat-flat-button type="button" (click)="follow()" [disabled]="busy()">{{ t().site.follow }}</button>
          }
        </div>
        @if (!own() && s.payTo) {
          <div class="pay">
            @for (button of s.payButtons ?? []; track button.buttonId) {
              <a mat-stroked-button class="paybutton" [routerLink]="['/sites', s.anopodId, 'pay', button.buttonId]">{{ t().site.payButton(button.what, anos(button.amount)) }}</a>
            }
            <a mat-flat-button class="paybutton" [routerLink]="['/sites', s.anopodId, 'pay']">{{ (s.payButtons ?? []).length > 0 ? t().site.payOther : t().site.pay }}</a>
          </div>
        }
        @if (own() && s.active && s.payTo !== undefined) {
          <p class="muted hint">{{ s.payTo ? t().site.ownPay : t().site.ownNoPay }} <a routerLink="/payments">{{ t().site.toPayments }}</a></p>
        }
        @if (error(); as text) {
          <p class="error">{{ text }}</p>
        }
        @if (!own()) {
          <div class="report">
            @if (reporting()) {
              <h2>{{ t().site.reportTitle }}</h2>
              <p>{{ t().site.reportWhat }}</p>
              <mat-form-field appearance="outline" class="wide" subscriptSizing="dynamic">
                <mat-label>{{ t().site.reportLabel }}</mat-label>
                <textarea matInput rows="4" [maxlength]="reportMax" [ngModel]="reportWords()" (ngModelChange)="reportWords.set($event)"></textarea>
              </mat-form-field>
              <div class="buttons">
                <button mat-flat-button type="button" (click)="sendReport()" [disabled]="busy() || !reportWords().trim()">{{ t().site.reportSend }}</button>
                <button mat-button type="button" (click)="reporting.set(false)" [disabled]="busy()">{{ t().common.cancel }}</button>
              </div>
            } @else {
              <button mat-button type="button" (click)="openReport()">{{ t().site.report }}</button>
            }
            @if (reportNote(); as text) {
              <p class="muted">{{ text }}</p>
            }
            @if (reportError(); as text) {
              <p class="error">{{ text }}</p>
            }
          </div>
        }

        @if (own() && !s.active) {
          <app-post-video-upload />
        }
        @if (own() && s.active) {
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
              <p class="muted hint">{{ t().site.mediaHint(picturesMax, minutes(video.maxSeconds)) }}</p>
              @if (video.left <= 0) {
                <p class="muted hint">{{ videoLimitText(video) }}</p>
              }
            } @else {
              <p class="muted hint">{{ t().site.picturesHint(picturesMax) }}</p>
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
                  <button mat-stroked-button type="button" (click)="videoFile.click()" [disabled]="posting() || preparing() || readingVideo()">{{ t().site.addVideo }}</button>
                }
              }
              <button mat-flat-button type="button" (click)="post()" [disabled]="posting() || preparing() || readingVideo() || busy() || (!postText().trim() && picked().length === 0 && videoPick() === null)">{{ t().site.post }}</button>
              <a mat-stroked-button [routerLink]="['/sites', s.anopodId, 'live']"><mat-icon>videocam</mat-icon> {{ t().live.goLive }}</a>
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
        } @else if (!own() && s.about) {
          <h2>{{ t().site.about }}</h2>
          <p class="text">{{ s.about }}</p>
        }

        <h2>{{ t().site.posts }}</h2>
        @for (post of posts(); track post.postId) {
          <article class="post" [class.down]="post.takenDown">
            <div class="when">{{ lang.dateTime(post.createdAt) }}@if (post.editedAt) { · {{ t().site.edited }} }</div>
            @if (post.takenDown) {
              <p class="error">{{ t().site.takenDown }}</p>
            }
            @if (editing() === post.postId) {
              <mat-form-field appearance="outline" class="wide" subscriptSizing="dynamic">
                <textarea matInput rows="4" [maxlength]="postMax" [ngModel]="editText()" (ngModelChange)="editText.set($event)"></textarea>
              </mat-form-field>
              <div class="buttons">
                <button mat-flat-button type="button" (click)="saveEdit(post)" [disabled]="busy() || editText() === post.body || (!editText().trim() && post.pictures.length === 0 && !post.liveStream && !post.video)">{{ t().common.save }}</button>
                <button mat-button type="button" (click)="editing.set(null)" [disabled]="busy()">{{ t().common.cancel }}</button>
              </div>
            } @else if (post.body) {
              <p class="text">{{ post.body }}</p>
            }
            @if (post.liveStream; as live) {
              <app-live-post [live]="live" [siteId]="s.anopodId" [siteName]="s.name" [username]="s.username" [own]="own()" [postId]="post.postId" />
            }
            @if (post.video; as video) {
              <div class="video"><app-post-video [video]="video" [siteId]="s.anopodId" [again]="listed()" /></div>
            }
            @if (post.pictures.length > 0) {
              <div class="pictures" [class.one]="post.pictures.length === 1">
                @for (picture of post.pictures; track picture.number) {
                  @if (failed().has(src(post.postId, picture.number))) {
                    <p class="missing">{{ t().site.pictureFailed }}</p>
                  } @else {
                    <img [src]="src(post.postId, picture.number)" [attr.width]="picture.width" [attr.height]="picture.height" loading="lazy" [alt]="t().site.picture(picture.number)" (error)="pictureFailed(src(post.postId, picture.number))" />
                  }
                }
              </div>
            }
            @if (postActionError(); as refused) {
              @if (refused.postId === post.postId) {
                <p class="error">{{ refused.text }}</p>
              }
            }
            @if (!post.takenDown && (own() || config.moderatorEdition())) {
              <div class="buttons">
                @if (own() && s.active && editing() !== post.postId) {
                  <button mat-button type="button" (click)="startEdit(post)" [disabled]="busy()">{{ t().site.edit }}</button>
                }
                @if (own()) {
                  <button mat-button type="button" (click)="remove(post)" [disabled]="busy()">{{ t().site.delete }}</button>
                }
                @if (config.moderatorEdition() && !own()) {
                  <button mat-button type="button" (click)="takeDown(post, s)" [disabled]="busy()">{{ t().site.takeDown }}</button>
                }
              </div>
            }
            @if (!post.takenDown && post.likes !== undefined) {
              <app-post-feedback [postId]="post.postId" [siteId]="s.anopodId" [owner]="own()" [writes]="!own() || s.active" [likesAt]="post.likes" [commentsAt]="post.comments ?? 0" [likedAt]="post.liked ?? false" [listed]="listed()" [liveStreamId]="post.liveStream?.liveStreamId ?? null" (answered)="feedbackAnswered()" />
            }
          </article>
        } @empty {
          @if (postsLoaded() && !morePosts()) {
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
    .texts { min-width: 0; }
    h1 { font-size: 1.4rem; font-weight: 500; margin: 0; overflow-wrap: anywhere; }
    h2 { font-size: 1rem; font-weight: 500; margin: 20px 0 4px; }
    .line { color: var(--mat-sys-on-surface-variant); }
    .check { margin: 12px 0 4px; }
    .word { font-weight: 700; margin-right: 4px; }
    .word.checked { color: var(--mat-sys-primary); }
    .inactive { margin: 8px 0; padding: 8px 12px; border-radius: 8px; background: var(--mat-sys-error-container); color: var(--mat-sys-on-error-container); }
    .follow { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin: 12px 0 4px; }
    .pay { display: flex; align-items: flex-start; gap: 8px; flex-wrap: wrap; margin: 8px 0 4px; }
    /* A pay button's words are the business's own, up to a hundred characters: they wrap inside the button, which grows, and never run out of the page. */
    /* A pay button's words can run over several lines: the corners are those of a card, not of a pill, so that no line crosses the outline. */
    .paybutton { height: auto; min-height: 36px; max-width: 100%; padding-top: 6px; padding-bottom: 6px; border-radius: 12px; white-space: normal; overflow-wrap: anywhere; text-align: left; line-height: 1.3; }
    .wide { width: 100%; }
    .hint { margin: 0 0 8px; font-size: 13px; }
    .buttons { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin: 8px 0; }
    .text { white-space: pre-wrap; overflow-wrap: anywhere; margin: 4px 0 8px; }
    .post { border-top: 1px solid var(--mat-sys-outline-variant); padding: 12px 0 4px; }
    .post.down { opacity: 0.7; }
    .when { font-size: 12px; color: var(--mat-sys-on-surface-variant); }
    .pictures { display: grid; grid-template-columns: repeat(2, 1fr); align-items: start; gap: 4px; margin: 4px 0 8px; }
    .pictures.one { grid-template-columns: 1fr; }
    .pictures img { width: 100%; height: auto; max-height: min(720px, 70vh); object-fit: contain; display: block; border-radius: 8px; background: var(--mat-sys-surface-container); }
    .video { margin: 4px 0 8px; }
    .videopick { display: flex; align-items: center; gap: 4px; margin: 4px 0; }
    .picked { display: flex; gap: 8px; flex-wrap: wrap; margin: 8px 0; }
    .thumb { position: relative; display: inline-block; }
    .thumb img { width: 96px; height: 96px; object-fit: cover; border-radius: 8px; display: block; }
    .number { position: absolute; left: 4px; bottom: 4px; min-width: 20px; padding: 0 4px; border-radius: 10px; font-size: 12px; line-height: 20px; text-align: center; background: var(--mat-sys-surface); color: var(--mat-sys-on-surface); }
    .off { position: absolute; top: -8px; right: -8px; background: var(--mat-sys-surface); }
    .missing { margin: 0; padding: 12px; border-radius: 8px; font-size: 13px; background: var(--mat-sys-surface-container); color: var(--mat-sys-on-surface-variant); }
    .report { margin: 0 0 4px; }
    .report h2 { margin-top: 8px; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .error { color: var(--mat-sys-error); }
  `,
})
export class SitePage {
  /** The business pod whose site this is, from the address. */
  readonly anopodId = input.required<string>();
  /** A video of this pod's own, from the address: the notification that a video was not posted names it, and the page shows where it stands. */
  readonly video = input<string>();

  protected readonly session = inject(SessionService);
  protected readonly videos = inject(SiteVideosService);
  protected readonly config = inject(ConfigService);
  private readonly api = inject(MasterpodApiService);
  private readonly crypto = inject(CryptoService);
  private readonly dialog = inject(MatDialog);
  private readonly liveStatus = inject(LiveStatusService);
  private readonly router = inject(Router);
  protected readonly lang = inject(LanguageService);
  protected readonly t = this.lang.words;

  protected readonly postMax = POST_MAX_CHARS;
  protected readonly reportMax = REPORT_MAX_CHARS;
  protected readonly picturesMax = POST_MAX_PICTURES;

  /** The site as the masterpod last answered it; null until the first answer. */
  protected readonly site = signal<SiteItem | null>(null);
  /** The masterpod has no site for this id. */
  protected readonly notFound = signal(false);
  /** The reason of a read of the site that failed, or of Follow and Unfollow. */
  protected readonly error = signal<string | null>(null);
  /** The posts on the screen, the newest first. */
  protected readonly posts = signal<SitePostItem[]>([]);
  /** A read of the posts has come back, so the line for a site with no post may show. */
  protected readonly postsLoaded = signal(false);
  /** The last read of posts came back full, so older ones may be there. */
  protected readonly morePosts = signal(false);
  protected readonly loadingPosts = signal(false);
  protected readonly postsError = signal<string | null>(null);
  /** The addresses of the pictures that could not be fetched: each has a line of words in its place. A read of the site empties it, so Refresh makes their picture tags anew. */
  protected readonly failed = signal<ReadonlySet<string>>(new Set());
  /** The refusal of a post's own button (Save, Delete, Take down), drawn inside that post. */
  protected readonly postActionError = signal<{ postId: string; text: string } | null>(null);
  /** A button's call is on its way: the page's other buttons wait. */
  protected readonly busy = signal(false);
  /** True when the site is this pod's own. */
  protected readonly own = computed(() => this.site()?.anopodId === this.session.anopodId());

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
  /** The report box: open or not, its words, the line after a report was sent, and a refusal. */
  protected readonly reporting = signal(false);
  protected readonly reportWords = signal('');
  protected readonly reportNote = signal<string | null>(null);
  protected readonly reportError = signal<string | null>(null);
  /** The reads counted, so an answer for a site that the page has left is dropped. */
  private reads = 0;
  /** How many answers of the page's buttons have come. A read that began before the latest of them holds the site and the posts of before it, and is made again. */
  private answers = 0;
  /** How many reads of the list of posts the page has drawn. What stands under a post (post-feedback.component) takes the post's three values anew at each of them, also when a read brings the values of the read before. */
  protected readonly listed = signal(0);
  /** The running number of the oldest post that was read: where Show older goes on. It stays when the posts on the screen are deleted. */
  private oldestSeq: number | null = null;
  /** The page was left: a picture that is still being drawn again is dropped. */
  private gone = false;

  constructor() {
    // The site is read when the page opens and again when the address names another site.
    effect(() => {
      this.anopodId();
      untracked(() => {
        this.site.set(null);
        this.posts.set([]);
        this.postsLoaded.set(false);
        this.morePosts.set(false);
        this.oldestSeq = null;
        this.postActionError.set(null);
        this.reporting.set(false);
        this.reportNote.set(null);
        this.reportError.set(null);
        this.editing.set(null);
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

  /**
   * The phone's picker handed a video over for the new post. A file of
   * more bytes than the masterpod takes is not taken. Then the page's own
   * player reads how long the video is (video-file.ts): a video that is a
   * second or more longer than the longest is not taken either. A length
   * that the browser cannot read does not stop the pick: the converting
   * server says what the file is. A pick that is taken takes the place of
   * the pictures that were picked.
   */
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

  /** The address of one picture of a post (../sites). */
  protected src(postId: string, number: number): string {
    return sitePictureSrc(postId, number);
  }

  /** A picture tag could not fetch its picture: a line of words takes its place until the next read of the site. */
  protected pictureFailed(address: string): void {
    this.failed.update((set) => new Set(set).add(address));
  }

  /** An amount in millionths as "3 anos": what a pay button costs. */
  protected anos(millionths: string): string {
    return this.t().common.anos(millionthsToAnos(millionths));
  }

  /** The country's name in the app's language. */
  protected country(code: string): string {
    return countryName(code, this.lang.tag());
  }

  /** A moment as its day, in the app's language: "Feb 28, 2027". */
  protected dayOf(moment: string): string {
    return new Date(moment).toLocaleDateString(this.lang.tag(), { dateStyle: 'medium' });
  }

  /**
   * The site and its first posts, from the masterpod: when the page opens,
   * by Refresh and after a new post. A 404 for the site means that there
   * is none, and so does a 400: the one thing this page sends is the id
   * from the address, so a 400 is an address that holds no id. When a
   * button's answer came while the read was on its way, the read is made
   * again: it may hold the site and the posts of before that answer. A
   * site that is a personal anoPod's has another page, and the address
   * moves on to it.
   */
  protected async load(): Promise<void> {
    const read = ++this.reads;
    const anopodId = this.anopodId();
    this.error.set(null);
    this.notFound.set(false);
    this.loadingPosts.set(true);
    this.postsError.set(null);
    this.failed.set(new Set());
    try {
      let before: number;
      let site: ApiResponse<{ site: SiteItem | PersonalSiteItem }>;
      let posts: ApiResponse<{ posts: SitePostItem[] }>;
      do {
        before = this.answers;
        [site, posts] = await Promise.all([this.api.getSite(anopodId), this.api.listSitePosts(anopodId, { limit: SITE_POSTS_PAGE })]);
        if (read !== this.reads) return;
      } while (before !== this.answers);
      const found = site.ok ? site.body.site : null;
      if (found !== null && found.kind === 'personal') {
        void this.router.navigate(siteLink(found), { replaceUrl: true });
        return;
      }
      if (found !== null) {
        this.site.set(found);
      } else if (site.status === 404 || site.status === 400) {
        this.site.set(null);
        this.notFound.set(true);
        return;
      } else {
        this.error.set(reasonOf(site));
      }
      if (posts.ok) {
        this.posts.set(posts.body.posts);
        this.listed.update((n) => n + 1);
        this.postsLoaded.set(true);
        this.morePosts.set(posts.body.posts.length >= SITE_POSTS_PAGE);
        this.oldestSeq = posts.body.posts.at(-1)?.seq ?? null;
        this.editing.update((id) => (id !== null && posts.body.posts.some((post) => post.postId === id) ? id : null));
      } else if (site.ok) {
        this.postsError.set(reasonOf(posts));
      }
    } catch (err) {
      if (read === this.reads) this.error.set(err instanceof Error ? err.message : String(err));
    } finally {
      if (read === this.reads) this.loadingPosts.set(false);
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
    if (this.posts().length === 0) return this.load();
    const read = this.reads;
    const answers = this.answers;
    const anopodId = this.anopodId();
    let whole = false;
    this.loadingPosts.set(true);
    try {
      const res = await this.api.listSitePosts(anopodId, { limit: SITE_POSTS_PAGE });
      const came = res.ok ? res.body.posts : [];
      if (read !== this.reads || !res.ok) return;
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
      if (read === this.reads) this.loadingPosts.set(false);
      if (whole) void this.load();
    }
  }

  /** An answer of a button under a post has come (post-feedback.component). It counts as an answer of one of the page's own buttons, so a read of the list that was on its way, and that may hold the post's three values of before, is made again. */
  protected feedbackAnswered(): void {
    this.answers += 1;
  }

  /** Show older: the next SITE_POSTS_PAGE posts below the oldest one that was read, added under the posts on the screen. */
  protected async loadOlder(): Promise<void> {
    const before = this.oldestSeq;
    if (this.loadingPosts() || before === null) return;
    const read = this.reads;
    this.loadingPosts.set(true);
    this.postsError.set(null);
    try {
      const res = await this.api.listSitePosts(this.anopodId(), { before, limit: SITE_POSTS_PAGE });
      if (read !== this.reads) return;
      if (res.ok) {
        const shown = new Set(this.posts().map((post) => post.postId));
        this.posts.update((list) => [...list, ...res.body.posts.filter((post) => !shown.has(post.postId))]);
        this.morePosts.set(res.body.posts.length >= SITE_POSTS_PAGE);
        this.oldestSeq = res.body.posts.at(-1)?.seq ?? before;
      } else {
        this.postsError.set(reasonOf(res));
      }
    } catch (err) {
      if (read === this.reads) this.postsError.set(err instanceof Error ? err.message : String(err));
    } finally {
      if (read === this.reads) this.loadingPosts.set(false);
    }
  }

  /** Follow: one tap. The answer's two values go onto the site on the screen. */
  protected follow(): Promise<void> {
    return this.act(async () => this.followed(await this.api.followSite(this.anopodId())));
  }

  /** Unfollow: the confirmation box first, since the anoBox (wallet spec 17.4): an unfollow takes the site's posts out of this pod's anoBox, and a follow anew does not bring them back. Then /unfollow-site. */
  protected async unfollow(): Promise<void> {
    const site = this.site();
    if (site === null) return;
    const words = this.t().site;
    const yes = await askConfirm(this.dialog, { title: words.unfollowTitle, lines: [], notes: [words.unfollowText(site.name)], confirmLabel: words.unfollow, danger: true });
    if (!yes) return;
    await this.act(async () => this.followed(await this.api.unfollowSite(site.anopodId)));
  }

  private followed(res: ApiResponse<{ anopodId: string; following: boolean; followers: number }>): ApiResponse<unknown> {
    if (res.ok) this.site.update((site) => (site && site.anopodId === res.body.anopodId ? { ...site, following: res.body.following, followers: res.body.followers } : site));
    return res;
  }

  /**
   * Pictures picked for the new post: each is redrawn to at most
   * POST_PICTURE_SIDE pixels on its longer side, as a fresh JPEG
   * (redrawImage in ../images), and shown small until the post is sent.
   * While that runs the page says so, and Add pictures and Post are off:
   * a post never goes out with a part of its pictures, and two picks
   * never run side by side. A file the browser cannot read as a picture
   * is refused, never sent as it is. More than the post can hold are left
   * out, with a line.
   */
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
   * The new post is sent: /create-site-post with the text and the picked
   * pictures. The masterpod has every picture drawn again and judged
   * before it stores the post, which takes a few seconds; the page says
   * so meanwhile. A good answer empties the box and reads the posts
   * again. A picture that was stopped or could not be read is named by
   * its place in the post, which the small pictures in the box show; a
   * license that is not paid, the day's limit and an empty post have a
   * sentence each; any other refusal shows as it came. After a refusal
   * the text and the pictures stay in the box. When no answer came back,
   * or one of a server on the way that is not the masterpod's own, the
   * post may be stored all the same: the page says that it could not see
   * it and reads the posts again, so the person looks before a second
   * Post. A post with a picked video is not sent here: its file and its
   * text go to site-videos.service.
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
      // A post with a video: the file and the text go to site-videos.service, and the masterpod writes the post when the video has been converted and checked. The box is emptied; the upload stands over it.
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
      const res = await this.api.createSitePost(this.postText(), pictures);
      if (res.ok) {
        this.postText.set('');
        this.dropPicked();
        await this.load();
        return;
      }
      const words = this.t().site;
      const refusal = refusalOf(res);
      const unseen =
        (res.status === 0 && refusal !== this.t().api.noSession) || res.status === 502 || res.status === 504 || (res.status === 503 && refusal !== 'picture check unavailable');
      if (unseen) {
        this.postError.set(words.postNotSeen);
        await this.load();
        return;
      }
      this.postError.set(
        postPictureSentence(res, words) ??
          (refusal === 'license not paid' ? words.licenseNotPaid : refusal === 'too many posts today' ? words.tooManyPosts : refusal === 'empty post' ? words.emptyPost : reasonOf(res)),
      );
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

  /** The new text of a post, saved: /edit-site-post. The post on the screen gets the text and the mark "edited". */
  protected saveEdit(post: SitePostItem): Promise<void> {
    return this.act(async () => {
      const body = this.editText();
      const res = await this.api.editSitePost(post.postId, body);
      if (res.ok) {
        this.posts.update((list) => list.map((one) => (one.postId === post.postId ? { ...one, body, editedAt: res.body.editedAt } : one)));
        this.editing.set(null);
      } else if (refusalOf(res) === 'license not paid') {
        throw new Error(this.t().site.licenseNotPaid);
      }
      return res;
    }, post.postId);
  }

  /** Delete on one of the owner's posts: the confirmation box first, then /delete-site-post; the post leaves the screen. A post that is gone already (404) leaves it too. */
  protected async remove(post: SitePostItem): Promise<void> {
    const words = this.t().site;
    const yes = await askConfirm(this.dialog, { title: words.deleteTitle, lines: [], notes: [words.deleteText], confirmLabel: words.delete, danger: true });
    if (!yes) return;
    await this.act(async () => this.left(post, await this.api.deleteSitePost(post.postId)), post.postId);
  }

  /** Take down, in the moderator edition: the confirmation box first, then /take-down-site-post; the post leaves the screen. */
  protected async takeDown(post: SitePostItem, site: SiteItem): Promise<void> {
    const words = this.t().site;
    const yes = await askConfirm(this.dialog, { title: words.takeDownTitle, lines: [], notes: [words.takeDownText(site.name)], confirmLabel: words.takeDown, danger: true });
    if (!yes) return;
    await this.act(async () => this.left(post, await this.api.takeDownSitePost(post.postId)), post.postId);
  }

  /** After a delete or a take-down: the post leaves the screen when the masterpod removed it, and when it says that no such post stands. */
  private left(post: SitePostItem, res: ApiResponse<unknown>): ApiResponse<unknown> | null {
    if (!res.ok && res.status !== 404) return res;
    this.posts.update((list) => list.filter((one) => one.postId !== post.postId));
    return null;
  }

  /** Report business: the box opens in place, empty. */
  protected openReport(): void {
    this.reportWords.set('');
    this.reportNote.set(null);
    this.reportError.set(null);
    this.reporting.set(true);
  }

  /** The report is sent: /report-business with the person's words. A good answer closes the box and says that the report is with the moderators; a report that is still open with them has a sentence of its own. An answer that comes after the address moved to another site is dropped. */
  protected async sendReport(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.reportError.set(null);
    const anopodId = this.anopodId();
    try {
      const res = await this.api.reportBusiness(anopodId, this.reportWords());
      if (this.anopodId() !== anopodId) return;
      if (res.ok) {
        this.reporting.set(false);
        this.reportNote.set(this.t().site.reportSent);
      } else if (res.status === 409 && refusalOf(res) === 'report already open') {
        this.reporting.set(false);
        this.reportNote.set(this.t().site.reportOpen);
      } else {
        this.reportError.set(reasonOf(res));
      }
    } catch (err) {
      if (this.anopodId() === anopodId) this.reportError.set(err instanceof Error ? err.message : String(err));
    } finally {
      this.busy.set(false);
    }
  }

  /**
   * One button's call: the page's buttons wait while it runs. A refusal
   * shows as its reason, a thrown error as its message: inside the post
   * when the button was a post's own (`postId`), under the Follow row
   * otherwise. Every answer is counted, so that a read which began before
   * it is made again (load).
   */
  private async act(call: () => Promise<ApiResponse<unknown> | null>, postId: string | null = null): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.postActionError.set(null);
    const fail = (text: string): void => {
      if (postId === null) this.error.set(text);
      else this.postActionError.set({ postId, text });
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
