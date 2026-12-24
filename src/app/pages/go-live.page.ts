import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Router } from '@angular/router';
import { CallTileComponent } from '../components/call-tile.component';
import { askConfirm } from '../components/confirm-dialog.component';
import { POST_MAX_CHARS } from '../constants';
import { AnoToolOpeningService } from '../services/anotool-opening.service';
import { LanguageService } from '../services/language.service';
import { LiveStatusService } from '../services/live-status.service';
import { LiveService } from '../services/live.service';
import { MasterpodApiService } from '../services/masterpod-api.service';
import { SessionService } from '../services/session.service';
import { SiteKeysService } from '../services/site-keys.service';

/**
 * The streamer's page of a live stream of a site (the plan is
 * forclaude/live-streams-plan-1.md), at /sites/<the business pod's
 * id>/live for a business and at /sites/personal/<the personal anoPod's
 * id>/live for a person, for the site's own pod alone; every other pod is
 * led on to the site. "Go live" on the owner's own site page opens it,
 * and so does "Back to your live stream" on the post of a running one.
 *
 * It opens as the page before the live stream: the person's own picture,
 * a switch for the microphone, a switch for the camera, a box for a few
 * words on what the live stream is about, which become the post's text,
 * and the button "Start the live stream". Until that button is tapped
 * nothing is sent to the masterpod or to the media server, and nobody is
 * told. A phone that gives neither camera nor microphone starts no live
 * stream. When the site has a live stream that runs already, by the
 * status request, the button reads "Back to your live stream" and the
 * box is gone: the tap brings the streamer back into that one.
 *
 * From the tap on, the page has the whole screen of the phone, as the
 * page of a call has. It says "Connecting…" until the masterpod has
 * written the post, which it does once this device's picture or sound is
 * at the media server. Then it is the streamer's screen: the person's
 * own picture, the word "LIVE", how many are watching, the newest three
 * comments under the post, and at the lower edge the microphone, the
 * camera, on a device with more than one camera the switch between the
 * front and the back camera, and the red button. The red button asks
 * once, in the confirmation box, and then ends the live stream for
 * everybody; the page then says for how long the person was live and how
 * many watched. While the connection is cut the screen says
 * "Reconnecting…"; when it does not come back, "The live stream was
 * lost.", with "Back to your live stream". At a computer the streamer's
 * screen also has the button "Share screen": while the streamer shares a
 * screen, this page shows that screen in the place of the streamer's own
 * picture, as the viewers see it, and the same button stops it.
 *
 * Leaving the page ends this device's connection and not the live
 * stream: the masterpod ends it when the streamer has been gone for two
 * minutes, and within that time this page brings the streamer back.
 */
@Component({
  selector: 'app-go-live-page',
  imports: [FormsModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, CallTileComponent],
  template: `
    @if (onStage()) {
      <div class="stage">
        @if (live.phase() === 'lost') {
          <div class="middle">
            <p class="big">{{ t().live.lost }}</p>
            <button mat-flat-button type="button" (click)="start()">{{ t().live.backToLive }}</button>
            <button mat-button type="button" class="light" (click)="toSite()">{{ t().live.toSite }}</button>
          </div>
        } @else {
          <div class="alone">
            <app-call-tile class="solo" [track]="live.ownScreen() ?? live.ownVideo()" [anopodId]="me()" [label]="live.ownScreen() !== null ? t().call.yourScreen : t().call.you" [micOn]="live.micOn() || !live.hasMic()" [mirror]="live.ownScreen() === null && live.front()" [whole]="live.ownScreen() !== null" [faceSize]="128" />
            @if (live.phase() === 'starting') {
              <p class="waiting">{{ t().live.connecting }}</p>
            } @else {
              <p class="status"><span class="badge">{{ t().live.live }}</span> <span>{{ t().live.watching(live.watching()) }}</span></p>
            }
          </div>
          @if (live.phase() === 'reconnecting') {
            <p class="banner">{{ t().call.reconnecting }}</p>
          }
          @if (live.comments().length > 0) {
            <div class="comments">
              @for (comment of live.comments(); track comment.commentId) {
                <p class="comment"><span class="who">{{ comment.name }}</span> {{ comment.sticker ? t().chatRoom.sticker : (comment.text ?? t().site.commentCannotRead) }}</p>
              }
            </div>
          }
          @if (said(); as text) {
            <p class="refused">{{ text }}</p>
          }
          <div class="bar">
            @if (live.hasMic()) {
              <button mat-fab type="button" class="round" [class.off]="!live.micOn()" (click)="live.setMic(!live.micOn())" [attr.aria-label]="live.micOn() ? t().call.micOff : t().call.micOn">
                <mat-icon>{{ live.micOn() ? 'mic' : 'mic_off' }}</mat-icon>
              </button>
            }
            @if (live.hasCamera()) {
              <button mat-fab type="button" class="round" [class.off]="!live.cameraOn()" (click)="live.setCamera(!live.cameraOn())" [attr.aria-label]="live.cameraOn() ? t().call.cameraOff : t().call.cameraOn">
                <mat-icon>{{ live.cameraOn() ? 'videocam' : 'videocam_off' }}</mat-icon>
              </button>
              @if (live.twoCameras()) {
                <button mat-fab type="button" class="round" (click)="live.switchCamera()" [disabled]="!live.cameraOn()" [attr.aria-label]="t().call.switchCamera">
                  <mat-icon>cameraswitch</mat-icon>
                </button>
              }
            }
            @if (live.canShare) {
              <button mat-fab type="button" class="round" [class.off]="live.sharing()" (click)="share()" [disabled]="live.phase() !== 'live' || live.askingScreen()" [attr.aria-label]="live.sharing() ? t().call.stopSharing : t().call.shareScreen" [attr.title]="live.sharing() ? t().call.stopSharing : t().call.shareScreen">
                <mat-icon>{{ live.sharing() ? 'stop_screen_share' : 'screen_share' }}</mat-icon>
              </button>
            }
            <button mat-fab type="button" class="round leave" (click)="end()" [disabled]="live.phase() === 'starting' || live.busy()" [attr.aria-label]="t().live.end">
              <mat-icon>stop</mat-icon>
            </button>
          </div>
        }
      </div>
    } @else {
      <section class="before">
        <header class="head">
          <button mat-icon-button type="button" (click)="toSite()" [attr.aria-label]="t().live.toSite"><mat-icon>arrow_back</mat-icon></button>
          <h1>{{ t().live.title }}</h1>
        </header>
        @if (live.phase() === 'over') {
          <p class="said">{{ t().live.ended }}</p>
          @if (live.summary(); as summary) {
            <p>{{ t().live.youWereLive(summary.minutes) }} {{ t().live.watched(summary.watched) }}</p>
          }
          <button mat-flat-button type="button" class="go" (click)="toSite()">{{ t().live.toSite }}</button>
        } @else {
          <app-call-tile class="preview" [track]="live.ownVideo()" [anopodId]="me()" [label]="t().call.you" [micOn]="live.micOn() || !live.hasMic()" [mirror]="live.front()" [faceSize]="128" />
          @if (live.asking()) {
            <p class="muted">{{ t().call.asking }}</p>
          } @else if (live.refused()) {
            <p>{{ t().live.refused }}</p>
            <p class="muted">{{ t().live.refusedHow }}</p>
          } @else if (!live.canStart() && !said()) {
            <p>{{ t().live.noDevice }}</p>
          }
          <div class="switches">
            @if (live.hasMic()) {
              <button mat-stroked-button type="button" (click)="live.setMic(!live.micOn())" [attr.aria-label]="live.micOn() ? t().call.micOff : t().call.micOn">
                <mat-icon>{{ live.micOn() ? 'mic' : 'mic_off' }}</mat-icon>
              </button>
            }
            @if (live.hasCamera()) {
              <button mat-stroked-button type="button" (click)="live.setCamera(!live.cameraOn())" [attr.aria-label]="live.cameraOn() ? t().call.cameraOff : t().call.cameraOn">
                <mat-icon>{{ live.cameraOn() ? 'videocam' : 'videocam_off' }}</mat-icon>
              </button>
            }
          </div>
          @if (!running()) {
            <mat-form-field appearance="outline" class="wide" subscriptSizing="dynamic">
              <mat-label>{{ t().live.aboutLabel }}</mat-label>
              <textarea matInput rows="3" name="about" [maxlength]="textMax" [ngModel]="text()" (ngModelChange)="text.set($event)"></textarea>
            </mat-form-field>
            <p class="muted hint">{{ personal() ? t().live.aboutHintPersonal : t().live.aboutHint }}</p>
          }
          @if (said(); as text) {
            <p class="said">{{ text }}</p>
          }
          <button mat-flat-button type="button" class="go" (click)="start()" [disabled]="live.asking() || !live.canStart()">{{ running() ? t().live.backToLive : t().live.start }}</button>
        }
      </section>
    }
  `,
  styles: `
    :host { display: block; }
    .before { max-width: 480px; margin: 0 auto; padding: 8px 16px 24px; display: flex; flex-direction: column; gap: 12px; }
    .head { display: flex; align-items: center; gap: 8px; }
    .head h1 { margin: 0; font-size: 1.25rem; font-weight: 500; line-height: 1.3; }
    .preview { width: 100%; aspect-ratio: 3 / 4; max-height: 50vh; }
    .switches { display: flex; justify-content: center; gap: 16px; }
    .wide { width: 100%; }
    p { margin: 0; line-height: 1.4; }
    .muted { color: var(--mat-sys-on-surface-variant); }
    .hint { font-size: 13px; margin-top: -8px; }
    .said { font-weight: 500; text-align: center; }
    .go { align-self: stretch; }
    .stage { position: fixed; inset: 0; z-index: 5; display: flex; flex-direction: column; background: #111318; color: #fff; padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
    .alone { flex: 1; min-height: 0; position: relative; display: flex; padding: 8px; }
    .solo { flex: 1; }
    .waiting { position: absolute; left: 0; right: 0; top: 24px; text-align: center; font-size: 1.1rem; text-shadow: 0 1px 3px #000; }
    .status { position: absolute; left: 20px; top: 20px; display: flex; align-items: center; gap: 8px; text-shadow: 0 1px 3px #000; }
    .badge { padding: 1px 8px; border-radius: 4px; background: #d93025; font-size: 12px; font-weight: 700; text-shadow: none; }
    .banner { position: absolute; left: 50%; top: calc(env(safe-area-inset-top) + 56px); transform: translateX(-50%); padding: 6px 14px; border-radius: 16px; background: rgba(0, 0, 0, 0.7); }
    .comments { flex: none; display: flex; flex-direction: column-reverse; gap: 4px; padding: 0 16px 4px; }
    .comment { padding: 6px 10px; border-radius: 12px; background: rgba(255, 255, 255, 0.12); overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .who { font-weight: 700; }
    .refused { flex: none; padding: 0 16px; text-align: center; }
    .bar { flex: none; display: flex; justify-content: center; gap: 16px; padding: 12px 8px 16px; }
    .round { --mat-fab-container-color: #3a3d45; --mat-fab-foreground-color: #fff; --mat-fab-disabled-state-container-color: #24262b; --mat-fab-disabled-state-foreground-color: #6f737c; box-shadow: none; }
    .round.off { --mat-fab-container-color: #fff; --mat-fab-foreground-color: #111318; }
    .round.leave { --mat-fab-container-color: #d93025; }
    .middle { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px; padding: 24px; text-align: center; }
    .big { font-size: 1.25rem; }
    .light { color: #fff; }
  `,
})
export class GoLivePage {
  /** The site, from the address: its pod's id. */
  readonly anopodId = input.required<string>();
  /** True at the address of a personal site's page, from the route's own data; the address of a business's has none. */
  readonly personal = input<boolean>();

  protected readonly live = inject(LiveService);
  private readonly api = inject(MasterpodApiService);
  private readonly dialog = inject(MatDialog);
  private readonly opening = inject(AnoToolOpeningService);
  private readonly router = inject(Router);
  private readonly session = inject(SessionService);
  private readonly siteKeys = inject(SiteKeysService);
  private readonly status = inject(LiveStatusService);
  protected readonly t = inject(LanguageService).words;

  protected readonly textMax = POST_MAX_CHARS;
  protected readonly me = computed(() => this.session.anopodId() ?? '');
  /** The words on what the live stream is about: the post's text. */
  protected readonly text = signal('');

  /** The page has the whole screen: from the tap on the button until the live stream is over, or the person is back on the page before it. */
  protected readonly onStage = computed(() => {
    const phase = this.live.phase();
    return phase === 'starting' || phase === 'live' || phase === 'reconnecting' || phase === 'lost';
  });

  /** What kind of pod this is, once the session's first status answer has said so: true for a business pod, false for every other, null until then. */
  private readonly businessPod = computed(() => (this.session.status() === null ? null : this.session.business() !== null));
  /** The page was left. */
  private gone = false;

  /** The site has a live stream that runs, by the status request: the button then brings the streamer back into it. */
  protected readonly running = computed(() => {
    const heard = this.status.siteLive();
    return heard !== null && heard.site === this.anopodId() && heard.liveStreamId !== null;
  });

  /** What the page says above its button, or on the streamer's screen above the buttons. */
  protected readonly said = computed(() => {
    const said = this.live.said();
    const words = this.t();
    if (said === null) return null;
    if (said === 'unavailable') return words.live.unavailable;
    if (said === 'notStarted') return words.live.notStarted;
    if (said === 'licenseNotPaid') return words.site.licenseNotPaid;
    if (said === 'tooManyPosts') return words.site.tooManyPosts;
    if (said === 'noKey') return words.site.noSiteKeyOwn;
    if (said === 'ended') return words.live.ended;
    if (said === 'notShared') return words.call.notShared;
    return said.reason;
  });

  constructor() {
    // The site of the address: only its own pod goes live on it. A personal site's keys are taken first, when this wallet does not hold them yet.
    effect(() => {
      const id = this.anopodId();
      const personal = this.personal() === true;
      const business = this.businessPod();
      untracked(() => {
        if (id !== this.session.anopodId()) {
          void this.router.navigate(personal ? ['/sites', 'personal', id] : ['/sites', id], { replaceUrl: true });
          return;
        }
        // Which kind of site it is, the pod itself says, and not the address: a business pod has a business's site and every other pod a personal one, whose live stream is encrypted. A pod at the other kind's address is led on to its own before anything is asked of the phone.
        if (business === null) return;
        if (business === personal) {
          void this.router.navigate(business ? ['/sites', id, 'live'] : ['/sites', 'personal', id, 'live'], { replaceUrl: true });
          return;
        }
        this.status.site.set(id);
        void this.open(id, personal);
      });
    });
    effect(() => {
      this.opening.whole.set(this.onStage());
    });
    // Back on the screen while live: a phone lets the screen go dark again once the wallet was away, so it is asked anew.
    const front = (): void => {
      if (document.visibilityState === 'visible' && this.live.isLive()) void this.live.keepScreenOn();
    };
    document.addEventListener('visibilitychange', front);
    inject(DestroyRef).onDestroy(() => {
      this.gone = true;
      document.removeEventListener('visibilitychange', front);
      this.opening.whole.set(false);
      if (this.status.site() === this.anopodId()) this.status.site.set(null);
      void this.live.close();
    });
  }

  /** The page opens: on a personal site whose keys this wallet does not hold yet, the site is read once for its wrapped copy of them; then the phone is asked for the camera and the microphone. */
  private async open(id: string, personal: boolean): Promise<void> {
    if (personal && !this.siteKeys.has(id)) {
      try {
        const site = await this.api.getSite(id);
        if (site.ok && site.body.site.kind === 'personal') await this.siteKeys.take(id, site.body.site.siteKey);
      } catch {
        // The start says that this wallet cannot read the site.
      }
    }
    // A page that was left while the site was read asks the phone for nothing.
    if (!this.gone && this.anopodId() === id) await this.live.prepare(id, personal);
  }

  /** The page's one button: "Start the live stream", or "Back to your live stream" when the site has one that runs, or after one that was lost. */
  protected start(): void {
    void this.live.start(this.text(), this.running() || this.live.phase() === 'lost');
  }

  /** The button for sharing a screen: it shares one, or stops the one that is shared. */
  protected share(): void {
    void (this.live.sharing() ? this.live.stopSharing() : this.live.shareScreen());
  }

  /** The red button: the confirmation box first, then the live stream ends for everybody. */
  protected async end(): Promise<void> {
    const words = this.t().live;
    const yes = await askConfirm(this.dialog, { title: words.endTitle, lines: [], notes: [words.endText], confirmLabel: words.end, danger: true });
    if (yes) await this.live.end();
  }

  /** Back to the site's own page, which takes this page's place in the browser's history, so that a step back there never opens this page and turns the camera on. */
  protected toSite(): void {
    const id = this.anopodId();
    void this.router.navigate(this.personal() === true ? ['/sites', 'personal', id] : ['/sites', id], { replaceUrl: true });
  }
}
